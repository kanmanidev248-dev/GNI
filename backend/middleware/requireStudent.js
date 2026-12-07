import { verifyStudentToken } from '../services/studentAuth.js';

function extractToken(req) {
  const header = req.headers?.authorization || '';
  if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim();
  }
  return '';
}

/**
 * Gate student portal endpoints behind a valid student session token.
 */
export const requireStudent = (req, res, next) => {
  const token = extractToken(req);
  const payload = verifyStudentToken(token);

  if (!payload) {
    return res.status(401).json({
      success: false,
      code: 'STUDENT_AUTH_REQUIRED',
      message: 'Student session expired. Please sign in again with your email.',
    });
  }

  req.student = { email: payload.sub, name: payload.name || '' };
  return next();
};

export default requireStudent;
