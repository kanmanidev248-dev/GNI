import { escapeHtml, renderGniEmailWrapper } from './emailTemplates.js';

/**
 * Student Portal sign-in OTP email.
 */
export function generateStudentPortalOtpEmail(otp, studentName = '') {
  const name = studentName ? escapeHtml(studentName) : 'Student';

  const contentHtml = `
    <div style="font-family: Georgia, serif; font-size: 18px; font-weight: 700; color: #4A2C20; margin-bottom: 10px;">
      Student Portal Verification Code
    </div>

    <p style="font-size: 13.5px; line-height: 1.6; color: #241A16; margin: 0 0 18px;">
      Hello ${name}, use the following time-limited code to sign in to your <strong>Global Nagas Institute Student Portal</strong> and track your application.
    </p>

    <div style="background-color: #FAF7F0; border: 1.5px dashed #B89555; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 22px;">
      <div style="font-family: 'Courier New', Courier, monospace; font-size: 34px; font-weight: 800; letter-spacing: 9px; color: #4A2C20;">
        ${escapeHtml(otp)}
      </div>
      <p style="margin: 8px 0 0; font-size: 11px; color: #6B4030; font-weight: 600;">
        Valid for 10 minutes &middot; Do not share this code
      </p>
    </div>

    <div style="background-color: #FFFFFF; border: 1px solid #E6DCD0; border-radius: 8px; padding: 12px 14px; margin-bottom: 10px;">
      <p style="margin: 0; font-size: 11.5px; color: #6B4030; line-height: 1.45;">
        <strong>Security Notice:</strong> If you did not request this code, you can safely ignore this email. Your application details remain private.
      </p>
    </div>
  `;

  const html = renderGniEmailWrapper({
    title: 'GNI Student Portal Verification Code',
    preheader: `Your GNI Student Portal verification code is ${otp}. Valid for 10 minutes.`,
    headerTitle: 'GLOBAL NAGAS INSTITUTE',
    headerSubtitle: 'Student Portal Access',
    badgeText: 'Student Portal',
    badgeType: 'gold',
    contentHtml,
    footerNote: 'This verification email was generated automatically by the Global Nagas Institute student portal.',
  });

  const text = `Global Nagas Institute - Student Portal Verification

Hello ${studentName || 'Student'},

Your Student Portal verification code is:

${otp}

This code is valid for 10 minutes. Do not share it with anyone.

If you did not request this code, you can safely ignore this email.

Global Nagas Institute`;

  return {
    subject: `[GNI] Your Student Portal code: ${otp}`,
    html,
    text,
  };
}

export default { generateStudentPortalOtpEmail };
