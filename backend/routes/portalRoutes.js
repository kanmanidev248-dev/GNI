import express from 'express';
import rateLimit from 'express-rate-limit';
import {
  requestStudentOtp,
  verifyStudentOtp,
  getMyApplications,
} from '../controllers/portalController.js';
import { requireStudent } from '../middleware/requireStudent.js';

const router = express.Router();

// Limit OTP requests / verification attempts per IP to prevent abuse.
const otpRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many sign-in codes requested from this network. Please try again later.',
  },
});

const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many verification attempts. Please wait and try again.',
  },
});

// Public: request and verify the emailed sign-in code
router.post('/request-otp', otpRequestLimiter, requestStudentOtp);
router.post('/verify-otp', otpVerifyLimiter, verifyStudentOtp);

// Student only: view own applications
router.get('/applications', requireStudent, getMyApplications);

export default router;
