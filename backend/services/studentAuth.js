import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const MAX_OTP_ATTEMPTS = 5;

const SECRET_FILE = path.resolve(__dirname, '../config/.portal_secret');

/**
 * Load a stable signing secret. Priority:
 *   1. SESSION_SECRET env variable
 *   2. a generated secret persisted in backend/config/.portal_secret
 *   3. an ephemeral random secret (only if the filesystem is read-only)
 */
function loadSecret() {
  const fromEnv = (process.env.SESSION_SECRET || '').trim();
  if (fromEnv) return fromEnv;

  try {
    if (fs.existsSync(SECRET_FILE)) {
      const stored = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (stored) return stored;
    }
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
    console.log('[StudentAuth] Generated persistent portal session secret.');
    return generated;
  } catch (err) {
    console.warn('[StudentAuth] Could not persist session secret, using ephemeral secret:', err.message);
    return crypto.randomBytes(48).toString('hex');
  }
}

const SECRET = loadSecret();

const base64url = (value) => Buffer.from(value).toString('base64url');

function sign(payloadB64) {
  return crypto.createHmac('sha256', SECRET).update(payloadB64).digest('base64url');
}

/**
 * Issue a stateless, HMAC-signed student session token.
 */
export function issueStudentToken(email, name = '') {
  const now = Date.now();
  const expiresAt = now + TOKEN_TTL_MS;
  const payload = {
    sub: String(email).toLowerCase().trim(),
    name,
    role: 'student',
    iat: now,
    exp: expiresAt,
  };

  const payloadB64 = base64url(JSON.stringify(payload));
  return { token: `${payloadB64}.${sign(payloadB64)}`, expiresAt };
}

/**
 * Validate a student token and return its payload, or null when invalid/expired.
 */
export function verifyStudentToken(token) {
  if (!token || typeof token !== 'string') return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payloadB64, signature] = parts;
  const expected = sign(payloadB64);

  try {
    const givenBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expected);
    if (givenBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(givenBuf, expectedBuf)) return null;

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload?.sub || !payload?.exp || payload.exp <= Date.now()) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* In-memory OTP store (per process)                                   */
/* ------------------------------------------------------------------ */

const otpStore = new Map();

const hashOtp = (otp) => crypto.createHash('sha256').update(String(otp)).digest('hex');

/**
 * Create a fresh 6-digit OTP for an email. Enforces a resend cooldown.
 */
export function createStudentOtp(email) {
  const key = String(email).toLowerCase().trim();
  const now = Date.now();
  const existing = otpStore.get(key);

  if (existing && now - existing.lastSentAt < OTP_RESEND_COOLDOWN_MS) {
    return {
      cooldown: true,
      retryAfter: Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000),
    };
  }

  const otp = String(crypto.randomInt(0, 1000000)).padStart(6, '0');

  otpStore.set(key, {
    hashedOtp: hashOtp(otp),
    expiresAt: now + OTP_TTL_MS,
    lastSentAt: now,
    attempts: 0,
  });

  return { otp, expiresAt: now + OTP_TTL_MS };
}

/**
 * Verify an OTP for an email. Returns { ok } or { ok: false, reason }.
 */
export function verifyStudentOtp(email, otp) {
  const key = String(email).toLowerCase().trim();
  const entry = otpStore.get(key);

  if (!entry) return { ok: false, reason: 'expired' };

  if (Date.now() > entry.expiresAt) {
    otpStore.delete(key);
    return { ok: false, reason: 'expired' };
  }

  if (entry.attempts >= MAX_OTP_ATTEMPTS) {
    otpStore.delete(key);
    return { ok: false, reason: 'locked' };
  }

  if (hashOtp(String(otp).trim()) !== entry.hashedOtp) {
    entry.attempts += 1;
    return { ok: false, reason: 'incorrect', remaining: MAX_OTP_ATTEMPTS - entry.attempts };
  }

  otpStore.delete(key);
  return { ok: true };
}

export function cleanupStudentOtps() {
  const now = Date.now();
  for (const [key, entry] of otpStore.entries()) {
    if (entry.expiresAt <= now) otpStore.delete(key);
  }
}

// Periodic cleanup of expired OTP entries (every 5 minutes)
setInterval(cleanupStudentOtps, 5 * 60 * 1000);

export default {
  issueStudentToken,
  verifyStudentToken,
  createStudentOtp,
  verifyStudentOtp,
  cleanupStudentOtps,
};
