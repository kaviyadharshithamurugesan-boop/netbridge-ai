import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Info, ShieldAlert } from 'lucide-react';
import { SIGNAL_META } from '../../data/mockData';
import { ReachabilityStatus, SignalQuality } from '../../types';

export const SignalBars: React.FC<{ quality: SignalQuality; size?: 'sm' | 'md' | 'lg' }> = ({
  quality,
  size = 'md',
}) => {
  const meta = SIGNAL_META[quality];
  const heights = size === 'sm' ? [6, 9, 12, 15] : size === 'lg' ? [10, 15, 20, 26] : [8, 12, 16, 20];
  const w = size === 'sm' ? 3 : size === 'lg' ? 5 : 4;

  return (
    <div className="inline-flex items-end gap-[3px]" aria-label={`Signal quality: ${meta.label}`}>
      {heights.map((h, i) => {
        const active = i < meta.barCount;
        return (
          <span
            key={i}
            style={{
              height: h,
              width: w,
              backgroundColor: active ? meta.color : 'rgba(71,104,76,0.18)',
            }}
            className="rounded-full transition-colors"
          />
        );
      })}
    </div>
  );
};

export const SignalBadge: React.FC<{ quality: SignalQuality; showMood?: boolean }> = ({
  quality,
  showMood = false,
}) => {
  const meta = SIGNAL_META[quality];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold"
      style={{ color: meta.color, backgroundColor: meta.bg, borderColor: meta.border }}
    >
      <SignalBars quality={quality} size="sm" />
      <span>{showMood ? `${meta.label} · ${meta.moodLabel}` : meta.label}</span>
    </span>
  );
};

export const ReachabilityPill: React.FC<{ status: ReachabilityStatus }> = ({ status }) => {
  const map: Record<ReachabilityStatus, string> = {
    'Online and Reachable': 'bg-sage-100 text-sage-700 border-sage-300/60',
    'Network Becoming Weak': 'bg-amber-50 text-amber-800 border-amber-300/70',
    'Entering a Dead Zone': 'bg-coral-soft text-coral-deep border-coral/40',
    'Currently Unreachable': 'bg-coral text-white border-coral-deep',
    'Network Restored': 'bg-emerald-50 text-emerald-800 border-emerald-300/70',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${map[status]}`}>
      <span
        className={`h-2 w-2 rounded-full ${
          status === 'Currently Unreachable'
            ? 'bg-white'
            : status === 'Entering a Dead Zone'
            ? 'bg-coral sos-pulse'
            : status === 'Network Becoming Weak'
            ? 'bg-amber-500'
            : 'bg-emerald-600'
        }`}
      />
      {status}
    </span>
  );
};

export const SourceTag: React.FC<{
  label: string;
  tone?: 'demo' | 'predicted' | 'measured' | 'native' | 'external' | 'gpsfree';
}> = ({ label, tone = 'demo' }) => {
  const styles = {
    demo: 'bg-beige text-ink-soft border-sage-400/20',
    predicted: 'bg-[#E6F1F0] text-teal-deep border-teal-muted/25',
    measured: 'bg-sage-50 text-sage-700 border-sage-300/50',
    native: 'bg-amber-50 text-amber-900 border-amber-300/60',
    external: 'bg-coral-soft text-coral-deep border-coral/30',
    gpsfree: 'bg-sage-100 text-sage-700 border-sage-400/30',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${styles[tone]}`}>
      {label}
    </span>
  );
};

export const SectionHeader: React.FC<{
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actionTo?: string;
  actionLabel?: string;
}> = ({ eyebrow, title, subtitle, actionTo, actionLabel = 'Explore' }) => (
  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
    <div>
      {eyebrow && (
        <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.14em] text-teal-muted">{eyebrow}</p>
      )}
      <h2 className="font-display text-xl font-semibold tracking-tight text-ink sm:text-2xl">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-ink-soft">{subtitle}</p>}
    </div>
    {actionTo && (
      <Link
        to={actionTo}
        className="inline-flex items-center gap-1.5 rounded-full border border-sage-400/30 bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-teal-deep transition hover:border-teal-muted hover:bg-sage-50"
      >
        {actionLabel}
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    )}
  </div>
);

export const CardExploreLink: React.FC<{ to: string; label?: string }> = ({ to, label = 'View Details' }) => (
  <Link
    to={to}
    className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-teal-muted transition hover:gap-2.5 hover:text-teal-deep"
  >
    {label}
    <ArrowRight className="h-3.5 w-3.5" />
  </Link>
);

export const HonestyNotice: React.FC<{
  title?: string;
  children: React.ReactNode;
  variant?: 'info' | 'warning';
}> = ({ title, children, variant = 'info' }) => {
  const Icon = variant === 'warning' ? ShieldAlert : Info;
  return (
    <div
      className={`flex items-start gap-3 rounded-2xl border p-3.5 text-xs leading-relaxed ${
        variant === 'warning'
          ? 'border-coral/35 bg-coral-soft/80 text-ink'
          : 'border-teal-muted/25 bg-[#EDF5F3]/90 text-ink-soft'
      }`}
    >
      <Icon
        className={`mt-0.5 h-4 w-4 flex-shrink-0 ${variant === 'warning' ? 'text-coral-deep' : 'text-teal-muted'}`}
      />
      <div>
        {title && <strong className="mr-1 font-semibold text-ink">{title}</strong>}
        {children}
      </div>
    </div>
  );
};
