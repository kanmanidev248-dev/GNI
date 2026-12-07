import { verifyAdminSession } from '../services/adminSession.js';

/**
 * Extract the admin token from the Authorization header (Bearer) or the
 * x-admin-token fallback header.
 */
function extractToken(req) {
  const header = req.headers?.authorization || '';
  if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim();
  }
  if (req.headers?.['x-admin-token']) {
    return String(req.headers['x-admin-token']).trim();
  }
  return '';
}

/**
 * Gate every admin-only endpoint behind a valid, unexpired session token.
 * On failure returns 401 so the frontend can clear the stored token and
 * return the admin to the login screen.
 */
export const requireAdmin = (req, res, next) => {
  const token = extractToken(req);
  const session = verifyAdminSession(token);

  if (!session) {
    return res.status(401).json({
      success: false,
      code: 'ADMIN_AUTH_REQUIRED',
      message: 'Admin authentication required. Please sign in again.',
    });
  }

  req.admin = { email: session.email, role: session.role, token };
  return next();
};

export default requireAdmin;
