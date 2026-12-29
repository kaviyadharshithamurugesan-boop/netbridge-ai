import React, { useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Clock,
  Loader2,
  Navigation,
  Plus,
  Route as RouteIcon,
  ShieldCheck,
  SignalZero,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import { OPERATOR_STATS, SIGNAL_META } from '../../data/mockData';
import { OperatorName, RouteSegment, SignalQuality } from '../../types';
import { RouteCoverageMap } from '../../components/RouteCoverageMap';
import { HonestyNotice, SectionHeader, SignalBadge, SourceTag } from '../../components/ui/Primitives';

const ESTIMATE_RANK: Record<SignalQuality, number> = {
  excellent: 3,
  moderate: 2,
  weak: 1,
  no_signal: 0,
  insufficient_data: -1,
};

function getBestModelEstimate(seg: RouteSegment) {
  const candidates = Object.values(seg.operatorScores || {})
    .map((entry) => entry?.modelEstimate)
    .filter((est): est is NonNullable<typeof est> => Boolean(est));
  if (candidates.length === 0) return null;
  return candidates.sort((a, b) => {
    const rDiff = (ESTIMATE_RANK[b.quality] ?? -1) - (ESTIMATE_RANK[a.quality] ?? -1);
    if (rDiff !== 0) return rDiff;
    return (b.dbm ?? -999) - (a.dbm ?? -999);
  })[0];
}

function parseRoutingError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Could not calculate route.';
  const jsonStart = raw.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(raw.slice(jsonStart)) as { detail?: string };
      if (parsed.detail) return parsed.detail;
    } catch {
      // fall through
    }
  }
  return raw;
}

export const RoutePlannerPage: React.FC = () => {
  const { routes, activeRoute, sim, setActiveRouteId, setSimSegment, toggleSaveRoute, addRoute } = useApp();
  const [origin, setOrigin] = useState(activeRoute.origin);
  const [destination, setDestination] = useState(activeRoute.destination);
  const [opFilter, setOpFilter] = useState<OperatorName | 'Best'>('Best');
  const [showAiEstimate, setShowAiEstimate] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [planNotice, setPlanNotice] = useState<string | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);

  const handlePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const oClean = origin.trim();
    const dClean = destination.trim();
    if (!oClean || !dClean) {
      setPlanError('Please enter both a Start Location and Destination.');
      setPlanNotice(null);
      return;
    }

    setPlanning(true);
    setPlanNotice(null);
    setPlanError(null);
    try {
      const planned = await api.planRoute(oClean, dClean);
      addRoute(planned);
      setActiveRouteId(planned.id);
      setPlanNotice(
        planned.hasInsufficientData
          ? `Calculated road route via OpenRouteService: ${planned.origin} → ${planned.destination} (${planned.distanceKm} km, ~${planned.etaMinutes} min). ${planned.insufficientSegmentCount ?? 0} of ${planned.segments.length} road section(s) have Insufficient Data (no verified real measurements within 2.5 km / 180 days).`
          : `Calculated road route via OpenRouteService: ${planned.origin} → ${planned.destination} (${planned.distanceKm} km, ~${planned.etaMinutes} min). All ${planned.segments.length} section(s) matched verified community measurements.`,
      );
    } catch (err: unknown) {
      setPlanError(parseRoutingError(err));
    } finally {
      setPlanning(false);
    }
  };

  const alternative = routes.find((r) => r.id !== activeRoute.id && r.riskScore < activeRoute.riskScore) || routes[1];

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="OpenStreetMap &amp; Coverage Forecasting"
        title="Smart Route Planner"
        subtitle="Inspect predicted dead zones, compare Jio/Airtel/Vi/BSNL along every section, and pick safer alternatives."
      />

      {/* Search / Plan Bar */}
      <form onSubmit={handlePlan} className="nb-card grid gap-3 rounded-[28px] p-5 md:grid-cols-12">
        <div className="md:col-span-4">
          <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Source</label>
          <input
            type="text"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            placeholder="e.g., Coimbatore Junction"
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none focus:border-teal-muted"
          />
        </div>
        <div className="md:col-span-4">
          <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Destination</label>
          <input
            type="text"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="e.g., Valparai Town"
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none focus:border-teal-muted"
          />
        </div>
        <div className="md:col-span-2">
          <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Operator Overlay</label>
          <select
            value={opFilter}
            onChange={(e) => setOpFilter(e.target.value as OperatorName | 'Best')}
            className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none focus:border-teal-muted"
          >
            <option value="Best">Best Available</option>
            {OPERATOR_STATS.map((o) => (
              <option key={o.operator} value={o.operator}>
                {o.operator}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end md:col-span-2">
          <button
            type="submit"
            disabled={planning}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal-muted px-4 py-2.5 text-xs font-bold text-white transition hover:bg-teal-deep disabled:opacity-60"
          >
            {planning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {planning ? 'Calculating…' : 'Analyze Route'}
          </button>
        </div>
      </form>

      {planError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-2xl border border-coral/40 bg-coral-soft px-4 py-3 text-xs font-medium text-coral-deep"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>{planError}</span>
        </div>
      )}

      {planNotice && (
        <div className="rounded-2xl border border-teal-muted/25 bg-[#EDF5F3] px-4 py-3 text-xs font-medium text-teal-deep">
          {planNotice}
        </div>
      )}

      {/* Route switcher pills */}
      <div className="flex flex-wrap gap-2">
        {routes.map((rt) => (
          <button
            key={rt.id}
            type="button"
            onClick={() => setActiveRouteId(rt.id)}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition ${
              rt.id === activeRoute.id
                ? 'border-teal-muted bg-teal-muted text-white shadow-sm'
                : 'border-sage-400/25 bg-white/85 text-ink-soft hover:bg-sage-50'
            }`}
          >
            <RouteIcon className="h-3.5 w-3.5" />
            <span>{rt.name}</span>
          </button>
        ))}
      </div>

      {/* Main Map + Summary */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="nb-card rounded-[28px] p-5 lg:col-span-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold text-ink">{activeRoute.name}</h2>
              <p className="text-xs text-ink-soft">{activeRoute.terrain}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={showAiEstimate}
                onClick={() => setShowAiEstimate((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  showAiEstimate
                    ? 'border-amber-500/60 bg-amber-50 text-amber-900'
                    : 'border-sage-400/25 bg-white text-ink-soft hover:bg-sage-50'
                }`}
              >
                <Sparkles className={`h-3.5 w-3.5 ${showAiEstimate ? 'text-amber-600' : 'text-ink-muted'}`} />
                Show AI Estimate (Not Measured)
              </button>
              <button
                type="button"
                onClick={() => toggleSaveRoute(activeRoute.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                  activeRoute.saved
                    ? 'border-teal-muted/40 bg-sage-100 text-teal-deep'
                    : 'border-sage-400/25 bg-white text-ink-soft'
                }`}
              >
                <Bookmark className={`h-3.5 w-3.5 ${activeRoute.saved ? 'fill-current' : ''}`} />
                {activeRoute.saved ? 'Saved' : 'Save Route'}
              </button>
            </div>
          </div>
          {showAiEstimate && (
            <div className="mb-3 rounded-xl border border-amber-400/40 bg-amber-50/90 px-3 py-2 text-[11px] font-medium text-amber-900">
              Dashed map lines are <strong>AI Estimated (Not Measured)</strong> model hints only. Solid lines show
              verified real readings. AI estimates are never stored as measurements or given fake confidence scores.
            </div>
          )}
          <RouteCoverageMap
            route={activeRoute}
            activeSegmentIndex={sim.segmentIndex}
            selectedOperator={opFilter}
            showAiEstimate={showAiEstimate}
            height="360px"
            onSelectSegment={(idx) => setSimSegment(idx)}
          />
        </div>

        <div className="space-y-4 lg:col-span-4">
          <div className="nb-card rounded-[28px] p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-teal-muted">Route Metrics</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-sage-50 p-3">
                <Navigation className="h-4 w-4 text-teal-muted" />
                <p className="mt-1 font-display text-xl font-bold text-ink">{activeRoute.distanceKm} km</p>
                <p className="text-[10px] text-ink-muted">Distance</p>
              </div>
              <div className="rounded-2xl bg-sage-50 p-3">
                <Clock className="h-4 w-4 text-teal-muted" />
                <p className="mt-1 font-display text-xl font-bold text-ink">{activeRoute.etaMinutes} min</p>
                <p className="text-[10px] text-ink-muted">Est. Travel Time</p>
              </div>
              <div className="rounded-2xl bg-coral-soft/75 p-3">
                <SignalZero className="h-4 w-4 text-coral-deep" />
                <p className="mt-1 font-display text-xl font-bold text-coral-deep">{activeRoute.riskScore}/100</p>
                <p className="text-[10px] text-ink-muted">Network Risk Score</p>
              </div>
              <div className="rounded-2xl bg-sage-100 p-3">
                <ShieldCheck className="h-4 w-4 text-teal-deep" />
                <p className="mt-1 font-display text-xl font-bold text-teal-deep">{activeRoute.safetyScore}/100</p>
                <p className="text-[10px] text-ink-muted">Safety Score</p>
              </div>
            </div>
            <p className="mt-3 text-xs text-ink-soft">
              Recommended Operator: <strong className="text-ink">{activeRoute.recommendedOperator}</strong> ·{' '}
              {activeRoute.deadZoneCount} predicted dead zone(s).
            </p>
          </div>

          {alternative && alternative.id !== activeRoute.id && (
            <div className="rounded-[28px] border border-sage-300 bg-gradient-to-br from-[#EAF4EC] to-white p-5 shadow-soft">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-teal-deep">
                <Sparkles className="h-3.5 w-3.5" /> Safer Coverage Alternative
              </div>
              <h3 className="mt-2 font-display text-lg font-bold text-ink">{alternative.name}</h3>
              <p className="mt-1 text-xs text-ink-soft">
                Lower network risk ({alternative.riskScore} vs {activeRoute.riskScore}) and higher safety score (
                {alternative.safetyScore}).
              </p>
              <button
                type="button"
                onClick={() => setActiveRouteId(alternative.id)}
                className="mt-3 rounded-full bg-teal-muted px-4 py-2 text-xs font-bold text-white"
              >
                Switch to Safer Route
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Segmented Route Coverage Report */}
      <div className="nb-card rounded-[28px] p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-xl font-bold text-ink">Section-by-Section Coverage Report</h3>
          <SourceTag label="Measured vs Predicted Clearly Labelled" tone="predicted" />
        </div>
        <div className="space-y-3">
          {activeRoute.segments.map((seg, idx) => {
            const opEntry = opFilter === 'Best' ? null : seg.operatorScores[opFilter];
            const eff = opEntry
              ? {
                  quality: opEntry.quality,
                  dbm: opEntry.dbm,
                  tech: opEntry.tech,
                  source: opEntry.source || seg.source,
                  confidence: typeof opEntry.confidence === 'number' ? opEntry.confidence : seg.confidence,
                  sampleCount: typeof opEntry.sampleCount === 'number' ? opEntry.sampleCount : seg.sampleCount,
                  modelHint: opEntry.modelEstimate || null,
                }
              : {
                  quality: seg.quality,
                  dbm: seg.signalDbm,
                  tech: seg.tech,
                  source: seg.source,
                  confidence: seg.confidence,
                  sampleCount: seg.sampleCount,
                  modelHint: getBestModelEstimate(seg),
                };
            const activeEst = showAiEstimate && eff.quality === 'insufficient_data' ? eff.modelHint : null;
            const displayQuality = activeEst ? activeEst.quality : eff.quality;
            return (
              <div
                key={seg.id}
                onClick={() => setSimSegment(idx)}
                className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 transition ${
                  idx === sim.segmentIndex
                    ? 'border-teal-muted bg-[#EDF5F3]'
                    : 'border-sage-400/15 bg-white/80 hover:bg-sage-50/70'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{
                      backgroundColor: SIGNAL_META[displayQuality].color,
                      border: activeEst ? '1.5px dashed #FFFFFF' : undefined,
                    }}
                  />
                  <div>
                    <p className="text-sm font-bold text-ink">
                      {seg.name} <span className="font-normal text-ink-muted">({seg.startKm}–{seg.endKm} km)</span>
                    </p>
                    <p className="text-[11px] text-ink-soft">
                      {seg.elevationM} m elev · {activeEst ? 'AI Estimated (Not Measured)' : eff.source}
                      {!activeEst && typeof eff.sampleCount === 'number' ? ` (n=${eff.sampleCount})` : ''} ·{' '}
                      {activeEst
                        ? 'No measured confidence'
                        : eff.quality === 'insufficient_data'
                          ? 'No verified reading'
                          : `Confidence ${Math.round(eff.confidence * 100)}%`}
                    </p>
                    {!activeEst && eff.quality === 'insufficient_data' && eff.modelHint && (
                      <p className="text-[10px] text-ink-muted">
                        Demo model hint only (not measured): {eff.modelHint.tech} ·{' '}
                        {SIGNAL_META[eff.modelHint.quality]?.label || eff.modelHint.quality}
                        {eff.modelHint.dbm != null ? ` (${eff.modelHint.dbm} dBm)` : ''}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="rounded-lg bg-sage-50 px-2.5 py-1 text-xs font-bold text-teal-deep">
                    {activeEst
                      ? `AI Est: ${activeEst.tech}${activeEst.dbm != null ? ` · ${activeEst.dbm} dBm` : ''}`
                      : eff.quality === 'insufficient_data'
                        ? 'No reading'
                        : `${eff.tech}${eff.dbm != null ? ` · ${eff.dbm} dBm` : ''}`}
                  </span>
                  <SignalBadge quality={displayQuality} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <HonestyNotice>
        Real road-network directions use OpenRouteService (proxied through the backend with your configured API key)
        over OpenStreetMap tiles (MapLibre GL with 360° rotation &amp; 3D tilt). No straight-line or fabricated fallback routes are returned when a lookup
        fails. Signal coverage estimates along each road section remain clearly labelled as AI Demo Model predictions
        until live carrier datasets are connected.
      </HonestyNotice>
    </div>
  );
};
