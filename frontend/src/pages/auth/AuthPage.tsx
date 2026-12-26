import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, Lock, Mail, Radio, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AnimatedWorld } from '../../components/AnimatedWorld';
import { NetBuddyAvatar } from '../../components/NetBuddy';

const RESEND_COOLDOWN_SECONDS = 60;

function formatAuthError(raw: string): {
  message: string;
  isUnconfirmed?: boolean;
  isRateLimit?: boolean;
} {
  const lower = raw.toLowerCase();
  if (lower.includes('email not confirmed')) {
    return {
      isUnconfirmed: true,
      message:
        "Your email address hasn't been confirmed yet. Please check your Inbox and Spam/Junk folder for the verification link, or click Resend Confirmation Email below.",
    };
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('too many requests')
  ) {
    return {
      isRateLimit: true,
      message:
        "We've temporarily reached the email sending limit. Please check your Inbox and Spam/Junk folder for an earlier link, or wait a while before trying again.",
    };
  }
  if (lower.includes('invalid login credentials')) {
    return {
      message:
        'Invalid email or password. Please double-check your email spelling and password. If you forgot your password, click Forgot Password? below. If you are new, switch to Create Account.',
    };
  }
  return { message: raw };
}

interface AuthPageProps {
  initialMode?: 'login' | 'signup';
}

export const AuthPage: React.FC<AuthPageProps> = ({ initialMode = 'login' }) => {
  const { user, loading, configured, signIn, signUp, resendConfirmationEmail } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/';

  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [showResend, setShowResend] = useState(false);
  const [resendEmail, setResendEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendStatus, setResendStatus] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  if (!loading && user) {
    return <Navigate to={fromPath} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setVerifyNotice(null);
    setResendStatus(null);

    if (mode === 'signup' && fullName.trim().length < 2) {
      setErrorMsg('Please enter your name (at least 2 characters).');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await signIn(email, password);
        if (res.error) {
          const formatted = formatAuthError(res.error);
          setErrorMsg(formatted.message);
          if (formatted.isUnconfirmed) {
            setResendEmail(email.trim());
            setShowResend(true);
          } else {
            setShowResend(false);
          }
          return;
        }
        setShowResend(false);
        navigate(fromPath, { replace: true });
      } else {
        const res = await signUp(email, password, fullName);
        if (res.error) {
          const formatted = formatAuthError(res.error);
          setErrorMsg(formatted.message);
          return;
        }
        if (res.needsEmailVerification) {
          setVerifyNotice(
            'Account created! Please check your email Inbox and Spam/Junk folder and click the verification link before signing in.',
          );
          setResendEmail(email.trim());
          setShowResend(true);
          setResendCooldown(RESEND_COOLDOWN_SECONDS);
          setPassword('');
          setMode('login');
          return;
        }
        navigate('/', { replace: true });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    const targetEmail = (email.trim() || resendEmail.trim());
    if (!targetEmail) {
      setResendStatus({ kind: 'error', message: 'Please enter your email address first.' });
      return;
    }
    if (resending || resendCooldown > 0) return;

    setResending(true);
    setResendStatus(null);
    try {
      const res = await resendConfirmationEmail(targetEmail);
      if (res.error) {
        const formatted = formatAuthError(res.error);
        setResendStatus({ kind: 'error', message: formatted.message });
        if (formatted.isRateLimit) {
          setResendCooldown(RESEND_COOLDOWN_SECONDS);
        }
        return;
      }
      setResendEmail(targetEmail);
      setResendStatus({
        kind: 'success',
        message: 'Confirmation email sent! Please check your Inbox and Spam/Junk folder.',
      });
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
    } finally {
      setResending(false);
    }
  };

  const switchMode = (next: 'login' | 'signup') => {
    setMode(next);
    setErrorMsg(null);
    setVerifyNotice(null);
    setShowResend(false);
    setResendStatus(null);
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-x-hidden px-4 py-10">
      <AnimatedWorld variant="global" />

      <div className="relative z-10 grid w-full max-w-4xl overflow-hidden rounded-[32px] border border-sage-400/25 bg-white/85 shadow-float backdrop-blur-xl md:grid-cols-12">
        {/* Brand / Companion Panel */}
        <div className="flex flex-col justify-between bg-gradient-to-br from-[#EAF3EA] via-cream to-[#DCECE0] p-7 md:col-span-5 md:p-8">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-muted to-sage-500 text-white shadow-sm">
                <Radio className="h-5 w-5" />
              </div>
              <div className="leading-tight">
                <span className="font-display text-xl font-bold tracking-tight text-ink">NetBridge</span>
                <span className="ml-1 rounded-md bg-sage-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-deep">
                  AI
                </span>
              </div>
            </div>

            <h1 className="mt-6 font-display text-3xl font-bold leading-tight text-ink">
              Travel smarter. Stay reachable.
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">
              Sign in to access your private routes, trusted contacts, emergency history, and AI-powered dead-zone
              intelligence — with zero GPS tracking.
            </p>
          </div>

          <div className="mt-8 flex items-center gap-4 rounded-3xl border border-sage-400/20 bg-white/80 p-4 shadow-soft">
            <NetBuddyAvatar mood={verifyNotice ? 'celebrate' : 'greeting'} size="md" />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-teal-muted">NetBuddy</p>
              <p className="mt-0.5 text-xs font-medium text-ink">
                {verifyNotice
                  ? 'Verify your email and I will be ready for your first journey!'
                  : 'Welcome! Create an account or sign in to keep your journeys private and synced.'}
              </p>
            </div>
          </div>

          <div className="mt-6 flex items-center gap-2 text-[11px] font-medium text-ink-muted">
            <ShieldCheck className="h-4 w-4 text-teal-muted" />
            <span>Protected by Supabase Auth &amp; Row Level Security</span>
          </div>
        </div>

        {/* Form Panel */}
        <div className="flex flex-col justify-center p-7 md:col-span-7 md:p-10">
          <div className="mb-6 flex items-center gap-1 rounded-full border border-sage-400/20 bg-sage-50/70 p-1">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`flex-1 rounded-full py-2 text-xs font-bold transition ${
                mode === 'login' ? 'bg-teal-muted text-white shadow-sm' : 'text-ink-soft hover:text-ink'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`flex-1 rounded-full py-2 text-xs font-bold transition ${
                mode === 'signup' ? 'bg-teal-muted text-white shadow-sm' : 'text-ink-soft hover:text-ink'
              }`}
            >
              Create Account
            </button>
          </div>

          <h2 className="font-display text-2xl font-bold text-ink">
            {mode === 'login' ? 'Welcome back' : 'Create your NetBridge AI account'}
          </h2>
          <p className="mt-1 text-xs text-ink-soft">
            {mode === 'login'
              ? 'Enter your verified email and password to open your dashboard.'
              : 'Email confirmation is required before your first sign-in.'}
          </p>

          {!configured && (
            <div className="mt-4 flex items-start gap-2 rounded-2xl border border-amber-300/70 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span>Supabase URL or Publishable Key is missing in environment configuration.</span>
            </div>
          )}

          {verifyNotice && (
            <div className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-300/70 bg-emerald-50 p-3 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-700" />
              <span>{verifyNotice}</span>
            </div>
          )}

          {errorMsg && (
            <div className="mt-4 flex items-start gap-2 rounded-2xl border border-coral/40 bg-coral-soft p-3 text-xs text-coral-deep">
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {showResend && (
            <div className="mt-3 rounded-2xl border border-sage-400/25 bg-sage-50/70 p-3 text-xs text-ink-soft">
              <p className="font-medium text-ink">
                Didn&apos;t receive the verification link? Check your <span className="font-semibold">Inbox</span> and{' '}
                <span className="font-semibold">Spam/Junk</span> folder first.
              </p>
              <button
                type="button"
                onClick={handleResend}
                disabled={resending || resendCooldown > 0 || !configured}
                className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-teal-muted/40 bg-white px-3.5 py-1.5 text-xs font-bold text-teal-deep transition hover:bg-sage-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Mail className="h-3.5 w-3.5" />
                <span>
                  {resending
                    ? 'Sending confirmation email…'
                    : resendCooldown > 0
                      ? `Resend Confirmation Email (${resendCooldown}s)`
                      : 'Resend Confirmation Email'}
                </span>
              </button>
              {resendStatus && (
                <p
                  role={resendStatus.kind === 'error' ? 'alert' : 'status'}
                  className={`mt-2 flex items-start gap-1.5 text-[11px] font-semibold ${
                    resendStatus.kind === 'success' ? 'text-emerald-700' : 'text-coral-deep'
                  }`}
                >
                  {resendStatus.kind === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                  )}
                  <span>{resendStatus.message}</span>
                </p>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Full Name</label>
                <div className="relative mt-1">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Priya Nair"
                    className="w-full rounded-2xl border border-sage-400/25 bg-white py-3 pl-10 pr-4 text-sm outline-none transition focus:border-teal-muted"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Email Address</label>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-2xl border border-sage-400/25 bg-white py-3 pl-10 pr-4 text-sm outline-none transition focus:border-teal-muted"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">Password</label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-2xl border border-sage-400/25 bg-white py-3 pl-10 pr-4 text-sm outline-none transition focus:border-teal-muted"
                />
              </div>
              {mode === 'login' && (
                <div className="mt-2 flex justify-end">
                  <Link
                    to="/forgot-password"
                    className="text-xs font-semibold text-teal-muted transition hover:text-teal-deep hover:underline"
                  >
                    Forgot Password?
                  </Link>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || !configured}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-muted py-3 text-sm font-bold text-white shadow-sm transition hover:bg-teal-deep disabled:opacity-60"
            >
              <span>{submitting ? 'Please wait…' : mode === 'login' ? 'Sign In to Dashboard' : 'Create Account'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-ink-soft">
            {mode === 'login' ? (
              <>
                New to NetBridge AI?{' '}
                <Link to="/signup" onClick={() => switchMode('signup')} className="font-bold text-teal-muted hover:underline">
                  Create an account
                </Link>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <Link to="/login" onClick={() => switchMode('login')} className="font-bold text-teal-muted hover:underline">
                  Sign in
                </Link>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
};
