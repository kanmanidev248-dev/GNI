import { getPool } from '../config/mysql.js';
import { sendStudentPortalOtpEmail } from '../services/emailService.js';
import {
  createStudentOtp,
  verifyStudentOtp as verifyOtpCode,
  issueStudentToken,
} from '../services/studentAuth.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const GENERIC_OTP_MESSAGE =
  'If this email has an application with us, a 6-digit verification code has been sent. Please check your inbox and spam folder.';

/**
 * POST /api/portal/request-otp
 * Sends a sign-in code when the email belongs to an applicant. The response is
 * intentionally generic so the endpoint cannot be used to discover applicants.
 */
export const requestStudentOtp = async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();

    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid email address.',
      });
    }

    // Always create the OTP so the resend cooldown behaves the same for every
    // address (prevents timing/behaviour based email enumeration).
    const created = createStudentOtp(email);

    if (created.cooldown) {
      return res.status(429).json({
        success: false,
        message: `Please wait ${created.retryAfter} seconds before requesting another code.`,
        retryAfter: created.retryAfter,
      });
    }

    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT `full_name` FROM `registrations` WHERE `email` = ? ORDER BY `id` DESC LIMIT 1',
      [email]
    );

    if (!rows.length) {
      return res.status(200).json({ success: true, message: GENERIC_OTP_MESSAGE });
    }

    const sent = await sendStudentPortalOtpEmail(email, created.otp, rows[0].full_name || '');

    if (!sent.success) {
      return res.status(502).json({
        success: false,
        message: 'Unable to send the verification email right now. Please try again shortly.',
      });
    }

    return res.status(200).json({
      success: true,
      message: GENERIC_OTP_MESSAGE,
      expiresInSeconds: 600,
      simulated: !!sent.simulated,
    });
  } catch (error) {
    console.error('[StudentPortal] request-otp error:', error);
    return res.status(500).json({
      success: false,
      message: 'Unable to process the sign-in request right now. Please try again.',
    });
  }
};

/**
 * POST /api/portal/verify-otp
 * Verifies the emailed code and returns a signed student session token.
 */
export const verifyStudentOtp = async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const otp = String(req.body?.otp || '').replace(/\s+/g, '').trim();

    if (!EMAIL_REGEX.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid email address.',
      });
    }

    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter the 6-digit verification code from your email.',
      });
    }

    const result = verifyOtpCode(email, otp);

    if (!result.ok) {
      if (result.reason === 'expired') {
        return res.status(400).json({
          success: false,
          message: 'This verification code has expired. Please request a new code.',
        });
      }
      if (result.reason === 'locked') {
        return res.status(429).json({
          success: false,
          message: 'Too many incorrect attempts. Please request a new code.',
        });
      }
      return res.status(400).json({
        success: false,
        message: `Incorrect verification code. ${result.remaining} attempt(s) remaining.`,
      });
    }

    const pool = getPool();
    const [rows] = await pool.query(
      'SELECT `full_name` FROM `registrations` WHERE `email` = ? ORDER BY `id` DESC LIMIT 1',
      [email]
    );

    if (!rows.length) {
      return res.status(401).json({
        success: false,
        message: 'No application was found for this email address.',
      });
    }

    const { token, expiresAt } = issueStudentToken(email, rows[0].full_name || '');

    return res.status(200).json({
      success: true,
      message: 'Verification successful.',
      token,
      expiresAt,
      student: {
        email,
        name: rows[0].full_name || '',
      },
    });
  } catch (error) {
    console.error('[StudentPortal] verify-otp error:', error);
    return res.status(500).json({
      success: false,
      message: 'Unable to verify the code right now. Please try again.',
    });
  }
};

/**
 * GET /api/portal/applications
 * Returns the signed-in student's applications (safe public fields only).
 */
export const getMyApplications = async (req, res) => {
  try {
    const email = String(req.student?.email || '').toLowerCase().trim();

    if (!email) {
      return res.status(401).json({
        success: false,
        message: 'Student authentication required.',
      });
    }

    const pool = getPool();
    const [rows] = await pool.query(
      `SELECT
         \`id\`, \`application_ref\`, \`full_name\`, \`email\`, \`phone\`,
         \`interested_skill\`, \`course_duration\`, \`batch\`,
         \`course_fee\`, \`total_amount\`, \`payment_status\`,
         \`created_at\`, \`updated_at\`
       FROM \`registrations\`
       WHERE \`email\` = ?
       ORDER BY \`id\` DESC`,
      [email]
    );

    const data = rows.map((row) => ({
      id: row.id,
      applicationRef: row.application_ref || `GNI-APP-${row.id}`,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone,
      courseName: row.interested_skill,
      duration: row.course_duration,
      batch: row.batch,
      courseFee: row.course_fee === null ? null : Number(row.course_fee),
      totalAmount: row.total_amount === null ? null : Number(row.total_amount),
      status: row.payment_status || 'Pending',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));

    return res.status(200).json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error('[StudentPortal] applications error:', error);
    return res.status(500).json({
      success: false,
      message: 'Unable to load your applications right now. Please try again.',
    });
  }
};
