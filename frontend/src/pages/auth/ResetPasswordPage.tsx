import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, Eye, EyeOff, Lock, Radio, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AnimatedWorld } from '../../components/AnimatedWorld';
import { NetBuddyAvatar } from '../../components/NetBuddy';

function parseUrlAuthError(): string | null {
  try {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const searchParams = new URLSearchParams(window.location.search);
    const err = searchParams.get('error') || hashParams.get('error');
    const code = searchParams.get('error_code') || hashParams.get('error_code');
    const desc = searchParams.get('error_description') || hashParams.get('error_description');
    if (err || code) {
      if (code === 'otp_expired') {
        return 'This password reset link has expired. Please request a new reset link.';
      }
      return desc
        ? decodeURIComponent(desc.replace(/\+/g, ' '))
        : 'This password reset link is invalid or has already been used.';
    }
    return null;
  } catch {
    return null;
  }
}

export const ResetPasswordPage: React.FC = () => {
  const { session, loading, configured, isPasswordRecovery, updatePassword, signOut } = useAuth();
  const navigate = useNavigate();

  const urlError = useMemo(() => parseUrlAuthError(), []);
  const hasRecoveryAccess = !urlError && (isPasswordRecovery || Boolean(session));

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [updated, setUpdated] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (newPassword.length < 8) {
      setErrorMsg('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please re-enter both fields.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await updatePassword(newPassword);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setUpdated(true);
      setNewPassword('');
      setConfirmPassword('');
      // Sign out the temporary recovery session so user signs in cleanly with their new password.
      await signOut();
    } finally {
      setSubmitting(false);
    }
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
              Choose a fresh password.
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">
              Pick a strong password with at least 8 characters to keep your travel safety workspace secure.
            </p>
          </div>

          <div className="mt-8 flex items-center gap-4 rounded-3xl border border-sage-400/20 bg-white/80 p-4 shadow-soft">
            <NetBuddyAvatar mood={updated ? 'celebrate' : urlError || (!loading && !hasRecoveryAccess) ? 'warning' : 'greeting'} size="md" />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-teal-muted">NetBuddy</p>
              <p className="mt-0.5 text-xs font-medium text-ink">
                {updated
                  ? 'All set! Sign in with your new password to head back to your dashboard.'
                  : urlError || (!loading && !hasRecoveryAccess)
                  ? 'That reset link looks expired or invalid. Grab a fresh one in seconds!'
                  : 'Almost there — enter your new password twice to confirm.'}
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
          <h2 className="font-display text-2xl font-bold text-ink">Reset Password</h2>

          {loading && !urlError ? (
            <div className="mt-6 rounded-2xl border border-sage-400/20 bg-sage-50/70 p-4 text-xs text-ink-soft">
              Verifying your password reset link…
            </div>
          ) : updated ? (
            <div className="mt-5 space-y-4">
              <div className="flex items-start gap-2 rounded-2xl border border-emerald-300/70 bg-emerald-50 p-4 text-xs text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-700" />
                <span>Your password has been updated successfully! You can now sign in with your new password.</span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/login', { replace: true })}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-muted py-3 text-sm font-bold text-white shadow-sm transition hover:bg-teal-deep"
              >
                <span>Return to Sign In</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : !hasRecoveryAccess ? (
            <div className="mt-5 space-y-4">
              <div className="flex items-start gap-2 rounded-2xl border border-coral/40 bg-coral-soft p-4 text-xs text-coral-deep">
                <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <span>
                  {urlError ||
                    'This password reset link is invalid, expired, or was opened without a recovery session. Please request a new reset link.'}
                </span>
              </div>
              <Link
                to="/forgot-password"
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-muted py-3 text-sm font-bold text-white shadow-sm transition hover:bg-teal-deep"
              >
                <span>Request a New Reset Link</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <p className="text-center text-xs text-ink-soft">
                <Link to="/login" className="font-bold text-teal-muted hover:underline">
                  Back to Sign In
                </Link>
              </p>
            </div>
          ) : (
            <>
              <p className="mt-1 text-xs text-ink-soft">
                Enter and confirm your new password below (minimum 8 characters).
              </p>

              {errorMsg && (
                <div className="mt-4 flex items-start gap-2 rounded-2xl border border-coral/40 bg-coral-soft p-3 text-xs text-coral-deep">
                  <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    New Password
                  </label>
                  <div className="relative mt-1">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <input
                      type={showNew ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full rounded-2xl border border-sage-400/25 bg-white py-3 pl-10 pr-11 text-sm outline-none transition focus:border-teal-muted"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNew((v) => !v)}
                      aria-label={showNew ? 'Hide new password' : 'Show new password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-ink-muted hover:bg-sage-50 hover:text-ink"
                    >
                      {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Confirm New Password
                  </label>
                  <div className="relative mt-1">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <input
                      type={showConfirm ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your new password"
                      className="w-full rounded-2xl border border-sage-400/25 bg-white py-3 pl-10 pr-11 text-sm outline-none transition focus:border-teal-muted"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((v) => !v)}
                      aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-ink-muted hover:bg-sage-50 hover:text-ink"
                    >
                      {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || !configured}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-muted py-3 text-sm font-bold text-white shadow-sm transition hover:bg-teal-deep disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span>{submitting ? 'Updating Password…' : 'Update Password'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
