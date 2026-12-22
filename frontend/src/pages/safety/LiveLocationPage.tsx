import React from 'react';
import { CheckCircle2, Clock, Lock, MapPin, Navigation, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { RouteCoverageMap } from '../../components/RouteCoverageMap';
import { HonestyNotice, ReachabilityPill, SectionHeader, SourceTag } from '../../components/ui/Primitives';

export const LiveLocationPage: React.FC = () => {
  const {
    activeRoute,
    currentSegment,
    locationEstimate,
    reachabilityStatus,
    contacts,
    privacy,
    sim,
    updatePrivacy,
    updateContact,
    confirmManualCheckpoint,
    setSimSegment,
  } = useApp();

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="GPS-Free Location Sharing"
        title="Live Location &amp; Network Status"
        subtitle="Share approximate cell-tower area and reachability status — never mislabels stale data as live."
      />

      <HonestyNotice title="Zero-GPS Positioning Notice:">
        {locationEstimate.limitationNote}
      </HonestyNotice>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="nb-card rounded-[28px] p-5 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <ReachabilityPill status={reachabilityStatus} />
            <SourceTag
              label={
                locationEstimate.source === 'cached_route_checkpoint'
                  ? 'STALE CACHED CHECKPOINT'
                  : locationEstimate.source.replace(/_/g, ' ').toUpperCase()
              }
              tone={locationEstimate.source === 'cached_route_checkpoint' ? 'external' : 'gpsfree'}
            />
          </div>
          <RouteCoverageMap
            route={activeRoute}
            activeSegmentIndex={sim.segmentIndex}
            height="320px"
            onSelectSegment={(idx) => setSimSegment(idx)}
          />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-sage-50 p-4 text-xs">
            <div>
              <p className="font-bold text-ink">{locationEstimate.label}</p>
              <p className="mt-0.5 text-[11px] text-ink-soft">
                Cell ID: {locationEstimate.cellId} · Updated:{' '}
                {new Date(sim.lastUpdatedIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                {locationEstimate.accuracyMeters ? ` · Accuracy ~±${locationEstimate.accuracyMeters} m` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={confirmManualCheckpoint}
              className="inline-flex items-center gap-1.5 rounded-full bg-teal-muted px-4 py-2 text-xs font-bold text-white"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Confirm Checkpoint Here
            </button>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="nb-card rounded-[28px] p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-ink">Sharing Controls</h3>
              <button
                type="button"
                onClick={() => updatePrivacy({ locationSharingConsent: !privacy.locationSharingConsent })}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  privacy.locationSharingConsent
                    ? 'bg-teal-muted text-white'
                    : 'bg-coral-soft text-coral-deep'
                }`}
              >
                {privacy.locationSharingConsent ? 'Stop Sharing' : 'Resume Sharing'}
              </button>
            </div>
            <div className="mt-3 space-y-2 text-xs text-ink-soft">
              <label className="flex items-center justify-between rounded-xl bg-sage-50/70 p-3">
                <span className="inline-flex items-center gap-2">
                  <Lock className="h-3.5 w-3.5 text-teal-muted" />
                  Share approximate cell grid only
                </span>
                <input
                  type="checkbox"
                  checked={privacy.shareApproximateOnly}
                  onChange={(e) => updatePrivacy({ shareApproximateOnly: e.target.checked })}
                  className="h-4 w-4 accent-[#3E7B78]"
                />
              </label>
            </div>
          </div>

          <div className="nb-card rounded-[28px] p-5">
            <h3 className="font-display text-lg font-bold text-ink">Contacts Receiving Status</h3>
            <div className="mt-3 space-y-2">
              {contacts.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-2xl border border-sage-400/15 bg-white/80 p-3">
                  <div>
                    <p className="text-xs font-bold text-ink">{c.name}</p>
                    <p className="text-[11px] text-ink-muted">{c.relationship} · Priority #{c.priority}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateContact(c.id, { shareLiveLocation: !c.shareLiveLocation })}
                    className={`rounded-full px-3 py-1 text-[10px] font-bold ${
                      c.shareLiveLocation && privacy.locationSharingConsent
                        ? 'bg-sage-100 text-sage-700'
                        : 'bg-beige text-ink-muted'
                    }`}
                  >
                    {c.shareLiveLocation && privacy.locationSharingConsent ? 'Active' : 'Off'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="nb-card rounded-[28px] p-5">
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-ink">
              <Clock className="h-4 w-4 text-teal-muted" /> Checkpoint History
            </h3>
            <div className="mt-3 space-y-2 text-xs">
              {activeRoute.segments.slice(0, sim.segmentIndex + 1).reverse().map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-xl bg-sage-50/70 px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                    <MapPin className="h-3.5 w-3.5 text-teal-muted" /> {s.name}
                  </span>
                  <span className="text-[10px] text-ink-muted">{s.startKm} km · {s.tech}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="nb-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs">
        <span className="inline-flex items-center gap-2 font-medium text-ink">
          <Navigation className="h-4 w-4 text-teal-muted" />
          Current signal at {currentSegment.name}: {currentSegment.tech} ({currentSegment.signalDbm} dBm)
        </span>
        <span className="inline-flex items-center gap-1.5 text-sage-700">
          <ShieldCheck className="h-4 w-4" /> Consent-controlled sharing
        </span>
      </div>
    </div>
  );
};
