import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Check,
  Clock,
  Copy,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  SignalZero,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import { OPERATOR_STATS, SIGNAL_META } from '../../data/mockData';
import { OperatorName, PlaceSuggestion, PlannedRoute, RouteSegment, SignalQuality } from '../../types';
import { MapPinPoint, RouteCoverageMap } from '../../components/RouteCoverageMap';
import { HonestyNotice, SectionHeader, SignalBadge, SourceTag } from '../../components/ui/Primitives';

type PickerMode = 'search' | 'coords' | 'map';

const ESTIMATE_RANK: Record<SignalQuality, number> = {
  excellent: 5,
  high: 4,
  medium: 3,
  moderate: 3,
  low: 2,
  weak: 1,
  very_weak: 1,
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

function parseCoordInput(raw: string): [number, number] | null {
  const m = raw.trim().match(/^([+-]?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*([+-]?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }
  return [Number(lat.toFixed(6)), Number(lng.toFixed(6))];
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

  const [pickerMode, setPickerMode] = useState<PickerMode>('search');
  const [origin, setOrigin] = useState(activeRoute.origin);
  const [destination, setDestination] = useState(activeRoute.destination);
  const [originPin, setOriginPin] = useState<MapPinPoint | null>(
    activeRoute.originCoords
      ? { lat: activeRoute.originCoords[0], lng: activeRoute.originCoords[1], label: activeRoute.origin }
      : null,
  );
  const [destPin, setDestPin] = useState<MapPinPoint | null>(
    activeRoute.destinationCoords
      ? { lat: activeRoute.destinationCoords[0], lng: activeRoute.destinationCoords[1], label: activeRoute.destination }
      : null,
  );

  // Coordinate-entry mode state
  const [oLatStr, setOLatStr] = useState(activeRoute.originCoords ? String(activeRoute.originCoords[0]) : '');
  const [oLngStr, setOLngStr] = useState(activeRoute.originCoords ? String(activeRoute.originCoords[1]) : '');
  const [dLatStr, setDLatStr] = useState(activeRoute.destinationCoords ? String(activeRoute.destinationCoords[0]) : '');
  const [dLngStr, setDLngStr] = useState(activeRoute.destinationCoords ? String(activeRoute.destinationCoords[1]) : '');

  // Autocomplete suggestion state
  const [originSuggestions, setOriginSuggestions] = useState<PlaceSuggestion[]>([]);
  const [destSuggestions, setDestSuggestions] = useState<PlaceSuggestion[]>([]);
  const [originLoading, setOriginLoading] = useState(false);
  const [destLoading, setDestLoading] = useState(false);
  const [showOriginMenu, setShowOriginMenu] = useState(false);
  const [showDestMenu, setShowDestMenu] = useState(false);
  const originTimerRef = useRef<number | null>(null);
  const destTimerRef = useRef<number | null>(null);

  // Map-click pin picker state
  const [pickMode, setPickMode] = useState<'none' | 'start' | 'end'>('none');

  const [opFilter, setOpFilter] = useState<OperatorName | 'Best'>('Best');
  const [showAiEstimate, setShowAiEstimate] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [planNotice, setPlanNotice] = useState<string | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Keep endpoint pins aligned when switching saved routes
  useEffect(() => {
    setOrigin(activeRoute.origin);
    setDestination(activeRoute.destination);
    const sPt = activeRoute.originCoords
      ? { lat: activeRoute.originCoords[0], lng: activeRoute.originCoords[1], label: activeRoute.origin }
      : activeRoute.segments[0]
        ? { lat: activeRoute.segments[0].lat, lng: activeRoute.segments[0].lng, label: activeRoute.origin }
        : null;
    const lastSeg = activeRoute.segments[activeRoute.segments.length - 1];
    const ePt = activeRoute.destinationCoords
      ? { lat: activeRoute.destinationCoords[0], lng: activeRoute.destinationCoords[1], label: activeRoute.destination }
      : lastSeg
        ? { lat: lastSeg.lat, lng: lastSeg.lng, label: activeRoute.destination }
        : null;
    setOriginPin(sPt);
    setDestPin(ePt);
    if (sPt) {
      setOLatStr(String(sPt.lat));
      setOLngStr(String(sPt.lng));
    }
    if (ePt) {
      setDLatStr(String(ePt.lat));
      setDLngStr(String(ePt.lng));
    }
  }, [activeRoute.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const copyText = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
  };

  const calculateRoute = useCallback(
    async (start: MapPinPoint, end: MapPinPoint) => {
      setPlanning(true);
      setPlanNotice(null);
      setPlanError(null);
      try {
        const planned: PlannedRoute = await api.planRoute(start.label || '', end.label || '', {
          originCoords: [start.lat, start.lng],
          destinationCoords: [end.lat, end.lng],
          originLabel: start.label,
          destinationLabel: end.label,
        });
        addRoute(planned);
        setActiveRouteId(planned.id);
        setOrigin(planned.origin);
        setDestination(planned.destination);
        const oC = planned.originCoords || [start.lat, start.lng];
        const dC = planned.destinationCoords || [end.lat, end.lng];
        setOriginPin({ lat: oC[0], lng: oC[1], label: planned.origin });
        setDestPin({ lat: dC[0], lng: dC[1], label: planned.destination });
        setOLatStr(String(oC[0]));
        setOLngStr(String(oC[1]));
        setDLatStr(String(dC[0]));
        setDLngStr(String(dC[1]));
        setPlanNotice(
          planned.hasInsufficientData
            ? `Calculated exact road route via OpenRouteService: ${planned.origin} → ${planned.destination} (${planned.distanceKm} km, ~${planned.etaMinutes} min). ${planned.insufficientSegmentCount ?? 0} of ${planned.segments.length} road section(s) have Insufficient Data.`
            : `Calculated exact road route via OpenRouteService: ${planned.origin} → ${planned.destination} (${planned.distanceKm} km, ~${planned.etaMinutes} min). All ${planned.segments.length} section(s) matched verified measurements.`,
        );
      } catch (err: unknown) {
        setPlanError(parseRoutingError(err));
      } finally {
        setPlanning(false);
      }
    },
    [addRoute, setActiveRouteId],
  );

  // Debounced India-biased autocomplete search
  const scheduleAutocomplete = (val: string, target: 'start' | 'end') => {
    const timerRef = target === 'start' ? originTimerRef : destTimerRef;
    const setSug = target === 'start' ? setOriginSuggestions : setDestSuggestions;
    const setLoad = target === 'start' ? setOriginLoading : setDestLoading;
    const setMenu = target === 'start' ? setShowOriginMenu : setShowDestMenu;

    if (timerRef.current) window.clearTimeout(timerRef.current);
    const clean = val.trim();
    if (clean.length < 2) {
      setSug([]);
      setMenu(false);
      return;
    }
    setMenu(true);
    timerRef.current = window.setTimeout(async () => {
      setLoad(true);
      try {
        const res = await api.autocompletePlaces(clean, 6);
        setSug(res.results || []);
      } catch {
        setSug([]);
      } finally {
        setLoad(false);
      }
    }, 280);
  };

  const selectSuggestion = (sug: PlaceSuggestion, target: 'start' | 'end') => {
    const pt: MapPinPoint = { lat: sug.lat, lng: sug.lng, label: sug.label };
    setPlanError(null);
    setPlanNotice(null);
    if (target === 'start') {
      setOrigin(sug.label);
      setOriginPin(pt);
      setOLatStr(String(sug.lat));
      setOLngStr(String(sug.lng));
      setShowOriginMenu(false);
    } else {
      setDestination(sug.label);
      setDestPin(pt);
      setDLatStr(String(sug.lat));
      setDLngStr(String(sug.lng));
      setShowDestMenu(false);
    }
    if (sug.inIndia === false) {
      setPlanError(
        `Warning: '${sug.label}' (${sug.lat.toFixed(5)}, ${sug.lng.toFixed(5)}) is outside India${sug.country ? ` (${sug.country})` : ''}. Verify it is reachable by road before clicking Analyze Route.`,
      );
    } else {
      setPlanNotice(
        `Selected ${target === 'start' ? 'Start (A)' : 'Destination (B)'}: ${sug.label} (${sug.lat.toFixed(5)}, ${sug.lng.toFixed(5)}). Click Analyze Route to calculate.`,
      );
    }
  };

  // Map click handler (strictly GPS-free — user manually clicks map, shows address preview before route calc)
  const handleMapPick = async (lat: number, lng: number, target: 'start' | 'end') => {
    setPickMode('none');
    setPlanError(null);
    const fallbackLabel = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    const initialPt: MapPinPoint = { lat, lng, label: fallbackLabel };
    if (target === 'start') {
      setOriginPin(initialPt);
      setOrigin(fallbackLabel);
      setOLatStr(String(lat));
      setOLngStr(String(lng));
    } else {
      setDestPin(initialPt);
      setDestination(fallbackLabel);
      setDLatStr(String(lat));
      setDLngStr(String(lng));
    }

    let resolvedLabel = fallbackLabel;
    try {
      const rev = await api.reverseGeocode(lat, lng);
      if (rev.label) resolvedLabel = rev.label;
    } catch {
      // Keep coordinate label fallback
    }
    const finalPt: MapPinPoint = { lat, lng, label: resolvedLabel };
    if (target === 'start') {
      setOriginPin(finalPt);
      setOrigin(resolvedLabel);
    } else {
      setDestPin(finalPt);
      setDestination(resolvedLabel);
    }
    setPlanNotice(
      `Placed ${target === 'start' ? 'Start (A)' : 'Destination (B)'}: ${resolvedLabel} (${lat.toFixed(5)}, ${lng.toFixed(5)}). Click Analyze Route to calculate the road route.`,
    );
  };

  const handlePlanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlanError(null);
    setPlanNotice(null);

    if (pickerMode === 'coords') {
      const olat = Number(oLatStr);
      const olng = Number(oLngStr);
      const dlat = Number(dLatStr);
      const dlng = Number(dLngStr);
      if (
        !oLatStr.trim() ||
        !oLngStr.trim() ||
        !dLatStr.trim() ||
        !dLngStr.trim() ||
        !Number.isFinite(olat) ||
        !Number.isFinite(olng) ||
        !Number.isFinite(dlat) ||
        !Number.isFinite(dlng) ||
        olat < -90 ||
        olat > 90 ||
        olng < -180 ||
        olng > 180 ||
        dlat < -90 ||
        dlat > 90 ||
        dlng < -180 ||
        dlng > 180
      ) {
        setPlanError('Enter valid coordinates: Latitude (-90 to 90) and Longitude (-180 to 180) for both A and B.');
        return;
      }
      const sPt: MapPinPoint = { lat: Number(olat.toFixed(6)), lng: Number(olng.toFixed(6)) };
      const ePt: MapPinPoint = { lat: Number(dlat.toFixed(6)), lng: Number(dlng.toFixed(6)) };
      setOriginPin(sPt);
      setDestPin(ePt);
      await calculateRoute(sPt, ePt);
      return;
    }

    // Search / Map Pin mode: use explicitly selected pins or parse pasted coordinates
    const oParsed = parseCoordInput(origin);
    const dParsed = parseCoordInput(destination);
    const resolvedStart: MapPinPoint | null = oParsed
      ? { lat: oParsed[0], lng: oParsed[1] }
      : originPin && originPin.label === origin
        ? originPin
        : null;
    const resolvedEnd: MapPinPoint | null = dParsed
      ? { lat: dParsed[0], lng: dParsed[1] }
      : destPin && destPin.label === destination
        ? destPin
        : null;

    if (resolvedStart && resolvedEnd) {
      await calculateRoute(resolvedStart, resolvedEnd);
      return;
    }

    // Never silently guess features[0]: fetch multiple suggestions and ask the user to choose!
    try {
      if (!resolvedStart && origin.trim().length >= 2) {
        setOriginLoading(true);
        const res = await api.autocompletePlaces(origin.trim(), 6);
        setOriginSuggestions(res.results || []);
        setShowOriginMenu(true);
        setOriginLoading(false);
        setPlanError('Select the exact Start (A) location from the suggestions list above.');
        return;
      }
      if (!resolvedEnd && destination.trim().length >= 2) {
        setDestLoading(true);
        const res = await api.autocompletePlaces(destination.trim(), 6);
        setDestSuggestions(res.results || []);
        setShowDestMenu(true);
        setDestLoading(false);
        setPlanError('Select the exact Destination (B) location from the suggestions list above.');
        return;
      }
      setPlanError('Please enter and select both a Start (A) location and a Destination (B) location.');
    } catch (err: unknown) {
      setOriginLoading(false);
      setDestLoading(false);
      setPlanError(parseRoutingError(err));
    }
  };

  const alternative = routes.find((r) => r.id !== activeRoute.id && r.riskScore < activeRoute.riskScore) || routes[1];

  const effOriginCoords = originPin ? [originPin.lat, originPin.lng] : activeRoute.originCoords || null;
  const effDestCoords = destPin ? [destPin.lat, destPin.lng] : activeRoute.destinationCoords || null;
  const effOriginLabel = originPin?.label || activeRoute.origin;
  const effDestLabel = destPin?.label || activeRoute.destination;

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="OpenStreetMap &amp; Coverage Forecasting"
        title="Smart Route Planner"
        subtitle="Select exact Start (A) and Destination (B) points via India-biased search, coordinates, or map pins (100% GPS-free)."
      />

      {/* Exact Start (A) & Destination (B) Picker Form */}
      <form onSubmit={handlePlanSubmit} className="nb-card space-y-4 rounded-[28px] p-5">
        {/* Mode switcher pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'search', label: 'Search Place', icon: Search },
                { id: 'coords', label: 'Lat / Lng Coords', icon: Crosshair },
                { id: 'map', label: 'Click Map Pin', icon: MapPin },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setPickerMode(id);
                  setPickMode('none');
                  setPlanError(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                  pickerMode === id
                    ? 'border-teal-muted bg-teal-muted text-white shadow-sm'
                    : 'border-sage-400/25 bg-white text-ink-soft hover:bg-sage-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
          <span className="rounded-full bg-sage-50 px-2.5 py-1 text-[10px] font-semibold text-teal-deep">
            GPS-Free · India-biased search
          </span>
        </div>

        {/* Inputs by mode */}
        {pickerMode === 'search' && (
          <div className="grid gap-3 md:grid-cols-12">
            <div className="relative md:col-span-4">
              <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                Start (A) — Place or Lat, Lng
              </label>
              <input
                type="text"
                value={origin}
                onChange={(e) => {
                  setOrigin(e.target.value);
                  setOriginPin(null);
                  scheduleAutocomplete(e.target.value, 'start');
                }}
                onFocus={() => originSuggestions.length > 0 && setShowOriginMenu(true)}
                placeholder="e.g., Erode Junction or 11.3410, 77.7172"
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none focus:border-teal-muted"
              />
              {showOriginMenu && (
                <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-2xl border border-sage-400/30 bg-white p-1.5 shadow-lg">
                  {originLoading && (
                    <p className="px-3 py-2 text-[11px] text-ink-muted">Searching India places…</p>
                  )}
                  {!originLoading && originSuggestions.length === 0 && (
                    <p className="px-3 py-2 text-[11px] text-ink-muted">No matching locations found.</p>
                  )}
                  {originSuggestions.map((s) => (
                    <button
                      key={`${s.lat}-${s.lng}-${s.label}`}
                      type="button"
                      onClick={() => selectSuggestion(s, 'start')}
                      className="flex w-full items-start justify-between gap-2 rounded-xl px-3 py-2 text-left transition hover:bg-sage-50"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-xs font-semibold text-ink">{s.name}</p>
                          {s.inIndia === false && (
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-900">
                              Outside India{s.country ? ` · ${s.country}` : ''}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[10px] text-ink-soft">{s.label}</p>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-teal-deep">
                        {s.lat.toFixed(4)}, {s.lng.toFixed(4)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative md:col-span-4">
              <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                Destination (B) — Place or Lat, Lng
              </label>
              <input
                type="text"
                value={destination}
                onChange={(e) => {
                  setDestination(e.target.value);
                  setDestPin(null);
                  scheduleAutocomplete(e.target.value, 'end');
                }}
                onFocus={() => destSuggestions.length > 0 && setShowDestMenu(true)}
                placeholder="e.g., Gandhipuram Coimbatore"
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 text-xs outline-none focus:border-teal-muted"
              />
              {showDestMenu && (
                <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-2xl border border-sage-400/30 bg-white p-1.5 shadow-lg">
                  {destLoading && (
                    <p className="px-3 py-2 text-[11px] text-ink-muted">Searching India places…</p>
                  )}
                  {!destLoading && destSuggestions.length === 0 && (
                    <p className="px-3 py-2 text-[11px] text-ink-muted">No matching locations found.</p>
                  )}
                  {destSuggestions.map((s) => (
                    <button
                      key={`${s.lat}-${s.lng}-${s.label}`}
                      type="button"
                      onClick={() => selectSuggestion(s, 'end')}
                      className="flex w-full items-start justify-between gap-2 rounded-xl px-3 py-2 text-left transition hover:bg-sage-50"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-xs font-semibold text-ink">{s.name}</p>
                          {s.inIndia === false && (
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-900">
                              Outside India{s.country ? ` · ${s.country}` : ''}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[10px] text-ink-soft">{s.label}</p>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-teal-deep">
                        {s.lat.toFixed(4)}, {s.lng.toFixed(4)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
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
          </div>
        )}

        {pickerMode === 'coords' && (
          <div className="grid gap-3 md:grid-cols-12">
            <div className="md:col-span-2">
              <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Start (A) Lat</label>
              <input
                type="text"
                value={oLatStr}
                onChange={(e) => {
                  const p = parseCoordInput(e.target.value);
                  if (p) {
                    setOLatStr(String(p[0]));
                    setOLngStr(String(p[1]));
                  } else {
                    setOLatStr(e.target.value);
                  }
                }}
                placeholder="11.3410"
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 font-mono text-xs outline-none focus:border-teal-muted"
              />
            </div>
            <div className="md:col-span-2">
              <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Start (A) Lng</label>
              <input
                type="text"
                value={oLngStr}
                onChange={(e) => setOLngStr(e.target.value)}
                placeholder="77.7172"
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 font-mono text-xs outline-none focus:border-teal-muted"
              />
            </div>
            <div className="md:col-span-2">
              <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Dest (B) Lat</label>
              <input
                type="text"
                value={dLatStr}
                onChange={(e) => {
                  const p = parseCoordInput(e.target.value);
                  if (p) {
                    setDLatStr(String(p[0]));
                    setDLngStr(String(p[1]));
                  } else {
                    setDLatStr(e.target.value);
                  }
                }}
                placeholder="11.0168"
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 font-mono text-xs outline-none focus:border-teal-muted"
              />
            </div>
            <div className="md:col-span-2">
              <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Dest (B) Lng</label>
              <input
                type="text"
                value={dLngStr}
                onChange={(e) => setDLngStr(e.target.value)}
                placeholder="76.9558"
                className="mt-1 w-full rounded-xl border border-sage-400/25 bg-white px-3 py-2.5 font-mono text-xs outline-none focus:border-teal-muted"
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
          </div>
        )}

        {pickerMode === 'map' && (
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => setPickMode((prev) => (prev === 'start' ? 'none' : 'start'))}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 font-bold transition ${
                pickMode === 'start'
                  ? 'border-[#2E6A4E] bg-[#2E6A4E] text-white'
                  : 'border-[#2E6A4E]/40 bg-[#E0F1E5] text-[#2E6A4E] hover:bg-[#d2e9d8]'
              }`}
            >
              <MapPin className="h-4 w-4" />
              {pickMode === 'start' ? 'Clicking Map for Start (A)…' : 'Pick Start (A) on Map'}
            </button>
            <button
              type="button"
              onClick={() => setPickMode((prev) => (prev === 'end' ? 'none' : 'end'))}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 font-bold transition ${
                pickMode === 'end'
                  ? 'border-[#B84B34] bg-[#B84B34] text-white'
                  : 'border-[#B84B34]/40 bg-[#FBEAE5] text-[#B84B34] hover:bg-[#f6dad2]'
              }`}
            >
              <MapPin className="h-4 w-4" />
              {pickMode === 'end' ? 'Clicking Map for Dest (B)…' : 'Pick Destination (B) on Map'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (originPin && destPin) void calculateRoute(originPin, destPin);
              }}
              disabled={planning || !originPin || !destPin}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-muted px-4 py-2 font-bold text-white transition hover:bg-teal-deep disabled:opacity-50"
            >
              {planning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              {planning ? 'Calculating…' : 'Analyze Route'}
            </button>
            <span className="text-[11px] text-ink-soft">
              Preview the resolved address &amp; coordinates below, then click Analyze Route.
            </span>
          </div>
        )}

        {/* Resolved Exact Endpoints Strip */}
        {(effOriginCoords || effDestCoords) && (
          <div className="grid gap-2 border-t border-sage-400/15 pt-3 text-[11px] sm:grid-cols-2">
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#E0F1E5]/70 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-bold text-[#2E6A4E]">A · {effOriginLabel}</p>
                <p className="font-mono text-[10px] text-ink-soft">
                  {effOriginCoords ? `${effOriginCoords[0].toFixed(5)}, ${effOriginCoords[1].toFixed(5)}` : '—'}
                </p>
              </div>
              {effOriginCoords && (
                <button
                  type="button"
                  onClick={() => copyText('origin', `${effOriginCoords[0].toFixed(6)}, ${effOriginCoords[1].toFixed(6)}`)}
                  title="Copy Start (A) coordinates"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-sage-400/30 bg-white px-2 py-1 text-[10px] font-semibold text-teal-deep"
                >
                  {copiedKey === 'origin' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedKey === 'origin' ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 rounded-xl bg-[#FBEAE5]/75 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-bold text-[#B84B34]">B · {effDestLabel}</p>
                <p className="font-mono text-[10px] text-ink-soft">
                  {effDestCoords ? `${effDestCoords[0].toFixed(5)}, ${effDestCoords[1].toFixed(5)}` : '—'}
                </p>
              </div>
              {effDestCoords && (
                <button
                  type="button"
                  onClick={() => copyText('dest', `${effDestCoords[0].toFixed(6)}, ${effDestCoords[1].toFixed(6)}`)}
                  title="Copy Destination (B) coordinates"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-coral/30 bg-white px-2 py-1 text-[10px] font-semibold text-[#B84B34]"
                >
                  {copiedKey === 'dest' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedKey === 'dest' ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>
          </div>
        )}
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

      {activeRoute.hasOutdatedData && (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
          Warning: {activeRoute.outdatedSegmentCount ?? 0} measured section(s) on this route are older than 90 days
          (<strong>Outdated</strong>). Upload fresh drive-test logs for up-to-date coverage verification.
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
            startPin={originPin}
            endPin={destPin}
            pickMode={pickMode}
            height="360px"
            onSelectSegment={(idx) => setSimSegment(idx)}
            onMapPick={(lat, lng, target) => void handleMapPick(lat, lng, target)}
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
            const segCoordText = `${seg.lat.toFixed(5)}, ${seg.lng.toFixed(5)}`;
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
                      {!activeEst && typeof eff.sampleCount === 'number' ? ` (n=${eff.sampleCount})` : ''}
                      {!activeEst && seg.metricType && seg.metricType !== 'UNKNOWN' && seg.metricType !== 'NONE'
                        ? ` · ${seg.metricType}`
                        : ''}
                      {!activeEst && seg.measurementAgeLabel && seg.measurementAgeLabel !== 'none'
                        ? ` · ${seg.measurementAgeLabel}`
                        : ''}{' '}
                      ·{' '}
                      {activeEst
                        ? 'No measured confidence'
                        : eff.quality === 'insufficient_data'
                          ? 'No verified reading'
                          : `Confidence ${Math.round(eff.confidence * 100)}%${seg.measurementQuality && seg.measurementQuality !== 'invalid' ? ` · Quality: ${seg.measurementQuality}` : ''}`}
                    </p>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-ink-muted">
                      <span className="font-mono">{segCoordText}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          copyText(seg.id, segCoordText);
                        }}
                        className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-teal-deep hover:bg-sage-100"
                        title="Copy section coordinates"
                      >
                        {copiedKey === seg.id ? <Check className="h-2.5 w-2.5" /> : <Copy className="h-2.5 w-2.5" />}
                        {copiedKey === seg.id ? 'Copied' : 'Copy'}
                      </button>
                    </div>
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
        over OpenStreetMap tiles (MapLibre GL with 360° rotation &amp; 3D tilt). No straight-line or fabricated fallback
        routes are returned, and zero device GPS permissions are ever requested.
      </HonestyNotice>
    </div>
  );
};
