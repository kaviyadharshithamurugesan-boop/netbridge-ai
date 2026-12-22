import React from 'react';
import { CheckCircle2, TrendingUp } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { NetBuddyCard } from '../../components/NetBuddy';
import { SectionHeader, SignalBadge, SourceTag } from '../../components/ui/Primitives';

export const SignalRecoveryPage: React.FC = () => {
  const { activeRoute, currentSegment, nextRecovery, setSimSegment } = useApp();
  const recoveryPoints = activeRoute.segments.filter(
    (s, i) => i > 0 && (s.quality === 'moderate' || s.quality === 'excellent') && activeRoute.segments[i - 1].quality !== 'excellent',
  );

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Connectivity Return Forecast"
        title="Signal Recovery Prediction"
        subtitle="See where mobile coverage is expected to return and how automatic restore notifications fire."
      />

      <NetBuddyCard
        mood={nextRecovery ? 'map' : 'celebrate'}
        size="md"
        message={
          nextRecovery
            ? `Next expected signal recovery is ${nextRecovery.segment.name} (~${nextRecovery.distanceKm} km ahead).`
            : `You are currently in a connected checkpoint (${currentSegment.name}). Restored alerts send automatically whenever you exit a dead zone.`
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        {recoveryPoints.map((pt) => (
          <div key={pt.id} className="nb-card rounded-3xl p-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800">
                <TrendingUp className="h-3.5 w-3.5" /> Expected Recovery
              </span>
              <SourceTag label={`Confidence ${Math.round(pt.confidence * 100)}%`} tone="predicted" />
            </div>
            <h3 className="mt-3 font-display text-xl font-bold text-ink">{pt.name}</h3>
            <p className="mt-1 text-xs text-ink-soft">
              Starts around km {pt.startKm} · Expected tech: <strong>{pt.tech}</strong> ({pt.signalDbm} dBm)
            </p>
            <div className="mt-3 flex items-center justify-between">
              <SignalBadge quality={pt.quality} />
              <button
                type="button"
                onClick={() => {
                  const idx = activeRoute.segments.findIndex((s) => s.id === pt.id);
                  if (idx >= 0) setSimSegment(idx);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-teal-muted px-3.5 py-1.5 text-xs font-bold text-white"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Simulate Restore
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-3xl border border-emerald-200 bg-emerald-50/75 p-5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
          Automatic Restored Notification Preview
        </p>
        <p className="mt-2 rounded-2xl bg-white p-4 text-xs text-ink shadow-sm">
          “Network Restored! The user is now reachable. Current approximate location:{' '}
          <strong>{recoveryPoints[0]?.name || currentSegment.name} (Cell Area)</strong>. Status: Online &amp; Reachable (4G Moderate).”
        </p>
      </div>
    </div>
  );
};
