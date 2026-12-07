import express from 'express';
import {
  getAdminRegistrations,
  updateRegistrationStatus,
  deleteRegistration,
  notifyCourseStudents,
  getAdminStats,
  getAdminAnalytics,
  exportAdminRegistrationsCsv,
  adminLogin,
  verifyAdminLoginOtp,
  resendAdminLoginOtp,
  adminForgotPassword,
  verifyAdminResetOtp,
  resetAdminPassword,
  adminLogout,
} from '../controllers/adminController.js';
import { requireAdmin } from '../middleware/requireAdmin.js';

const router = express.Router();

// Admin Authentication & 2FA OTP (public: these run before a session exists)
router.post('/login', adminLogin);
router.post('/verify-otp', verifyAdminLoginOtp);
router.post('/resend-otp', resendAdminLoginOtp);
router.post('/logout', requireAdmin, adminLogout);

// Admin Password Reset Flow (public: runs before a session exists)
router.post('/forgot-password', adminForgotPassword);
router.post('/verify-reset-otp', verifyAdminResetOtp);
router.post('/reset-password', resetAdminPassword);

// Student Registrations & Applications Management (admin only)
router.get('/registrations', requireAdmin, getAdminRegistrations);
router.get('/registrations/export', requireAdmin, exportAdminRegistrationsCsv);
router.patch('/registrations/:id/status', requireAdmin, updateRegistrationStatus);
router.delete('/registrations/:id', requireAdmin, deleteRegistration);
router.post('/courses/:courseId/notify-students', requireAdmin, notifyCourseStudents);

// Dashboard Statistics & Analytics (admin only)
router.get('/stats', requireAdmin, getAdminStats);
router.get('/analytics', requireAdmin, getAdminAnalytics);

export default router;
