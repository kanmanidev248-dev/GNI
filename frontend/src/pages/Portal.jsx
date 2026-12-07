import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Mail,
  ShieldCheck,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Clock,
  Copy,
  Check,
  RefreshCw,
  LogOut,
  BookOpen,
  Calendar,
  IndianRupee,
  MessageCircle,
  GraduationCap,
  Sparkles,
  Send,
  ArrowRight,
} from 'lucide-react';
import logo from '../assets/logo.png';
import GniLoader from '../components/GniLoader';
import useSeo from '../hooks/useSeo';
import {
  getStudentToken,
  requestStudentOtp,
  verifyStudentOtp,
  fetchMyApplications,
  resendConfirmationEmail,
  studentLogout,
} from '../services/api';

const PENDING_STATUSES = [
  'Pending Offline Payment at Campus',
  'Pending Verification',
  'Pending',
];

const TIMELINE_STEPS = ['Received', 'Approved', 'Payment Confirmed', 'Enrolled'];

const WHATSAPP_URL = 'https://wa.me/919514334698?text=' +
  encodeURIComponent('Hello GNI, I have a question about my application.');

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatFee(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(value));
}

function statusInfo(status) {
  const raw = status || 'Pending';

  if (PENDING_STATUSES.includes(raw)) {
    return { label: raw, step: 0, done: false, tone: 'amber' };
  }
  if (raw === 'Approved') return { label: raw, step: 1, done: false, tone: 'blue' };
  if (raw === 'Confirmed') return { label: raw, step: 2, done: false, tone: 'emerald' };
  if (raw === 'Completed') return { label: raw, step: 3, done: true, tone: 'green' };
  if (raw === 'Rejected') return { label: raw, step: 0, done: true, final: true, tone: 'red' };
  if (raw === 'Cancelled') return { label: raw, step: 0, done: true, final: true, tone: 'red' };
  return { label: raw, step: 0, done: false, tone: 'amber' };
}

const toneClasses = {
  amber: 'bg-[#FDF6E7] text-[#8C6832] border-[#E5B869]',
  blue: 'bg-[#EEF3FB] text-[#1E3A8A] border-[#93B4E8]',
  emerald: 'bg-[#EAF4EE] text-[#2D6A4F] border-[#7FB79A]',
  green: 'bg-[#E8F3EC] text-[#1F6B3B] border-[#6DB088]',
  red: 'bg-[#FDF2F2] text-[#991B1B] border-[#E4A3A3]',
};

function StatusTimeline({ status }) {
  const info = statusInfo(status);

  if (info.final) {
    return (
      <div className="rounded-xl border border-[#E4A3A3] bg-[#FDF2F2] px-4 py-3 text-sm text-[#991B1B]">
        This application was <strong>{info.label.toLowerCase()}</strong>. Please contact the admissions team if you need help.
      </div>
    );
  }

  return (
    <div className="flex items-start">
      {TIMELINE_STEPS.map((label, index) => {
        const complete = info.done || index < info.step;
        const current = !info.done && index === info.step;
        return (
          <div key={label} className="flex-1 flex flex-col items-center text-center relative">
            {index > 0 && (
              <span
                className={`absolute top-3 right-1/2 w-full h-0.5 ${
                  index <= info.step ? 'bg-[#B89555]' : 'bg-[#E6DCD0]'
                }`}
                aria-hidden="true"
              />
            )}
            <span
              className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center border-2 text-[10px] font-bold ${
                complete
                  ? 'bg-[#B89555] border-[#B89555] text-white'
                  : current
                    ? 'bg-white border-[#B89555] text-[#8C6832]'
                    : 'bg-white border-[#D9CBB8] text-[#A89A88]'
              }`}
            >
              {complete ? <Check className="w-3.5 h-3.5" /> : index + 1}
            </span>
            <span
              className={`mt-2 text-[10px] sm:text-[11px] leading-tight font-['DM_Sans'] ${
                complete || current ? 'text-[#4A2C20] font-semibold' : 'text-[#8C8073]'
              }`}
            >
              {label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function ApplicationCard({ app, onResend, resending }) {
  const [copied, setCopied] = useState(false);
  const info = statusInfo(app.status);

  const copyRef = async () => {
    try {
      await navigator.clipboard.writeText(app.applicationRef);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (_) {
      // Clipboard unavailable — the reference is visible on screen.
    }
  };

  return (
    <article className="rounded-2xl border border-[#E6DCD0] bg-white/80 shadow-[0_10px_30px_rgba(74,44,32,0.06)] overflow-hidden">
      <div className="p-5 sm:p-6 border-b border-[#EFE7DA]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.16em] text-[#8C6832] font-['DM_Sans'] font-semibold">
              Heritage Programme
            </p>
            <h2 className="mt-1 font-['Cormorant_Garamond'] text-2xl sm:text-[26px] leading-tight font-bold text-[#4A2C20]">
              {app.courseName || 'Heritage Learning Programme'}
            </h2>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold font-['DM_Sans'] whitespace-nowrap ${toneClasses[info.tone] || toneClasses.amber}`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
            {info.label}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#6B4030] font-['DM_Sans']">
          <button
            type="button"
            onClick={copyRef}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FAF7F0] border border-[#E6DCD0] px-2.5 py-1.5 hover:border-[#B89555] transition-colors"
            title="Copy application reference"
          >
            <span className="text-[#8C8073]">Ref</span>
            <span className="font-mono font-semibold text-[#4A2C20]">{app.applicationRef}</span>
            {copied ? <Check className="w-3.5 h-3.5 text-[#2D6A4F]" /> : <Copy className="w-3.5 h-3.5 text-[#B89555]" />}
          </button>
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#B89555]" />
            Submitted {formatDate(app.createdAt)}
          </span>
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        <StatusTimeline status={app.status} />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#FAF7F0] border border-[#EFE7DA] px-3 py-3">
            <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-[#8C6832] font-['DM_Sans'] font-semibold">
              <Calendar className="w-3 h-3" /> Batch / Cohort
            </p>
            <p className="mt-1 text-sm font-semibold text-[#4A2C20] break-words">{app.batch || 'To be assigned'}</p>
          </div>
          <div className="rounded-xl bg-[#FAF7F0] border border-[#EFE7DA] px-3 py-3">
            <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-[#8C6832] font-['DM_Sans'] font-semibold">
              <Clock className="w-3 h-3" /> Duration
            </p>
            <p className="mt-1 text-sm font-semibold text-[#4A2C20] break-words">{app.duration || '—'}</p>
          </div>
          <div className="rounded-xl bg-[#FAF7F0] border border-[#EFE7DA] px-3 py-3">
            <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-[#8C6832] font-['DM_Sans'] font-semibold">
              <BookOpen className="w-3 h-3" /> Course Fee
            </p>
            <p className="mt-1 text-sm font-semibold text-[#4A2C20]">{formatFee(app.courseFee)}</p>
          </div>
          <div className="rounded-xl bg-[#FAF7F0] border border-[#EFE7DA] px-3 py-3">
            <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-[#8C6832] font-['DM_Sans'] font-semibold">
              <IndianRupee className="w-3 h-3" /> Total Payable
            </p>
            <p className="mt-1 text-sm font-semibold text-[#4A2C20]">{formatFee(app.totalAmount)}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onResend(app)}
            disabled={resending}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DCD0] bg-white px-3.5 py-2 text-xs font-semibold text-[#4A2C20] hover:border-[#B89555] transition-colors disabled:opacity-60"
          >
            {resending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5 text-[#B89555]" />}
            Resend confirmation email
          </button>
          <a
            href={WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#B89555]/50 bg-[#FAF7F0] px-3.5 py-2 text-xs font-semibold text-[#6B4030] hover:border-[#B89555] transition-colors"
          >
            <MessageCircle className="w-3.5 h-3.5 text-[#B89555]" />
            WhatsApp support
          </a>
        </div>
      </div>
    </article>
  );
}

export default function Portal() {
  useSeo({ title: 'Student Portal', path: '/portal', noindex: true });

  const [token, setToken] = useState(() => getStudentToken());
  const [step, setStep] = useState(() => (getStudentToken() ? 'dashboard' : 'email'));
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [applications, setApplications] = useState([]);
  const [loadingApps, setLoadingApps] = useState(false);
  const [resendingId, setResendingId] = useState(null);

  const studentName = useMemo(() => {
    const names = applications.map((a) => a.fullName).filter(Boolean);
    return names[0] || 'Student';
  }, [applications]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  useEffect(() => {
    const onUnauthorized = () => {
      setToken('');
      setStep('email');
      setApplications([]);
      setError('Your session expired. Please sign in again with your email.');
    };
    window.addEventListener('gni-student-unauthorized', onUnauthorized);
    return () => window.removeEventListener('gni-student-unauthorized', onUnauthorized);
  }, []);

  const loadApplications = async () => {
    setLoadingApps(true);
    setError('');
    try {
      const list = await fetchMyApplications();
      setApplications(Array.isArray(list) ? list : []);
    } catch (err) {
      if (err.status !== 401) setError(err.message || 'Unable to load your applications.');
    } finally {
      setLoadingApps(false);
    }
  };

  useEffect(() => {
    if (token) loadApplications();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleRequestOtp = async (e) => {
    e.preventDefault();
    if (cooldown > 0) return;

    setLoading(true);
    setError('');
    setNotice('');

    try {
      const data = await requestStudentOtp(email.trim());
      setStep('otp');
      setCooldown(60);
      setNotice(data.message || 'If this email has an application with us, a 6-digit code has been sent.');
    } catch (err) {
      if (err.retryAfter) setCooldown(err.retryAfter);
      setError(err.message || 'Unable to send the verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const data = await verifyStudentOtp(email.trim(), otp.trim());
      if (data && data.token) {
        localStorage.setItem('gni_student_token', data.token);
        setToken(data.token);
        setStep('dashboard');
        setOtp('');
        setNotice('');
      } else {
        setError('Verification failed. Please request a new code.');
      }
    } catch (err) {
      setError(err.message || 'Invalid or expired verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0) return;
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const data = await requestStudentOtp(email.trim());
      setCooldown(60);
      setNotice(data.message || 'A fresh verification code has been sent.');
    } catch (err) {
      if (err.retryAfter) setCooldown(err.retryAfter);
      setError(err.message || 'Unable to resend the code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendEmail = async (app) => {
    setResendingId(app.id);
    setError('');
    setNotice('');
    try {
      await resendConfirmationEmail({ email: app.email, applicationRef: app.applicationRef });
      setNotice(`Confirmation email resent for ${app.applicationRef}.`);
    } catch (err) {
      setError(err.message || 'Unable to resend the confirmation email.');
    } finally {
      setResendingId(null);
    }
  };

  const handleLogout = () => {
    studentLogout();
    setToken('');
    setStep('email');
    setApplications([]);
    setOtp('');
    setError('');
    setNotice('');
  };

  const header = (
    <header className="w-full bg-[#351E14] border-b border-[#B89555]/30">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2.5 min-w-0">
          <img src={logo} alt="Global Nagas Institute" className="h-9 w-9 rounded-full object-cover border border-[#B89555]/40" />
          <div className="min-w-0">
            <p className="font-['Cormorant_Garamond'] text-base sm:text-lg font-bold text-[#F7F2E8] leading-none truncate">
              Global Nagas Institute
            </p>
            <p className="text-[10px] uppercase tracking-[0.18em] text-[#B89555] font-['DM_Sans'] font-semibold mt-1">
              Student Portal
            </p>
          </div>
        </Link>
        <div className="flex items-center gap-2">
          <Link
            to="/"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#B89555]/40 px-3 py-1.5 text-[11px] font-semibold text-[#F7F2E8] hover:border-[#B89555] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Home
          </Link>
          {token && (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#B89555]/15 border border-[#B89555]/40 px-3 py-1.5 text-[11px] font-semibold text-[#F7F2E8] hover:bg-[#B89555]/25 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign out
            </button>
          )}
        </div>
      </div>
    </header>
  );

  return (
    <div className="min-h-screen bg-[#F7F2E8] text-[#241A16] flex flex-col">
      {header}

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {/* Alerts */}
        {error && (
          <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#E4A3A3] bg-[#FDF2F2] px-4 py-3 text-sm text-[#991B1B]">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && !error && (
          <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#7FB79A] bg-[#EAF4EE] px-4 py-3 text-sm text-[#2D6A4F]">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {step !== 'dashboard' && (
          <div className="max-w-md mx-auto">
            <div className="text-center mb-6">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B89555]/40 bg-[#FAF7F0] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8C6832] font-['DM_Sans']">
                <GraduationCap className="w-3.5 h-3.5" /> Application Tracking
              </span>
              <h1 className="mt-3 font-['Cormorant_Garamond'] text-3xl sm:text-4xl font-bold text-[#4A2C20]">
                {step === 'email' ? 'Welcome back' : 'Check your email'}
              </h1>
              <p className="mt-2 text-sm text-[#6B4030] leading-relaxed">
                {step === 'email'
                  ? 'Enter the email you applied with. We will send a 6-digit sign-in code.'
                  : `Enter the 6-digit code sent to ${email}.`}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E6DCD0] bg-white/85 shadow-[0_16px_40px_rgba(74,44,32,0.08)] p-5 sm:p-7">
              {step === 'email' ? (
                <form onSubmit={handleRequestOtp} className="space-y-4">
                  <div>
                    <label htmlFor="portal-email" className="block text-xs font-semibold text-[#4A2C20] mb-1.5 font-['DM_Sans']">
                      Email address
                    </label>
                    <div className="flex items-center gap-2 rounded-xl border border-[#E6DCD0] bg-[#FAF7F0] px-3 focus-within:border-[#B89555] transition-colors">
                      <Mail className="w-4 h-4 text-[#B89555] shrink-0" />
                      <input
                        id="portal-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        required
                        autoComplete="email"
                        placeholder="you@example.com"
                        className="w-full bg-transparent py-3 text-sm text-[#241A16] outline-none placeholder:text-[#A89A88]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#4A2C20] px-4 py-3 text-sm font-semibold text-[#F7F2E8] hover:bg-[#6B4030] transition-colors disabled:opacity-60"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 text-[#B89555]" />}
                    Send sign-in code
                  </button>

                  <p className="flex items-start gap-2 text-[11px] leading-relaxed text-[#8C8073]">
                    <ShieldCheck className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#B89555]" />
                    No password needed. Your application details are only visible after email verification.
                  </p>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div>
                    <label htmlFor="portal-otp" className="block text-xs font-semibold text-[#4A2C20] mb-1.5 font-['DM_Sans']">
                      Verification code
                    </label>
                    <input
                      id="portal-otp"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      required
                      autoComplete="one-time-code"
                      placeholder="000000"
                      className="w-full rounded-xl border border-[#E6DCD0] bg-[#FAF7F0] px-3 py-3 text-center text-2xl tracking-[0.5em] font-mono text-[#4A2C20] outline-none focus:border-[#B89555] transition-colors"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading || otp.length !== 6}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#4A2C20] px-4 py-3 text-sm font-semibold text-[#F7F2E8] hover:bg-[#6B4030] transition-colors disabled:opacity-60"
                  >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4 text-[#B89555]" />}
                    Verify & open portal
                  </button>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-['DM_Sans']">
                    <button
                      type="button"
                      onClick={() => {
                        setStep('email');
                        setOtp('');
                        setError('');
                        setNotice('');
                      }}
                      className="inline-flex items-center gap-1 text-[#6B4030] hover:text-[#4A2C20]"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Change email
                    </button>
                    <button
                      type="button"
                      onClick={handleResendOtp}
                      disabled={cooldown > 0 || loading}
                      className="inline-flex items-center gap-1 text-[#8C6832] hover:text-[#4A2C20] disabled:text-[#A89A88] disabled:cursor-not-allowed"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                      {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            <p className="mt-5 text-center text-xs text-[#6B4030] font-['DM_Sans']">
              Not applied yet?{' '}
              <Link to="/register" className="font-semibold text-[#8C6832] hover:text-[#B89555] inline-flex items-center gap-0.5">
                Start your application <ArrowRight className="w-3 h-3" />
              </Link>
            </p>
          </div>
        )}

        {step === 'dashboard' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B89555]/40 bg-[#FAF7F0] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8C6832] font-['DM_Sans']">
                  <Sparkles className="w-3.5 h-3.5" /> My Applications
                </span>
                <h1 className="mt-2 font-['Cormorant_Garamond'] text-3xl sm:text-4xl font-bold text-[#4A2C20]">
                  Welcome, {studentName}
                </h1>
                <p className="mt-1 text-sm text-[#6B4030]">
                  Track your application status, batch and payment details below.
                </p>
              </div>
              <button
                type="button"
                onClick={loadApplications}
                disabled={loadingApps}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DCD0] bg-white px-3.5 py-2 text-xs font-semibold text-[#4A2C20] hover:border-[#B89555] transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#B89555] ${loadingApps ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {loadingApps && applications.length === 0 ? (
              <div className="py-16 flex flex-col items-center gap-3 text-[#6B4030]">
                <GniLoader size="md" />
                <p className="text-sm">Loading your applications…</p>
              </div>
            ) : applications.length === 0 ? (
              <div className="rounded-2xl border border-[#E6DCD0] bg-white/80 px-6 py-12 text-center">
                <GraduationCap className="w-10 h-10 text-[#B89555] mx-auto" />
                <h2 className="mt-3 font-['Cormorant_Garamond'] text-2xl font-bold text-[#4A2C20]">
                  No applications found
                </h2>
                <p className="mt-1.5 text-sm text-[#6B4030]">
                  We could not find an application for this email. You can start a new application below.
                </p>
                <Link
                  to="/register"
                  className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#4A2C20] px-4 py-2.5 text-xs font-semibold text-[#F7F2E8] hover:bg-[#6B4030] transition-colors"
                >
                  Apply for a programme <ArrowRight className="w-3.5 h-3.5 text-[#B89555]" />
                </Link>
              </div>
            ) : (
              <div className="space-y-5">
                {applications.map((app) => (
                  <ApplicationCard
                    key={app.id}
                    app={app}
                    onResend={handleResendEmail}
                    resending={resendingId === app.id}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-[#E6DCD0] bg-[#FAF7F0]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8C8073] font-['DM_Sans']">
          <span>© 2026 Global Nagas Institute</span>
          <div className="flex items-center gap-3">
            <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="hover:text-[#8C6832]">
              WhatsApp +91 95143 34698
            </a>
            <Link to="/" className="hover:text-[#8C6832]">Home</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
