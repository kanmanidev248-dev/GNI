import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getPool } from '../config/mysql.js';
import { issueAdminSession, revokeAdminSession, cleanupAdminSessions } from '../services/adminSession.js';
import { SEAT_HOLDING_SQL, SEAT_HOLDING_STATUSES, allowedNextStatuses } from '../models/registrationStatus.js';
import {
  sendAdminLoginOtpEmail,
  sendAdminPasswordResetOtpEmail,
  sendPaymentConfirmationEmail,
  sendApplicationStatusUpdateEmail,
  sendCourseUpdateEmail,
} from '../services/emailService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const AUTH_FILE_PATH = path.resolve(__dirname, '../config/admin_auth.json');

// In-memory OTP & Token stores (keyed by session ID)
const loginOtpStore = new Map();
const passwordResetStore = new Map();
const resetTokenStore = new Map();

// Periodic store cleanup (every 5 minutes)
setInterval(() => {
  const now = Date.now();
  for (const [key, session] of loginOtpStore.entries()) {
    if (session.expiresAt <= now) loginOtpStore.delete(key);
  }
  for (const [key, session] of passwordResetStore.entries()) {
    if (session.expiresAt <= now) passwordResetStore.delete(key);
  }
  for (const [key, session] of resetTokenStore.entries()) {
    if (session.expiresAt <= now) resetTokenStore.delete(key);
  }
  cleanupAdminSessions();
}, 5 * 60 * 1000);

/**
 * Mask email for privacy (e.g. ad***n@domain.com)
 */
function maskEmail(email) {
  if (!email || typeof email !== 'string') return 'ad***@***.org';
  const parts = email.split('@');
  if (parts.length !== 2) return email;
  const [name, domain] = parts;
  if (name.length <= 2) {
    return `${name[0]}***@${domain}`;
  }
  return `${name.slice(0, 2)}***${name.slice(-1)}@${domain}`;
}

/**
 * Hash utility for secure OTP storage
 */
function hashValue(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

/**
 * Read persistent admin credentials (overrides .env if updated)
 */
function getStoredAdminCredentials() {
  try {
    if (fs.existsSync(AUTH_FILE_PATH)) {
      const raw = fs.readFileSync(AUTH_FILE_PATH, 'utf-8');
      const data = JSON.parse(raw);
      if (data && data.passwordHash) {
        return data;
      }
    }
  } catch (err) {
    console.warn('[AdminAuth] Error reading admin_auth.json:', err.message);
  }
  return null;
}

/**
 * Save updated admin password hash
 */
function saveAdminPasswordHash(newPassword, adminEmail = 'info@globalnagasinstitute.com') {
  try {
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = crypto
      .pbkdf2Sync(newPassword, salt, 10000, 64, 'sha512')
      .toString('hex');

    const payload = {
      updatedAt: new Date().toISOString(),
      adminEmail: adminEmail || 'info@globalnagasinstitute.com',
      salt,
      passwordHash,
    };

    const dir = path.dirname(AUTH_FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(AUTH_FILE_PATH, JSON.stringify(payload, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.error('[AdminAuth] Failed to write updated password:', err);
    return false;
  }
}

/**
 * Verify input password against persistent store or .env default
 */
function verifyPassword(inputPassword) {
  const stored = getStoredAdminCredentials();
  if (stored && stored.passwordHash && stored.salt) {
    const computedHash = crypto
      .pbkdf2Sync(inputPassword, stored.salt, 10000, 64, 'sha512')
      .toString('hex');
    return computedHash === stored.passwordHash;
  }
  // Default fallback to .env ADMIN_PASS
  const envPass = process.env.ADMIN_PASS;
  return envPass ? inputPassword === envPass : false;
}

/**
 * Helper to retrieve all recognized institutional admin emails
 */
export function getAdminEmails() {
  const emails = new Set();

  const addEmail = (raw) => {
    if (!raw) return;
    const items = String(raw).split(/[,;]/);
    for (const item of items) {
      const clean = item.replace(/["']/g, '').trim().toLowerCase();
      if (clean && clean.includes('@')) {
        emails.add(clean);
      }
    }
  };

  // 1. Explicit admin mail id specified for GNI administration
    emails.add('info@globalnagasinstitute.com');
  
  // 2. From environment variables
  addEmail(process.env.ADMIN_EMAIL);
  addEmail(process.env.ADMIN_USER);
  addEmail(process.env.SMTP_USER);

  // 3. Stored credentials in admin_auth.json
  const stored = getStoredAdminCredentials();
  if (stored && stored.adminEmail) {
    addEmail(stored.adminEmail);
  }

  return Array.from(emails);
}

/**
 * Get registered primary admin email address
 */
export function getAdminEmail() {
  const all = getAdminEmails();
  if (all.includes('info@globalnagasinstitute.com')) {
    return 'info@globalnagasinstitute.com';
  }
  return all[0] || 'info@globalnagasinstitute.com';
}

/**
 * -------------------------------------------------------------
 * 1. Admin Login: Step 1 - Credential Verification & OTP Dispatch
 * -------------------------------------------------------------
 */
export const adminLogin = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username/Email and Password are required.',
      });
    }

    const inputUser = String(username).trim().toLowerCase();
    const validEmails = getAdminEmails();
    const allowedUsernames = new Set([
      'admin',
            (process.env.ADMIN_USER || '').trim().toLowerCase(),
      ...validEmails,
    ]);

    const isUserMatch = allowedUsernames.has(inputUser);
    const isPassMatch = verifyPassword(password);

    if (!isUserMatch || !isPassMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid administrative credentials. Please verify and try again.',
      });
    }

    // Determine target email for 2FA OTP:
    // If the input is a valid admin email, dispatch OTP to that address.
    // Otherwise, dispatch to the primary admin email (info@globalnagasinstitute.com).
    const targetEmail = validEmails.includes(inputUser)
      ? inputUser
      : getAdminEmail();

    // Generate secure 6-digit OTP
    const otp = crypto.randomInt(100000, 999999).toString();
    const otpSessionId = crypto.randomUUID();
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes

    // Store hashed OTP
    loginOtpStore.set(otpSessionId, {
      email: targetEmail,
      hashedOtp: hashValue(otp),
      expiresAt,
      attempts: 0,
      resendCount: 0,
      lastResentAt: Date.now(),
    });

    // Send OTP email
    sendAdminLoginOtpEmail(targetEmail, otp).catch((err) => {
      console.error('[AdminAuth] Error dispatching login OTP email:', err.message);
    });

    return res.status(200).json({
      success: true,
      requireOtp: true,
      otpSessionId,
      maskedEmail: maskEmail(targetEmail),
      message: `Verification code sent to ${maskEmail(targetEmail)}. Valid for 10 minutes.`,
    });
  } catch (error) {
    console.error('[AdminLogin] Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal authentication server error.',
      error: error.message,
    });
  }
};

/**
 * -------------------------------------------------------------
 * 1. Admin Login: Step 2 - Verify OTP & Issue Token
 * -------------------------------------------------------------
 */
export const verifyAdminLoginOtp = async (req, res) => {
  try {
    const { otpSessionId, otp } = req.body;

    if (!otpSessionId || !otp) {
      return res.status(400).json({
        success: false,
        message: 'OTP session ID and 6-digit verification code are required.',
      });
    }

    const session = loginOtpStore.get(otpSessionId);

    if (!session) {
      return res.status(400).json({
        success: false,
        message: 'Verification session has expired or is invalid. Please sign in again.',
      });
    }

    if (Date.now() > session.expiresAt) {
      loginOtpStore.delete(otpSessionId);
      return res.status(400).json({
        success: false,
        message: 'Verification code has expired. Please sign in again or request a new OTP.',
      });
    }

    if (session.attempts >= 5) {
      loginOtpStore.delete(otpSessionId);
      return res.status(429).json({
        success: false,
        message: 'Too many incorrect attempts. This session has been locked for security. Please sign in again.',
      });
    }

    const inputHash = hashValue(String(otp).trim());

    if (inputHash !== session.hashedOtp) {
      session.attempts += 1;
      const remaining = 5 - session.attempts;
      return res.status(400).json({
        success: false,
        message: `Incorrect verification code. ${remaining} attempt(s) remaining.`,
      });
    }

    // OTP Verified successfully! Clean up session
    loginOtpStore.delete(otpSessionId);

    const adminEmail = session.email;
    const { token, expiresAt } = issueAdminSession(adminEmail);

    return res.status(200).json({
      success: true,
      message: 'Admin authentication successful.',
      token,
      expiresAt,
      admin: {
        name: 'GNI Master Administrator',
        email: adminEmail,
        role: 'SuperAdmin',
      },
    });
  } catch (error) {
    console.error('[AdminLoginOTP] Error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to verify authentication code.',
      error: error.message,
    });
  }
};

/**
 * -------------------------------------------------------------
 * 1. Admin Logout: revoke the current session token
 * -------------------------------------------------------------
 */
export const adminLogout = async (req, res) => {
  const token = req.admin?.token;
  if (token) revokeAdminSession(token);

  return res.status(200).json({
    success: true,
    message: 'Signed out successfully.',
  });
};

/**
 * -------------------------------------------------------------
 * 1. Admin Login: Resend OTP
 * -------------------------------------------------------------
 */
export const resendAdminLoginOtp = async (req, res) => {
  try {
    const { otpSessionId } = req.body;

    if (!otpSessionId) {
      return res.status(400).json({
        success: false,
        message: 'OTP Session ID is required.',
      });
    }

    const session = loginOtpStore.get(otpSessionId);

    if (!session) {
      return res.status(400).json({
        success: false,
        message: 'Session has expired. Please sign in again.',
      });
    }

    // Cooldown check (60 seconds)
    const elapsedSeconds = Math.floor((Date.now() - session.lastResentAt) / 1000);
    if (elapsedSeconds < 60) {
      return res.status(429).json({
        success: false,
        message: `Please wait ${60 - elapsedSeconds} seconds before requesting a new code.`,
      });
    }

    // Max resends limit (3 times)
    if (session.resendCount >= 3) {
      return res.status(429).json({
        success: false,
        message: 'Maximum OTP resend limit reached. Please sign in again.',
      });
    }

    // Generate fresh OTP
    const newOtp = crypto.randomInt(100000, 999999).toString();
    session.hashedOtp = hashValue(newOtp);
    session.expiresAt = Date.now() + 10 * 60 * 1000;
    session.attempts = 0;
    session.resendCount += 1;
    session.lastResentAt = Date.now();

    sendAdminLoginOtpEmail(session.email, newOtp).catch((err) => {
      console.error('[AdminAuth] Error resending login OTP email:', err.message);
    });

    return res.status(200).json({
      success: true,
      message: `A fresh verification code has been dispatched to ${maskEmail(session.email)}.`,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to resend verification code.',
      error: error.message,
    });
  }
};

/**
 * -------------------------------------------------------------
 * 1. Forgot Password: Step 1 - Request Password Reset OTP
 * -------------------------------------------------------------
 */
export const adminForgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Registered admin email address is required.',
      });
    }

    const inputEmail = String(email).trim().toLowerCase();
    const validEmails = getAdminEmails();

    // Verify email matches registered admin email
    if (!validEmails.includes(inputEmail)) {
      return res.status(400).json({
        success: false,
        message: 'The email address provided does not match any registered institutional administrator.',
      });
    }

    // Generate 6-digit reset OTP
    const resetOtp = crypto.randomInt(100000, 999999).toString();
    const resetSessionId = crypto.randomUUID();
    const expiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes

    passwordResetStore.set(resetSessionId, {
      email: inputEmail,
      hashedOtp: hashValue(resetOtp),
      expiresAt,
      attempts: 0,
    });

    sendAdminPasswordResetOtpEmail(inputEmail, resetOtp).catch((err) => {
      console.error('[AdminAuth] Error sending reset OTP email:', err.message);
    });

    return res.status(200).json({
      success: true,
      resetSessionId,
      maskedEmail: maskEmail(inputEmail),
      message: `Password reset verification code sent to ${maskEmail(inputEmail)}. Valid for 15 minutes.`,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to initiate password reset.',
      error: error.message,
    });
  }
};

/**
 * -------------------------------------------------------------
 * 1. Forgot Password: Step 2 - Verify Reset OTP & Issue Reset Token
 * -------------------------------------------------------------
 */
export const verifyAdminResetOtp = async (req, res) => {
  try {
    const { resetSessionId, otp } = req.body;

    if (!resetSessionId || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Reset session ID and verification code are required.',
      });
    }

    const session = passwordResetStore.get(resetSessionId);

    if (!session) {
      return res.status(400).json({
        success: false,
        message: 'Reset session has expired or is invalid. Please request a new code.',
      });
    }

    if (Date.now() > session.expiresAt) {
      passwordResetStore.delete(resetSessionId);
      return res.status(400).json({
        success: false,
        message: 'Reset code has expired. Please request a new code.',
      });
    }

    if (session.attempts >= 5) {
      passwordResetStore.delete(resetSessionId);
      return res.status(429).json({
        success: false,
        message: 'Too many incorrect attempts. Please initiate password reset again.',
      });
    }

    const inputHash = hashValue(String(otp).trim());

    if (inputHash !== session.hashedOtp) {
      session.attempts += 1;
      const remaining = 5 - session.attempts;
      return res.status(400).json({
        success: false,
        message: `Invalid reset code. ${remaining} attempt(s) remaining.`,
      });
    }

    // OTP verified! Invalidate session and issue a single-use resetToken
    passwordResetStore.delete(resetSessionId);

    const resetToken = crypto.randomUUID() + '-' + crypto.randomBytes(24).toString('hex');
    resetTokenStore.set(resetToken, {
      email: session.email,
      expiresAt: Date.now() + 10 * 60 * 1000, // 10 minutes to submit new password
    });

    return res.status(200).json({
      success: true,
      resetToken,
      message: 'Code verified successfully. Please set your new password.',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to verify reset code.',
      error: error.message,
    });
  }
};

/**
 * -------------------------------------------------------------
 * 1. Forgot Password: Step 3 - Submit New Password
 * -------------------------------------------------------------
 */
export const resetAdminPassword = async (req, res) => {
  try {
    const { resetToken, newPassword } = req.body;

    if (!resetToken || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Reset authorization token and new password are required.',
      });
    }

    const tokenSession = resetTokenStore.get(resetToken);

    if (!tokenSession) {
      return res.status(400).json({
        success: false,
        message: 'Reset token is invalid or has already been used.',
      });
    }

    if (Date.now() > tokenSession.expiresAt) {
      resetTokenStore.delete(resetToken);
      return res.status(400).json({
        success: false,
        message: 'Reset token has expired. Please initiate password reset again.',
      });
    }

    // Password validation: minimum 8 characters with at least one letter and one number
    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters long.',
      });
    }

    if (!/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      return res.status(400).json({
        success: false,
        message: 'New password must contain both letters and numbers.',
      });
    }

    // Persist new password
    const saved = saveAdminPasswordHash(newPassword, tokenSession.email || 'info@globalnagasinstitute.com');

    // Invalidate reset token immediately
    resetTokenStore.delete(resetToken);

    if (!saved) {
      return res.status(500).json({
        success: false,
        message: 'Failed to persist new password to storage. Please contact systems administrator.',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Admin password updated successfully. You may now sign in with your new password.',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to update password.',
      error: error.message,
    });
  }
};

/**
 * -------------------------------------------------------------
 * Admin: Get all student registrations & applications
 * -------------------------------------------------------------
 */
export const getAdminRegistrations = async (req, res) => {
  try {
    const { search = '', skill = '', limit = 100 } = req.query;
    const pool = getPool();

    let query = 'SELECT * FROM `registrations` WHERE 1=1';
    const params = [];

    if (skill && skill !== 'all') {
      query += ' AND `interested_skill` LIKE ?';
      params.push(`%${skill}%`);
    }

    if (search) {
      query += ' AND (`full_name` LIKE ? OR `email` LIKE ? OR `phone` LIKE ? OR `location` LIKE ? OR `application_ref` LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s, s, s);
    }

    query += ' ORDER BY `id` DESC LIMIT ?';
    params.push(Number(limit) || 100);

    const [rows] = await pool.query(query, params);

    return res.status(200).json({
      success: true,
      count: rows.length,
      data: rows,
    });
  } catch (error) {
    console.warn('[Admin] Registrations query warning:', error.message);
    return res.status(200).json({
      success: true,
      count: 0,
      data: [],
      error: error.message,
    });
  }
};

// Matches an application's course name to its offering the same way registration does
async function findCourseForSkill(pool, skill) {
  const name = String(skill || '').trim();
  if (!name) return null;
  const [rows] = await pool.query(
    "SELECT `id`, `title`, `seats_total` FROM `courses` WHERE LOWER(`title`) LIKE ? OR ? LIKE CONCAT('%', LOWER(`title`), '%') ORDER BY (`title` = ?) DESC, `id` ASC LIMIT 1",
    [`%${name.toLowerCase()}%`, name.toLowerCase(), name]
  );
  return rows && rows[0] ? rows[0] : null;
}

// Number of seats currently taken for an offering (Approved / Confirmed / Completed applications)
async function countSeatsHeld(pool, courseTitle) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS cnt FROM \`registrations\` WHERE (LOWER(interested_skill) LIKE ? OR ? LIKE CONCAT('%', LOWER(interested_skill), '%')) AND ${SEAT_HOLDING_SQL}`,
    [`%${String(courseTitle).toLowerCase()}%`, String(courseTitle).toLowerCase()]
  );
  return Number(rows[0]?.cnt || 0);
}

/**
 * -------------------------------------------------------------
 * Admin: Update student registration status
 * -------------------------------------------------------------
 */
export const updateRegistrationStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status) {
      return res.status(400).json({
        success: false,
        message: 'Status value is required.',
      });
    }

    const pool = getPool();
    const [rows] = await pool.query('SELECT * FROM `registrations` WHERE `id` = ?', [id]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Registration record not found.',
      });
    }

    const reg = rows[0];
    const newStatus = status.trim();

    // Check allowed statuses
    const validStatuses = [
      'Pending Offline Payment at Campus',
      'Pending Verification',
      'Pending',
      'Approved',
      'Confirmed',
      'Completed',
      'Cancelled',
      'Rejected',
    ];

    if (!validStatuses.includes(newStatus)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status "${newStatus}". Must be a recognized registration lifecycle status.`,
      });
    }

    // Skip redundant updates
    if (reg.payment_status === newStatus) {
      return res.status(200).json({
        success: true,
        message: `Application is already '${newStatus}'.`,
      });
    }

    // Enforce the lifecycle order (one step forward, cancel any time, final states locked)
    const allowed = allowedNextStatuses(reg.payment_status);
    if (!allowed.includes(newStatus)) {
      return res.status(400).json({
        success: false,
        message: allowed.length
          ? `An application that is '${reg.payment_status}' can only be moved to: ${allowed.join(', ')}.`
          : `This application is '${reg.payment_status}', which is final and can no longer be changed.`,
      });
    }

    // Seats: approving takes a seat, so there must be one free for this course
    const course = await findCourseForSkill(pool, reg.interested_skill);
    const takesSeat = SEAT_HOLDING_STATUSES.includes(newStatus) && !SEAT_HOLDING_STATUSES.includes(reg.payment_status);
    if (course && takesSeat) {
      const held = await countSeatsHeld(pool, course.title);
      const total = Number(course.seats_total) || 0;
      if (held >= total) {
        return res.status(409).json({
          success: false,
          message: `No seats left for '${course.title}' (${held}/${total} taken). Increase the total seats for this offering before approving.`,
        });
      }
    }

    await pool.query('UPDATE `registrations` SET `payment_status` = ? WHERE `id` = ?', [
      newStatus,
      id,
    ]);

    // Keep the stored seat count in step (cancelling an approved application releases its seat)
    if (course) {
      try {
        const held = await countSeatsHeld(pool, course.title);
        await pool.query('UPDATE `courses` SET `seats_available` = GREATEST(0, `seats_total` - ?) WHERE `id` = ?', [
          held,
          course.id,
        ]);
      } catch (seatErr) {
        console.warn('[Admin] Seat count refresh skipped:', seatErr.message);
      }
    }

    // Send corresponding branded email notification
    let emailResult = null;
    try {
      const lowerStatus = newStatus.toLowerCase();
      if (lowerStatus === 'confirmed' || lowerStatus === 'paid') {
        emailResult = await sendPaymentConfirmationEmail({
          fullName: reg.full_name,
          email: reg.email,
          phone: reg.full_phone || reg.phone,
          courseTitle: reg.interested_skill,
          applicationRef: reg.application_ref,
          amount: reg.total_amount
            ? `₹${Number(reg.total_amount).toLocaleString('en-IN')}`
            : reg.course_fee
            ? `₹${Number(reg.course_fee).toLocaleString('en-IN')}`
            : 'Official Enrollment Fee',
          paymentMethod: reg.payment_ref || 'Verified by GNI Admissions',
          transactionId: reg.payment_ref || reg.application_ref,
        });
      } else {
        emailResult = await sendApplicationStatusUpdateEmail(
          {
            fullName: reg.full_name,
            email: reg.email,
            phone: reg.full_phone || reg.phone,
            courseTitle: reg.interested_skill,
            applicationRef: reg.application_ref,
          },
          newStatus
        );
      }
    } catch (mailErr) {
      console.warn(`[Admin] Failed to send status update email to ${reg.email}:`, mailErr.message);
    }

    return res.status(200).json({
      success: true,
      message: `Application status updated to '${newStatus}'.`,
      emailNotification: emailResult ? { sent: emailResult.success } : null,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to update application status.',
      error: error.message,
    });
  }
};

/**
 * -------------------------------------------------------------
 * Admin: Broadcast course / workshop update to enrolled students
 * -------------------------------------------------------------
 */
export const notifyCourseStudents = async (req, res) => {
  try {
    const { courseId } = req.params;
    const { noticeTitle, message, scheduleDate, venueLocation } = req.body;

    if (!noticeTitle || !message) {
      return res.status(400).json({
        success: false,
        message: 'Notice title and message are required.',
      });
    }

    const pool = getPool();
    let courseTitle = 'Heritage Learning Program';
    if (courseId && courseId !== 'all') {
      const [courses] = await pool.query('SELECT title FROM courses WHERE id = ?', [courseId]);
      if (courses.length > 0) {
        courseTitle = courses[0].title;
      }
    }

    let regQuery =
      "SELECT id, full_name, email, phone, full_phone, interested_skill, application_ref FROM `registrations` WHERE `payment_status` NOT IN ('Cancelled', 'Rejected')";
    const params = [];
    if (courseId && courseId !== 'all') {
      regQuery += ' AND `interested_skill` LIKE ?';
      params.push(`%${courseTitle}%`);
    }

    const [students] = await pool.query(regQuery, params);

    if (students.length === 0) {
      return res.status(200).json({
        success: true,
        message: 'No active enrolled students found for this offering.',
        notifiedCount: 0,
      });
    }

    const results = await Promise.allSettled(
      students.map((s) =>
        sendCourseUpdateEmail(
          {
            fullName: s.full_name,
            email: s.email,
            phone: s.full_phone || s.phone,
            courseTitle: s.interested_skill || courseTitle,
          },
          {
            title: noticeTitle,
            message,
            scheduleDate: scheduleDate || 'Refer to student timetable',
            venueLocation: venueLocation || 'GNI Campus, Coimbatore / Virtual Studio',
          }
        )
      )
    );

    const successCount = results.filter((r) => r.status === 'fulfilled' && r.value.success).length;

    return res.status(200).json({
      success: true,
      message: `Course update dispatched to ${successCount} of ${students.length} students.`,
      notifiedCount: successCount,
      totalStudents: students.length,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to notify course students.',
      error: error.message,
    });
  }
};

/**
 * -------------------------------------------------------------
 * Admin: Delete a student registration record
 * -------------------------------------------------------------
 */
export const deleteRegistration = async (req, res) => {
  try {
    const { id } = req.params;
    const pool = getPool();

    await pool.query('DELETE FROM `registrations` WHERE `id` = ?', [id]);

    return res.status(200).json({
      success: true,
      message: 'Application record deleted successfully.',
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to delete application record.',
      error: error.message,
    });
  }
};

/**
 * -------------------------------------------------------------
 * 5. Admin Dashboard Statistics (Card Ordering & Accurate Counts)
 * -------------------------------------------------------------
 */
export const getAdminStats = async (req, res) => {
  try {
    const pool = getPool();

    let totalRegistrations = 0;
    let confirmedStudents = 0;

    try {
      const [regRows] = await pool.query(
        'SELECT COUNT(*) as total, SUM(CASE WHEN payment_status NOT IN (\'Cancelled\', \'Rejected\') THEN 1 ELSE 0 END) as confirmed FROM `registrations`'
      );
      totalRegistrations = regRows[0]?.total || 0;
      confirmedStudents = regRows[0]?.confirmed || 0;
    } catch (e) {
      console.warn('[AdminStats] Reg count fallback:', e.message);
    }

    let totalCourses = 0;
    let activeOffers = 0;
    let workshopsCount = 0;
    let journeysCount = 0;

    try {
      const [courseRows] = await pool.query(
        `SELECT 
          COUNT(*) as total,
          SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as active_total,
          SUM(CASE WHEN is_active = 1 AND (LOWER(category) LIKE '%workshop%' OR LOWER(title) LIKE '%workshop%') THEN 1 ELSE 0 END) as workshops,
          SUM(CASE WHEN is_active = 1 AND (LOWER(category) LIKE '%journey%' OR LOWER(title) LIKE '%journey%' OR LOWER(category) LIKE '%cohort%') THEN 1 ELSE 0 END) as journeys,
          SUM(CASE WHEN is_active = 1 AND discount_price < original_price THEN 1 ELSE 0 END) as offers
        FROM \`courses\``
      );

      const r = courseRows[0] || {};
      totalCourses = Number(r.active_total ?? r.total ?? 4);
      workshopsCount = Number(r.workshops ?? 2);
      journeysCount = Number(r.journeys ?? 2);
      activeOffers = Number(r.offers ?? 2);
    } catch (e) {
      console.warn('[AdminStats] Course count fallback:', e.message);
    }

    return res.status(200).json({
      success: true,
      data: {
        // Card 1: Registered Students (Visually Prominent)
        registeredStudents: totalRegistrations,
        confirmedStudents,

        // Card 2: Total Offerings
        totalOfferings: totalCourses || 4,

        // Card 3: Workshops & Learning Journeys
        workshopsCount,
        journeysCount,
        workshopsAndJourneys: workshopsCount + journeysCount,

        // Card 4: Active Discounts
        activeDiscounts: activeOffers,

        // Legacy compatibility keys
        totalRegistrations,
        totalCourses: totalCourses || 4,
        activeOffers,

        systemStatus: 'Online',
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve stats',
      error: error.message,
    });
  }
};

// Status groups used by the analytics dashboard.
const PENDING_STATUS_LIST = ['Pending Offline Payment at Campus', 'Pending Verification', 'Pending'];
const CONFIRMED_STATUS_LIST = ['Confirmed', 'Completed'];
const ACTIVE_STATUS_LIST = ['Approved', 'Confirmed', 'Completed'];

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

// Percent helper that never divides by zero.
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

/**
 * -------------------------------------------------------------
 * 6. Admin Analytics (charts, funnels, monthly trend)
 *
 * Every query is isolated so a single missing column or an empty
 * table cannot break the whole dashboard.
 * -------------------------------------------------------------
 */
export const getAdminAnalytics = async (req, res) => {
  const pool = getPool();

  const safeQuery = async (label, sql, params = []) => {
    try {
      const [rows] = await pool.query(sql, params);
      return rows;
    } catch (err) {
      console.warn(`[AdminAnalytics] ${label} fallback:`, err.message);
      return [];
    }
  };

  try {
    // --- Application totals & revenue ------------------------------------
    const totalsRows = await safeQuery(
      'totals',
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN payment_status IN (${PENDING_STATUS_LIST.map(() => '?').join(',')}) THEN 1 ELSE 0 END) AS pending,
         SUM(CASE WHEN payment_status IN (${ACTIVE_STATUS_LIST.map(() => '?').join(',')}) THEN 1 ELSE 0 END) AS active,
         SUM(CASE WHEN payment_status IN (${CONFIRMED_STATUS_LIST.map(() => '?').join(',')}) THEN 1 ELSE 0 END) AS confirmed,
         SUM(CASE WHEN payment_status = 'Completed' THEN 1 ELSE 0 END) AS completed,
         SUM(CASE WHEN payment_status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled,
         SUM(CASE WHEN payment_status = 'Rejected' THEN 1 ELSE 0 END) AS rejected,
         SUM(CASE WHEN payment_status IN (${CONFIRMED_STATUS_LIST.map(() => '?').join(',')}) THEN COALESCE(total_amount, course_fee, 0) ELSE 0 END) AS revenue_confirmed,
         SUM(CASE WHEN payment_status NOT IN ('Cancelled','Rejected') THEN COALESCE(total_amount, course_fee, 0) ELSE 0 END) AS revenue_pipeline
       FROM \`registrations\``,
      [...PENDING_STATUS_LIST, ...ACTIVE_STATUS_LIST, ...CONFIRMED_STATUS_LIST, ...CONFIRMED_STATUS_LIST]
    );

    const t = totalsRows[0] || {};
    const total = num(t.total);
    const pending = num(t.pending);
    const active = num(t.active);
    const confirmed = num(t.confirmed);
    const completed = num(t.completed);
    const cancelled = num(t.cancelled);
    const rejected = num(t.rejected);
    const closed = cancelled + rejected;

    // --- This month vs last month ---------------------------------------
    const monthRows = await safeQuery(
      'monthCompare',
      `SELECT
         SUM(CASE WHEN created_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN 1 ELSE 0 END) AS this_month,
         SUM(CASE WHEN created_at >= DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 1 MONTH), '%Y-%m-01')
                   AND created_at < DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN 1 ELSE 0 END) AS last_month,
         SUM(CASE WHEN DATE(created_at) = CURDATE() THEN 1 ELSE 0 END) AS today
       FROM \`registrations\``
    );
    const thisMonth = num(monthRows[0]?.this_month);
    const lastMonth = num(monthRows[0]?.last_month);
    const today = num(monthRows[0]?.today);
    const monthGrowth = pct(thisMonth - lastMonth, lastMonth || 1) * (lastMonth ? 1 : 0);

    // --- Status breakdown -----------------------------------------------
    const statusRows = await safeQuery(
      'statusBreakdown',
      'SELECT payment_status AS status, COUNT(*) AS total FROM `registrations` GROUP BY payment_status ORDER BY total DESC'
    );
    const statusBreakdown = statusRows.map((row) => ({
      status: row.status || 'Pending',
      count: num(row.total),
      group:
        CONFIRMED_STATUS_LIST.includes(row.status) || row.status === 'Approved'
          ? 'confirmed'
          : PENDING_STATUS_LIST.includes(row.status)
          ? 'pending'
          : 'closed',
    }));

    // --- Course breakdown (top 8) ---------------------------------------
    const courseRows = await safeQuery(
      'courseBreakdown',
      `SELECT interested_skill AS course,
              COUNT(*) AS total,
              SUM(CASE WHEN payment_status IN (${ACTIVE_STATUS_LIST.map(() => '?').join(',')}) THEN 1 ELSE 0 END) AS active
       FROM \`registrations\`
       WHERE interested_skill IS NOT NULL AND interested_skill <> ''
       GROUP BY interested_skill
       ORDER BY total DESC
       LIMIT 8`,
      ACTIVE_STATUS_LIST
    );
    const courseBreakdown = courseRows.map((row) => ({
      course: row.course || 'Unspecified',
      total: num(row.total),
      active: num(row.active),
      share: pct(num(row.total), total),
    }));

    // --- Last 6 months trend (missing months filled with 0) -------------
    const trendRows = await safeQuery(
      'monthlyTrend',
      `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month,
              COUNT(*) AS total,
              SUM(CASE WHEN payment_status IN (${ACTIVE_STATUS_LIST.map(() => '?').join(',')}) THEN 1 ELSE 0 END) AS active
       FROM \`registrations\`
       WHERE created_at >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 5 MONTH)
       GROUP BY month
       ORDER BY month ASC`,
      ACTIVE_STATUS_LIST
    );

    const trendMap = new Map(trendRows.map((row) => [row.month, { total: num(row.total), active: num(row.active) }]));
    const monthlyTrend = [];
    const now = new Date();
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const entry = trendMap.get(key) || { total: 0, active: 0 };
      monthlyTrend.push({
        month: key,
        label: d.toLocaleDateString('en-IN', { month: 'short' }),
        total: entry.total,
        active: entry.active,
      });
    }

    // --- Recent applications --------------------------------------------
    const recentRows = await safeQuery(
      'recentApplications',
      `SELECT id, application_ref, full_name, email, interested_skill, payment_status, total_amount, created_at
       FROM \`registrations\`
       ORDER BY id DESC
       LIMIT 6`
    );
    const recentApplications = recentRows.map((row) => ({
      id: row.id,
      applicationRef: row.application_ref || `GNI-APP-${row.id}`,
      fullName: row.full_name || 'Unnamed applicant',
      email: row.email || '',
      course: row.interested_skill || '—',
      status: row.payment_status || 'Pending',
      amount: row.total_amount === null ? null : num(row.total_amount),
      createdAt: row.created_at,
    }));

    return res.status(200).json({
      success: true,
      data: {
        totals: {
          total,
          pending,
          active,
          confirmed,
          completed,
          closed,
          cancelled,
          rejected,
          thisMonth,
          lastMonth,
          today,
          monthGrowth,
          conversionRate: pct(confirmed, total),
          pendingRate: pct(pending, total),
          revenueConfirmed: num(t.revenue_confirmed),
          revenuePipeline: num(t.revenue_pipeline),
        },
        statusBreakdown,
        courseBreakdown,
        monthlyTrend,
        recentApplications,
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error('[AdminAnalytics] error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to build analytics data.',
      error: error.message,
    });
  }
};

/**
 * -------------------------------------------------------------
 * 7. Admin Export: Applications as CSV
 *
 * Streams every matching application (default cap 20,000 rows) so the
 * admin can take the data into Excel / Google Sheets.
 * -------------------------------------------------------------
 */
const CSV_COLUMNS = [
  ['Reference', 'application_ref'],
  ['Full name', 'full_name'],
  ['Email', 'email'],
  ['Phone', 'full_phone'],
  ['Phone (raw)', 'phone'],
  ['Country', 'country'],
  ['Location', 'location'],
  ['Profession', 'profession'],
  ['Course', 'interested_skill'],
  ['Duration', 'course_duration'],
  ['Batch', 'batch'],
  ['Course fee', 'course_fee'],
  ['Total payable', 'total_amount'],
  ['Status', 'payment_status'],
  ['Payment reference', 'payment_ref'],
  ['Experience', 'experience_level'],
  ['Learning purpose', 'learning_purpose'],
  ['Applied on', 'created_at'],
  ['Last updated', 'updated_at'],
];

const csvEscape = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;

export const exportAdminRegistrationsCsv = async (req, res) => {
  try {
    const { search = '', skill = '' } = req.query;
    const pool = getPool();

    let query = 'SELECT * FROM `registrations` WHERE 1=1';
    const params = [];

    if (skill && skill !== 'all') {
      query += ' AND `interested_skill` LIKE ?';
      params.push(`%${skill}%`);
    }

    if (search) {
      query += ' AND (`full_name` LIKE ? OR `email` LIKE ? OR `phone` LIKE ? OR `location` LIKE ? OR `application_ref` LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s, s, s);
    }

    query += ' ORDER BY `id` DESC LIMIT 20000';

    const [rows] = await pool.query(query, params);

    const header = CSV_COLUMNS.map(([label]) => csvEscape(label)).join(',');
    const body = rows.map((row) =>
      CSV_COLUMNS.map(([, key]) => {
        // `full_phone` may be empty for legacy rows; fall back to `phone`.
        if (key === 'full_phone' && !row.full_phone) return csvEscape(row.phone);
        return csvEscape(row[key]);
      }).join(',')
    );
    const csv = [header, ...body].join('\r\n');
    const filename = `gni-applications-${new Date().toISOString().slice(0, 10)}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    // BOM keeps Excel happy with non-ASCII names.
    return res.status(200).send(`\uFEFF${csv}`);
  } catch (error) {
    console.error('[AdminExport] CSV error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to export applications.',
      error: error.message,
    });
  }
};
