import React, { useState } from 'react';
import { AlertTriangle, Bell, Clock, SignalZero } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { HonestyNotice, SectionHeader, SourceTag } from '../../components/ui/Primitives';

export const DeadZonesPage: React.FC = () => {
  const { activeRoute, nextDeadZone, currentSegment, setSimSegment } = useApp();
  const [simulate300m, setSimulate300m] = useState(true);
  const deadZones = activeRoute.segments.filter((s) => s.quality === 'no_signal');

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Advance Warning System"
        title="Dead Zone Explorer"
        subtitle="Preview predicted no-signal zones, estimated crossing duration, and advance ~300 m alert demo."
      />

      {simulate300m && (
        <div className="rounded-[28px] border-2 border-coral/50 bg-coral-soft p-6 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-coral text-white">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-coral-deep">
                  Advance ~300 m Warning Demo
                </p>
                <h2 className="font-display text-2xl font-bold text-ink">
                  Warning! Network may become unavailable in approximately 300 metres.
                </h2>
                <p className="mt-1 text-xs text-ink-soft">
                  Approaching{' '}
                  <strong>{nextDeadZone?.segment.name || deadZones[0]?.name || 'Shadow Canyon'}</strong>. Send your
                  final message or confirm auto-alerts to trusted contacts now.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSimulate300m(false)}
              className="rounded-full bg-white px-4 py-2 text-xs font-bold text-ink shadow-sm"
            >
              Dismiss Demo
            </button>
          </div>
        </div>
      )}

      {!simulate300m && (
        <button
          type="button"
          onClick={() => setSimulate300m(true)}
          className="inline-flex items-center gap-2 rounded-full bg-coral px-4 py-2 text-xs font-bold text-white"
        >
          <Bell className="h-4 w-4" /> Trigger ~300 m Warning Demo
        </button>
      )}

      <HonestyNotice>
        Without real drive-test logs or active opt-in GPS tracking on <strong>Live Location</strong>, advance
        warnings display approximate route-checkpoint distances only. Estimated dead zones are never presented as
        live measured outages.
      </HonestyNotice>

      <div className="grid gap-4 md:grid-cols-2">
        {deadZones.map((dz) => {
          const dist = Math.max(1, dz.endKm - dz.startKm);
          const estMin = Math.round(dist * 1.9);
          const recoveryIdx = activeRoute.segments.findIndex((s) => s.startKm >= dz.endKm && s.quality !== 'no_signal');
          const recoverySeg = recoveryIdx >= 0 ? activeRoute.segments[recoveryIdx] : null;
          return (
            <div key={dz.id} className="nb-card rounded-3xl p-5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-coral-soft px-3 py-1 text-[11px] font-bold text-coral-deep">
                  <SignalZero className="h-3.5 w-3.5" /> No Signal Zone
                </span>
                <SourceTag label={`Conf ${Math.round(dz.confidence * 100)}%`} tone="predicted" />
              </div>
              <h3 className="mt-3 font-display text-xl font-bold text-ink">{dz.name}</h3>
              <p className="mt-1 text-xs text-ink-soft">
                Start: {dz.startKm} km · End: {dz.endKm} km · Length: ~{dist.toFixed(1)} km · Elevation: {dz.elevationM} m
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-xl bg-sage-50 px-3 py-1.5 font-semibold text-ink">
                  <Clock className="h-3.5 w-3.5 text-teal-muted" /> Est. duration: ~{estMin} min
                </span>
                <span className="rounded-xl bg-[#E2F0EF] px-3 py-1.5 font-semibold text-teal-deep">
                  Recovery: {recoverySeg ? recoverySeg.name : 'Destination Town'}
                </span>
              </div>
              <p className="mt-3 text-xs text-ink-soft">{dz.note}</p>
              <button
                type="button"
                onClick={() => {
                  const idx = activeRoute.segments.findIndex((s) => s.id === dz.id);
                  if (idx >= 0) setSimSegment(idx);
                }}
                className="mt-4 rounded-xl bg-teal-muted px-4 py-2 text-xs font-bold text-white"
              >
                Simulate Entering This Zone
              </button>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-ink-muted">Current simulated checkpoint: {currentSegment.name}</p>
    </div>
  );
};
