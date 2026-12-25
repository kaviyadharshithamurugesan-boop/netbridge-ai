import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Mail, Radio, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AnimatedWorld } from '../../components/AnimatedWorld';
import { NetBuddyAvatar } from '../../components/NetBuddy';

export const ForgotPasswordPage: React.FC = () => {
  const { configured, resetPasswordForEmail } = useAuth();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSent(false);

    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setErrorMsg('Please enter a valid registered email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetPasswordForEmail(trimmed);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setSent(true);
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
              Let&apos;s get you back on track.
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">
              Enter the email linked to your NetBridge AI account and we&apos;ll send a secure link to choose a new
              password.
            </p>
          </div>

          <div className="mt-8 flex items-center gap-4 rounded-3xl border border-sage-400/20 bg-white/80 p-4 shadow-soft">
            <NetBuddyAvatar mood={sent ? 'celebrate' : 'greeting'} size="md" />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-teal-muted">NetBuddy</p>
              <p className="mt-0.5 text-xs font-medium text-ink">
                {sent
                  ? 'Reset link sent! Check your inbox (and spam folder) to set a new password.'
                  : 'No worries — password resets happen safely through your verified email.'}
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
          <Link
            to="/login"
            className="mb-6 inline-flex w-fit items-center gap-1.5 text-xs font-semibold text-teal-muted transition hover:text-teal-deep hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sign In
          </Link>

          <h2 className="font-display text-2xl font-bold text-ink">Forgot your password?</h2>
          <p className="mt-1 text-xs text-ink-soft">
            Enter your registered email address to receive a secure password reset link.
          </p>

          {!configured && (
            <div className="mt-4 flex items-start gap-2 rounded-2xl border border-amber-300/70 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span>Supabase URL or Publishable Key is missing in environment configuration.</span>
            </div>
          )}

          {sent && (
            <div className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-300/70 bg-emerald-50 p-3.5 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-emerald-700" />
              <span>
                If an account exists for <strong>{email.trim()}</strong>, a password reset link has been sent. Please
                check your email inbox and open the link to set your new password.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="mt-4 flex items-start gap-2 rounded-2xl border border-coral/40 bg-coral-soft p-3 text-xs text-coral-deep">
              <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                Registered Email Address
              </label>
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

            <button
              type="submit"
              disabled={submitting || !configured}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-muted py-3 text-sm font-bold text-white shadow-sm transition hover:bg-teal-deep disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>{submitting ? 'Sending Reset Link…' : 'Send Reset Link'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-ink-soft">
            Remembered your password?{' '}
            <Link to="/login" className="font-bold text-teal-muted hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
