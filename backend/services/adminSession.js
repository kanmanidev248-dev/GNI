import crypto from 'crypto';

/**
 * In-memory admin session store.
 *
 * Tokens are issued after the admin completes the email OTP step and are
 * validated by the requireAdmin middleware. Restarting the server clears all
 * sessions (admins simply sign in again), which keeps this deployment free of
 * extra infrastructure while still protecting every admin endpoint.
 */
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

const sessions = new Map();

export function issueAdminSession(email = '') {
  const token = 'gni_admin_token_' + Date.now() + '_' + crypto.randomBytes(24).toString('hex');
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;

  sessions.set(token, {
    email,
    role: 'SuperAdmin',
    createdAt: now,
    expiresAt,
  });

  return { token, expiresAt };
}

export function verifyAdminSession(token) {
  if (!token || typeof token !== 'string') return null;

  const session = sessions.get(token);
  if (!session) return null;

  if (session.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }

  return session;
}

export function revokeAdminSession(token) {
  if (!token) return false;
  return sessions.delete(token);
}

export function cleanupAdminSessions() {
  const now = Date.now();
  for (const [token, session] of sessions.entries()) {
    if (session.expiresAt <= now) sessions.delete(token);
  }
}

export default {
  issueAdminSession,
  verifyAdminSession,
  revokeAdminSession,
  cleanupAdminSessions,
};
