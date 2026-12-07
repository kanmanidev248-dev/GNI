import { DEFAULT_PILLARS } from '../data/pillarData';
import { DEFAULT_COURSES } from '../data/coursesData';

const getApiBaseUrl = () => {
  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL;
  }
  if (typeof window !== 'undefined') {
    // Relative '/api' routes via Vite dev proxy on port 5173 or directly on port 5000/production
    return '/api';
  }
  return 'https://api.globalnagasinstitute.com/api';
};

const API_BASE_URL = getApiBaseUrl();

const ADMIN_TOKEN_KEY = 'gni_admin_token';

/**
 * Read the admin session token stored after OTP verification.
 */
export const getAdminToken = () => {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY) || '';
  } catch (_) {
    return '';
  }
};

/**
 * Build headers with the admin Bearer token (when signed in).
 */
function adminHeaders(extra = {}) {
  const token = getAdminToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

const STUDENT_TOKEN_KEY = 'gni_student_token';

/**
 * Read the student portal session token stored after email OTP verification.
 */
export const getStudentToken = () => {
  try {
    return localStorage.getItem(STUDENT_TOKEN_KEY) || '';
  } catch (_) {
    return '';
  }
};

/**
 * Build headers with the student Bearer token (when signed in).
 */
function studentHeaders(extra = {}) {
  const token = getStudentToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

function notifyStudentUnauthorized() {
  try {
    localStorage.removeItem(STUDENT_TOKEN_KEY);
  } catch (_) {}
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gni-student-unauthorized'));
  }
}

async function assertStudentOk(response) {
  if (response.status !== 401) return;
  notifyStudentUnauthorized();

  let message = 'Student session expired. Please sign in again with your email.';
  try {
    const data = await response.clone().json();
    if (data && data.message) message = data.message;
  } catch (_) {}

  const err = new Error(message);
  err.status = 401;
  throw err;
}

/**
 * Clear the locally stored student session token.
 */
export const studentLogout = () => {
  try {
    localStorage.removeItem(STUDENT_TOKEN_KEY);
  } catch (_) {}
};

/**
 * Notify the app (and clear the stored token) when the admin session expires.
 */
function notifyAdminUnauthorized() {
  try {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch (_) {}
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gni-admin-unauthorized'));
  }
}

/**
 * Throw a helpful error and reset the admin session on 401 responses.
 */
async function assertAdminOk(response) {
  if (response.status !== 401) return;
  notifyAdminUnauthorized();

  let message = 'Admin session expired. Please sign in again.';
  try {
    const data = await response.clone().json();
    if (data && data.message) message = data.message;
  } catch (_) {}

  const err = new Error(message);
  err.status = 401;
  throw err;
}

// Safe fetch with built-in timeout to prevent browser network timeouts / unresponsiveness
async function fetchWithTimeout(url, options = {}, timeoutMs = 8500) {
  const { adminAuth = false, studentAuth = false, ...fetchOptions } = options;
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      ...fetchOptions,
      signal: controller.signal,
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        ...(adminAuth ? adminHeaders() : {}),
        ...(studentAuth ? studentHeaders() : {}),
        ...(fetchOptions.headers || {}),
      },
    });
    clearTimeout(id);
    return res;
  } catch (e) {
    clearTimeout(id);
    throw e;
  }
}

/**
 * Check Real-time Registration Status & Eligibility for Email and/or Phone
 */
export const checkRegistrationEligibility = async ({ email = '', phone = '', courseName = '' } = {}) => {
  try {
    const params = new URLSearchParams();
    if (email) params.append('email', email);
    if (phone) params.append('phone', phone);
    if (courseName) params.append('courseName', courseName);

    const response = await fetchWithTimeout(`${API_BASE_URL}/check-registration?${params.toString()}`, {}, 3500);
    if (!response.ok) {
      return { success: true, eligible: true };
    }
    return await response.json();
  } catch (err) {
    console.warn('[checkRegistrationEligibility] Fallback / timeout:', err.message);
    return { success: true, eligible: true };
  }
};

export const checkEmailEligibility = async (email, courseName = '') => {
  return checkRegistrationEligibility({ email, courseName });
};

/**
 * Register a new user at Global Nagas Institute
 */
export const registerUser = async (userData) => {
  try {
    const response = await fetch(`${API_BASE_URL}/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(userData),
    });

    const data = await response.json();

    if (!response.ok) {
      const error = new Error(data.message || 'Registration failed');
      error.errors = data.errors || {};
      error.status = response.status;
      throw error;
    }

    return data;
  } catch (error) {
    if (error.status) throw error;
    const netErr = new Error('Unable to connect to the server. Please ensure the backend is running and try again.');
    netErr.errors = { general: 'Network connection error' };
    throw netErr;
  }
};

/**
 * Student Portal: request a sign-in code by email
 */
export const requestStudentOtp = async (email) => {
  const response = await fetch(`${API_BASE_URL}/portal/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.message || 'Unable to send the verification code.');
    err.status = response.status;
    err.retryAfter = data.retryAfter;
    throw err;
  }
  return data;
};

/**
 * Student Portal: verify the emailed code and start a session
 */
export const verifyStudentOtp = async (email, otp) => {
  const response = await fetch(`${API_BASE_URL}/portal/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, otp }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.message || 'Invalid or expired verification code.');
    err.status = response.status;
    throw err;
  }
  return data;
};

/**
 * Student Portal: load the signed-in student's applications
 */
export const fetchMyApplications = async () => {
  const response = await fetchWithTimeout(`${API_BASE_URL}/portal/applications`, { studentAuth: true }, 8000);
  await assertStudentOk(response);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'Failed to load your applications.');
  return data.data || [];
};

/**
 * Get active courses for public website
 */
export const fetchActiveCourses = async () => {
  try {
    const response = await fetchWithTimeout(`${API_BASE_URL}/courses`, {}, 4000);
    if (!response.ok) throw new Error('Failed to fetch courses');
    const data = await response.json();
    return data.data || [];
  } catch (err) {
    console.warn('[API] Courses fetch failed, checking localStorage or defaults:', err.message);
    const local = localStorage.getItem('gni_custom_courses');
    if (local) {
      try {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.filter((c) => c.is_active);
      } catch (e) {
        // fallback
      }
    }
    return DEFAULT_COURSES.filter((c) => c.is_active);
  }
};

/**
 * Public: Get one active course by slug (or id) for the detail page.
 * Falls back to the cached list when the single-course endpoint is unreachable.
 */
export const fetchCourseBySlug = async (slug) => {
  const key = String(slug || '').trim();
  if (!key) return null;

  try {
    const response = await fetchWithTimeout(
      `${API_BASE_URL}/courses/${encodeURIComponent(key)}`,
      {},
      5000
    );
    const data = await response.json().catch(() => ({}));

    if (response.status === 404) {
      const err = new Error(data.message || 'This course could not be found.');
      err.status = 404;
      throw err;
    }
    if (!response.ok) throw new Error(data.message || 'Failed to load course.');
    return data.data || null;
  } catch (err) {
    if (err.status === 404) throw err;
    console.warn('[API] Single course fetch failed, using cached list:', err.message);
    const list = await fetchActiveCourses();
    const lower = key.toLowerCase();
    return (
      (list || []).find(
        (c) => String(c.slug || '').toLowerCase() === lower || String(c.id) === lower
      ) || null
    );
  }
};

/**
 * Public: Get approved course pricing & durations configuration
 */
export const fetchPricingConfig = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/courses/pricing-config`);
    if (!response.ok) throw new Error('Failed to fetch pricing config');
    const data = await response.json();
    return data.data || [];
  } catch (err) {
    console.warn('[API] Pricing config fetch error:', err.message);
    return null;
  }
};

/**
 * Public: Request server-side trusted course fee calculation
 */
export const calculateCourseFee = async (courseName, duration) => {
  try {
    const response = await fetch(`${API_BASE_URL}/courses/calculate-fee`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ courseName, duration }),
    });
    if (!response.ok) throw new Error('Failed to calculate course fee');
    const data = await response.json();
    return data.data || null;
  } catch (err) {
    console.warn('[API] Dynamic fee calculation error:', err.message);
    return null;
  }
};

/**
 * Admin: Get all courses (active + inactive)
 */
export const fetchAllCourses = async () => {
  try {
    const response = await fetchWithTimeout(`${API_BASE_URL}/courses/all`, { adminAuth: true }, 4000);
    await assertAdminOk(response);
    if (!response.ok) throw new Error('Failed to fetch all courses');
    const data = await response.json();
    return data.data || [];
  } catch (err) {
    console.warn('[API] Admin all courses fetch error:', err.message);
    const local = localStorage.getItem('gni_custom_courses');
    if (local) {
      try {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) {
        // fallback
      }
    }
    return DEFAULT_COURSES;
  }
};

/**
 * Admin: Create a new course
 */
export const createCourse = async (courseData) => {
  const response = await fetch(`${API_BASE_URL}/courses`, {
    method: 'POST',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(courseData),
  });
  await assertAdminOk(response);
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Failed to create course');
  return result;
};

/**
 * Admin: Update course & discount offers
 */
export const updateCourse = async (id, courseData) => {
  const response = await fetch(`${API_BASE_URL}/courses/${id}`, {
    method: 'PUT',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(courseData),
  });
  await assertAdminOk(response);
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Failed to update course');
  return result;
};

/**
 * Admin: Toggle course status
 */
export const toggleCourseStatus = async (id, is_active) => {
  const response = await fetch(`${API_BASE_URL}/courses/${id}/status`, {
    method: 'PATCH',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ is_active }),
  });
  await assertAdminOk(response);
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Failed to change course status');
  return result;
};

/**
 * Admin: Delete course
 */
export const deleteCourse = async (id) => {
  const response = await fetch(`${API_BASE_URL}/courses/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(),
  });
  await assertAdminOk(response);
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || 'Failed to delete course');
  return result;
};

/**
 * Admin: Get student registrations
 */
export const fetchAdminRegistrations = async (search = '', skill = '') => {
  try {
    const q = new URLSearchParams();
    if (search) q.append('search', search);
    if (skill) q.append('skill', skill);
    const response = await fetchWithTimeout(`${API_BASE_URL}/admin/registrations?${q.toString()}`, { adminAuth: true }, 4000);
    await assertAdminOk(response);
    if (!response.ok) throw new Error('Failed to fetch registrations');
    const data = await response.json();
    return data.data || [];
  } catch (err) {
    console.warn('[API] Admin registrations fetch error:', err.message);
    return [];
  }
};

/**
 * Admin: Get dashboard stats
 */
export const fetchAdminStats = async () => {
  try {
    const response = await fetchWithTimeout(`${API_BASE_URL}/admin/stats`, { adminAuth: true }, 4000);
    await assertAdminOk(response);
    if (!response.ok) throw new Error('Failed to fetch stats');
    const data = await response.json();
    return data.data || { totalRegistrations: 0, totalCourses: 4, activeOffers: 4 };
  } catch (err) {
    return { totalRegistrations: 0, totalCourses: 4, activeOffers: 4 };
  }
};

/**
 * Admin: Get analytics (totals, status mix, course mix, monthly trend)
 */
export const fetchAdminAnalytics = async () => {
  const response = await fetchWithTimeout(`${API_BASE_URL}/admin/analytics`, { adminAuth: true }, 8000);
  await assertAdminOk(response);
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message || 'Failed to fetch analytics');
  }
  const data = await response.json();
  return data.data || null;
};

/**
 * Admin: Download every matching application as a CSV file.
 */
export const downloadAdminRegistrationsCsv = async (search = '', skill = '') => {
  const q = new URLSearchParams();
  if (search) q.append('search', search);
  if (skill) q.append('skill', skill);

  const response = await fetch(`${API_BASE_URL}/admin/registrations/export?${q.toString()}`, {
    headers: adminHeaders(),
  });
  await assertAdminOk(response);

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message || 'Failed to export applications.');
  }

  const blob = await response.blob();

  // Prefer the server-provided filename; fall back to a dated one.
  let filename = `gni-applications-${new Date().toISOString().slice(0, 10)}.csv`;
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  if (match && match[1]) filename = match[1];

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  return { filename };
};

/**
 * Admin Login: Step 1 (Credential verification & request OTP)
 */
export const adminLogin = async (username, password) => {
  const response = await fetch(`${API_BASE_URL}/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Authentication failed');
  return data;
};

/**
 * Admin Login: Step 2 (Verify OTP & receive auth token)
 */
export const verifyAdminLoginOtp = async (otpSessionId, otp) => {
  const response = await fetch(`${API_BASE_URL}/admin/verify-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ otpSessionId, otp }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'OTP verification failed');
  return data;
};

/**
 * Admin Login: Resend OTP
 */
export const resendAdminLoginOtp = async (otpSessionId) => {
  const response = await fetch(`${API_BASE_URL}/admin/resend-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ otpSessionId }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Failed to resend OTP');
  return data;
};

/**
 * Admin Forgot Password: Step 1 (Request reset OTP)
 */
export const adminForgotPassword = async (email) => {
  const response = await fetch(`${API_BASE_URL}/admin/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Failed to initiate password reset');
  return data;
};

/**
 * Admin Forgot Password: Step 2 (Verify reset OTP & get resetToken)
 */
export const verifyAdminResetOtp = async (resetSessionId, otp) => {
  const response = await fetch(`${API_BASE_URL}/admin/verify-reset-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resetSessionId, otp }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Reset code verification failed');
  return data;
};

/**
 * Admin Forgot Password: Step 3 (Submit new password)
 */
export const resetAdminPassword = async (resetToken, newPassword) => {
  const response = await fetch(`${API_BASE_URL}/admin/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ resetToken, newPassword }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Password update failed');
  return data;
};

/**
 * Admin: Update student application status
 */
export const updateRegistrationStatus = async (id, status) => {
  const response = await fetch(`${API_BASE_URL}/admin/registrations/${id}/status`, {
    method: 'PATCH',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status }),
  });
  await assertAdminOk(response);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Failed to update application status');
  return data;
};

/**
 * Admin: Delete a student registration record
 */
export const deleteRegistration = async (id) => {
  const response = await fetch(`${API_BASE_URL}/admin/registrations/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(),
  });
  await assertAdminOk(response);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Failed to delete registration');
  return data;
};

/**
 * Upload an offering image file to the server
 */
export const uploadOfferingImage = async (base64Image, filename = 'image.jpg') => {
  try {
    const response = await fetch(`${API_BASE_URL}/upload`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ image: base64Image, filename }),
    });
    await assertAdminOk(response);
    if (response.ok) {
      const data = await response.json();
      if (data && data.url) return data;
    }
  } catch (err) {
    if (err.status === 401) throw err;
    console.warn('[uploadOfferingImage] Server upload endpoint unavailable, using base64 directly:', err.message);
  }
  // Safe client fallback: return the base64 data URL directly so image is never lost
  return { success: true, url: base64Image };
};

/**
 * Revoke the current admin session token on the server.
 */
export const adminLogout = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/admin/logout`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
    });
    return response.ok;
  } catch (_) {
    return false;
  }
};

/**
 * Resend student registration confirmation email
 */
export const resendConfirmationEmail = async (payload) => {
  const response = await fetch(`${API_BASE_URL}/resend-confirmation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Failed to resend confirmation email');
  return data;
};

/**
 * Admin: Send course/workshop broadcast update email to enrolled students
 */
export const notifyCourseStudents = async (courseId, payload) => {
  const response = await fetch(`${API_BASE_URL}/admin/courses/${courseId}/notify-students`, {
    method: 'POST',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  await assertAdminOk(response);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Failed to notify course students');
  return data;
};

/**
 * Public & Admin: Fetch all Heritage Skill Pillars
 */
export const fetchPillars = async () => {
  try {
    const response = await fetchWithTimeout(`${API_BASE_URL}/pillars`, {}, 4000);
    if (!response.ok) {
      console.warn(`[API] /pillars returned status ${response.status}, using default pillars.`);
      const local = localStorage.getItem('gni_custom_pillars');
      if (local) {
        try {
          const parsed = JSON.parse(local);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        } catch (_) {}
      }
      return DEFAULT_PILLARS;
    }
    const data = await response.json();
    return data.data && data.data.length > 0 ? data.data : DEFAULT_PILLARS;
  } catch (err) {
    console.warn('[API] Pillars fetch fallback:', err.message);
    const local = localStorage.getItem('gni_custom_pillars');
    if (local) {
      try {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (_) {}
    }
    return DEFAULT_PILLARS;
  }
};

/**
 * Admin: Create a new Heritage Skill Pillar
 */
export const createPillar = async (pillarData) => {
  const response = await fetch(`${API_BASE_URL}/pillars`, {
    method: 'POST',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(pillarData),
  });
  await assertAdminOk(response);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Failed to create pillar');
  return data;
};

/**
 * Admin: Update an existing Heritage Skill Pillar
 */
export const updatePillar = async (id, pillarData) => {
  const response = await fetch(`${API_BASE_URL}/pillars/${id}`, {
    method: 'PUT',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(pillarData),
  });
  await assertAdminOk(response);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Failed to update pillar');
  return data;
};

/**
 * Admin: Delete a Heritage Skill Pillar
 */
export const deletePillar = async (id) => {
  const response = await fetch(`${API_BASE_URL}/pillars/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(),
  });
  await assertAdminOk(response);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Failed to delete pillar');
  return data;
};

/**
 * Public: Fetch approved feedbacks for user page
 */
export const fetchPublicFeedbacks = async () => {
  try {
    const response = await fetchWithTimeout(`${API_BASE_URL}/feedbacks`, {}, 3000);
    if (!response.ok) throw new Error('Failed to fetch feedbacks');
    const data = await response.json();
    return data.data || [];
  } catch (err) {
    console.warn('[API] Feedbacks fetch warning:', err.message);
    return [];
  }
};

/**
 * Public: Submit user review / feedback
 */
export const submitFeedback = async (payload) => {
  const response = await fetch(`${API_BASE_URL}/feedbacks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Failed to submit feedback');
  return data;
};

/**
 * Admin: Fetch all feedbacks (approved, pending, rejected)
 */
export const fetchAdminFeedbacks = async () => {
  try {
    const response = await fetchWithTimeout(`${API_BASE_URL}/feedbacks/admin`, { adminAuth: true }, 4000);
    await assertAdminOk(response);
    if (!response.ok) throw new Error('Failed to fetch admin feedbacks');
    const data = await response.json();
    return data.data || [];
  } catch (err) {
    console.warn('[API] Admin feedbacks fetch error:', err.message);
    return [];
  }
};

/**
 * Admin: Update feedback status ('approved' | 'rejected' | 'pending')
 */
export const updateFeedbackStatus = async (id, status) => {
  const response = await fetch(`${API_BASE_URL}/feedbacks/${id}/status`, {
    method: 'PUT',
    headers: adminHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ status }),
  });
  await assertAdminOk(response);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Failed to update feedback status');
  return data;
};

/**
 * Admin: Delete a feedback entry
 */
export const deleteFeedback = async (id) => {
  const response = await fetch(`${API_BASE_URL}/feedbacks/${id}`, {
    method: 'DELETE',
    headers: adminHeaders(),
  });
  await assertAdminOk(response);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Failed to delete feedback');
  return data;
};

export default {
  checkRegistrationEligibility,
  checkEmailEligibility,
  registerUser,
  requestStudentOtp,
  verifyStudentOtp,
  fetchMyApplications,
  studentLogout,
  resendConfirmationEmail,
  fetchActiveCourses,
  fetchCourseBySlug,
  fetchPricingConfig,
  calculateCourseFee,
  fetchAllCourses,
  createCourse,
  updateCourse,
  toggleCourseStatus,
  deleteCourse,
  fetchPillars,
  createPillar,
  updatePillar,
  deletePillar,
  fetchPublicFeedbacks,
  submitFeedback,
  fetchAdminFeedbacks,
  updateFeedbackStatus,
  deleteFeedback,
  fetchAdminRegistrations,
  updateRegistrationStatus,
  deleteRegistration,
  notifyCourseStudents,
  fetchAdminStats,
  fetchAdminAnalytics,
  downloadAdminRegistrationsCsv,
  adminLogin,
  verifyAdminLoginOtp,
  resendAdminLoginOtp,
  adminLogout,
  adminForgotPassword,
  verifyAdminResetOtp,
  resetAdminPassword,
  uploadOfferingImage,
};
