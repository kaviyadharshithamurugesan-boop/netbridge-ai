import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  LocateFixed,
  Lock,
  MapPin,
  Navigation,
  Pause,
  Play,
  Route as RouteIcon,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { RouteCoverageMap } from '../../components/RouteCoverageMap';
import { HonestyNotice, ReachabilityPill, SectionHeader, SourceTag } from '../../components/ui/Primitives';
import {
  evaluatePositionOnRoute,
  formatGeolocationError,
  haversineKm,
  LiveGpsFix,
} from '../../utils/journeyGeo';

type JourneyStatus = 'idle' | 'tracking' | 'paused' | 'ended';

export const LiveLocationPage: React.FC = () => {
  const {
    routes,
    activeRoute,
    currentSegment,
    locationEstimate,
    reachabilityStatus,
    contacts,
    privacy,
    sim,
    setActiveRouteId,
    updatePrivacy,
    updateContact,
    confirmManualCheckpoint,
    setSimSegment,
  } = useApp();

  // Opt-in browser Geolocation state (ONLY activated on explicit "Start Journey" click!)
  const [journeyStatus, setJourneyStatus] = useState<JourneyStatus>('idle');
  const [liveFix, setLiveFix] = useState<LiveGpsFix | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [distanceTrackedKm, setDistanceTrackedKm] = useState(0);
  const [startedAtMs, setStartedAtMs] = useState<number | null>(null);
  const [endedAtMs, setEndedAtMs] = useState<number | null>(null);
  const [fixCount, setFixCount] = useState(0);

  const watchIdRef = useRef<number | null>(null);
  const lastAcceptedFixRef = useRef<LiveGpsFix | null>(null);

  const stopWatcher = () => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  };

  // Always stop watching if the user leaves this page
  useEffect(() => {
    return () => {
      stopWatcher();
    };
  }, []);

  const attachWatcher = () => {
    if (!('geolocation' in navigator)) {
      setGpsError('Your browser does not support the Geolocation API for live GPS journey tracking.');
      setJourneyStatus('idle');
      return;
    }
    stopWatcher();
    setGpsError(null);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const nextFix: LiveGpsFix = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracyMeters: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
          headingDeg: pos.coords.heading != null && Number.isFinite(pos.coords.heading) ? Math.round(pos.coords.heading) : null,
          speedMps: pos.coords.speed != null && Number.isFinite(pos.coords.speed) ? pos.coords.speed : null,
          timestampMs: pos.timestamp || Date.now(),
        };
        setLiveFix(nextFix);
        setFixCount((c) => c + 1);
        setGpsError(null);

        const prev = lastAcceptedFixRef.current;
        if (!prev) {
          lastAcceptedFixRef.current = nextFix;
        } else {
          const deltaKm = haversineKm(prev.lat, prev.lng, nextFix.lat, nextFix.lng);
          // Filter tiny stationary GPS jitter (< 5 meters)
          if (deltaKm >= 0.005) {
            setDistanceTrackedKm((total) => Number((total + deltaKm).toFixed(3)));
            lastAcceptedFixRef.current = nextFix;
          }
        }
      },
      (err) => {
        setGpsError(formatGeolocationError(err));
        if (err.code === err.PERMISSION_DENIED) {
          stopWatcher();
          setJourneyStatus('idle');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 5000,
      },
    );
  };

  const handleStartJourney = () => {
    setDistanceTrackedKm(0);
    setFixCount(0);
    setLiveFix(null);
    lastAcceptedFixRef.current = null;
    setStartedAtMs(Date.now());
    setEndedAtMs(null);
    setJourneyStatus('tracking');
    attachWatcher();
  };

  const handlePauseJourney = () => {
    stopWatcher();
    setJourneyStatus('paused');
  };

  const handleResumeJourney = () => {
    setJourneyStatus('tracking');
    attachWatcher();
  };

  const handleEndJourney = () => {
    stopWatcher();
    setEndedAtMs(Date.now());
    setJourneyStatus('ended');
  };

  const routeProgress = useMemo(
    () => (liveFix ? evaluatePositionOnRoute(liveFix.lat, liveFix.lng, activeRoute) : null),
    [liveFix, activeRoute],
  );

  const elapsedMin = useMemo(() => {
    if (!startedAtMs) return 0;
    const endRef = endedAtMs || (liveFix?.timestampMs ?? Date.now());
    return Math.max(0, Math.round((endRef - startedAtMs) / 60000));
  }, [startedAtMs, endedAtMs, liveFix]);

  const activeSegLabel =
    currentSegment.signalDbm != null
      ? `${currentSegment.tech} (${currentSegment.signalDbm} dBm)`
      : `${currentSegment.tech} (No reading)`;

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Opt-In Live Journey &amp; Sharing"
        title="Live Location &amp; Network Status"
        subtitle="Start GPS tracking only when you choose to begin a journey. Compare your real position against the selected route."
      />

      <HonestyNotice title="User-Controlled GPS &amp; Signal Honesty:">
        Browser GPS (`navigator.geolocation`) is requested <strong>only</strong> when you click{' '}
        <strong>Start Journey</strong>, and stops immediately when you pause or end your journey. GPS provides
        location coordinates only — <strong>not</strong> actual cellular dBm signal strength. Estimated coverage is
        never labelled as measured data.
      </HonestyNotice>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="nb-card rounded-[28px] p-5 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <ReachabilityPill status={reachabilityStatus} />
            <SourceTag
              label={
                journeyStatus === 'tracking'
                  ? 'LIVE BROWSER GPS (OPT-IN)'
                  : journeyStatus === 'paused'
                    ? 'GPS PAUSED'
                    : locationEstimate.source === 'cached_route_checkpoint'
                      ? 'STALE CACHED CHECKPOINT'
                      : locationEstimate.source.replace(/_/g, ' ').toUpperCase()
              }
              tone={journeyStatus === 'tracking' ? 'measured' : locationEstimate.source === 'cached_route_checkpoint' ? 'external' : 'gpsfree'}
            />
          </div>

          {/* Route selection & Start / Pause / End Journey Controls */}
          <div className="mb-3 space-y-2.5 rounded-2xl border border-sage-400/20 bg-sage-50/75 p-3.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <RouteIcon className="h-4 w-4 text-teal-muted" />
              <select
                value={activeRoute.id}
                onChange={(e) => setActiveRouteId(e.target.value)}
                aria-label="Select route for journey tracking"
                className="min-w-[180px] flex-1 rounded-xl border border-sage-400/25 bg-white px-3 py-1.5 text-xs font-medium text-ink outline-none focus:border-teal-muted"
              >
                {routes.map((rt) => (
                  <option key={rt.id} value={rt.id}>
                    {rt.name} ({rt.distanceKm} km)
                  </option>
                ))}
              </select>
              <Link
                to="/route-planner"
                className="rounded-full border border-sage-400/30 bg-white px-3 py-1.5 text-[11px] font-semibold text-teal-deep transition hover:bg-sage-100"
              >
                Change Destination
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(journeyStatus === 'idle' || journeyStatus === 'ended') && (
                <button
                  type="button"
                  onClick={handleStartJourney}
                  className="inline-flex items-center gap-1.5 rounded-full bg-teal-muted px-4 py-2 text-xs font-bold text-white transition hover:bg-teal-deep"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Start Journey
                </button>
              )}
              {journeyStatus === 'tracking' && (
                <button
                  type="button"
                  onClick={handlePauseJourney}
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900 transition hover:bg-amber-100"
                >
                  <Pause className="h-3.5 w-3.5" />
                  Pause Journey
                </button>
              )}
              {journeyStatus === 'paused' && (
                <button
                  type="button"
                  onClick={handleResumeJourney}
                  className="inline-flex items-center gap-1.5 rounded-full bg-teal-muted px-4 py-2 text-xs font-bold text-white transition hover:bg-teal-deep"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Resume Journey
                </button>
              )}
              {(journeyStatus === 'tracking' || journeyStatus === 'paused') && (
                <button
                  type="button"
                  onClick={handleEndJourney}
                  className="inline-flex items-center gap-1.5 rounded-full border border-coral/40 bg-coral-soft px-4 py-2 text-xs font-bold text-coral-deep transition hover:bg-[#f6dad2]"
                >
                  <Square className="h-3 w-3 fill-current" />
                  End Journey
                </button>
              )}
              <span className="ml-auto text-[10px] font-medium text-ink-soft">
                {journeyStatus === 'idle' && 'GPS inactive — no permission requested yet.'}
                {journeyStatus === 'tracking' && (liveFix ? `Live GPS active · ${fixCount} fix(es)` : 'Requesting live GPS fix…')}
                {journeyStatus === 'paused' && 'Tracking paused — last real fix shown.'}
                {journeyStatus === 'ended' && `Journey ended · ${distanceTrackedKm.toFixed(2)} km moved (${elapsedMin} min)`}
              </span>
            </div>

            {gpsError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-coral/40 bg-coral-soft px-3 py-2 text-[11px] font-medium text-coral-deep"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                <span>{gpsError}</span>
              </div>
            )}

            {liveFix && routeProgress && (
              <div className="space-y-2 rounded-xl border border-sage-300/60 bg-white/90 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-ink">
                    <LocateFixed className="h-3.5 w-3.5 text-[#2563EB]" />
                    {liveFix.lat.toFixed(6)}, {liveFix.lng.toFixed(6)}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      routeProgress.isOffRoute
                        ? 'bg-coral-soft text-coral-deep'
                        : 'bg-sage-100 text-teal-deep'
                    }`}
                  >
                    {routeProgress.isOffRoute
                      ? `Off route (~${routeProgress.offRouteKm} km away)`
                      : `On route (±${routeProgress.offRouteKm} km)`}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-sage-100">
                  <div
                    className="h-full rounded-full bg-teal-muted transition-all duration-300"
                    style={{ width: `${routeProgress.progressPct}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 text-[10px] text-ink-soft sm:grid-cols-4">
                  <div>
                    Progress: <strong className="text-ink">{routeProgress.progressPct}%</strong>
                  </div>
                  <div>
                    Covered: <strong className="text-ink">{routeProgress.distanceCoveredKm} km</strong>
                  </div>
                  <div>
                    Remaining: <strong className="text-ink">{routeProgress.distanceRemainingKm} km</strong>
                  </div>
                  <div>
                    Moved: <strong className="text-ink">{distanceTrackedKm.toFixed(2)} km</strong>
                  </div>
                </div>
                <p className="text-[10px] text-ink-muted">
                  Accuracy: {liveFix.accuracyMeters != null ? `±${liveFix.accuracyMeters} m` : 'Unknown'} · Updated:{' '}
                  {new Date(liveFix.timestampMs).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                  {liveFix.speedMps != null ? ` · Speed ${(liveFix.speedMps * 3.6).toFixed(1)} km/h` : ''}
                  {routeProgress.nearestSegment ? ` · Nearest: ${routeProgress.nearestSegment.name}` : ''}
                </p>
              </div>
            )}
          </div>

          <RouteCoverageMap
            route={activeRoute}
            activeSegmentIndex={routeProgress ? routeProgress.nearestSegmentIndex : sim.segmentIndex}
            liveLocationPin={
              liveFix
                ? {
                    lat: liveFix.lat,
                    lng: liveFix.lng,
                    accuracyMeters: liveFix.accuracyMeters,
                    headingDeg: liveFix.headingDeg,
                  }
                : null
            }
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
          Route section at {currentSegment.name}: {activeSegLabel} ({currentSegment.source})
        </span>
        <span className="inline-flex items-center gap-1.5 text-sage-700">
          <ShieldCheck className="h-4 w-4" /> Consent-controlled sharing
        </span>
      </div>
    </div>
  );
};
