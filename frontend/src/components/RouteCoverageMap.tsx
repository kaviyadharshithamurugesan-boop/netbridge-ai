import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, Maximize2, WifiOff } from 'lucide-react';
import { SIGNAL_META } from '../data/mockData';
import { OperatorName, PlannedRoute, RouteSegment, SignalQuality } from '../types';

const ESTIMATE_RANK: Record<SignalQuality, number> = {
  excellent: 3,
  moderate: 2,
  weak: 1,
  no_signal: 0,
  insufficient_data: -1,
};

function getSegmentModelEstimate(seg: RouteSegment, selectedOperator: OperatorName | 'Best') {
  if (selectedOperator !== 'Best') {
    return seg.operatorScores[selectedOperator]?.modelEstimate || null;
  }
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

interface RouteCoverageMapProps {
  route: PlannedRoute;
  activeSegmentIndex?: number;
  selectedOperator?: OperatorName | 'Best';
  showAiEstimate?: boolean;
  height?: string;
  onSelectSegment?: (idx: number) => void;
}

/**
 * Interactive OpenStreetMap (Leaflet) coverage overlay map.
 * Displays colour-coded predicted/measured route segments, dead-zone markers,
 * and an approximate cell-tower circle (NO GPS!). Includes a clean offline
 * schematic mode if tile servers are unreachable.
 */
export const RouteCoverageMap: React.FC<RouteCoverageMapProps> = ({
  route,
  activeSegmentIndex = 0,
  selectedOperator = 'Best',
  showAiEstimate = false,
  height = '340px',
  onSelectSegment,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const lastFittedRouteIdRef = useRef<string | null>(null);
  const lastBoundsRef = useRef<L.LatLngBounds | null>(null);
  const onSelectSegmentRef = useRef(onSelectSegment);
  onSelectSegmentRef.current = onSelectSegment;
  const [schematicMode, setSchematicMode] = useState(false);

  const fitToRoute = () => {
    if (mapRef.current && lastBoundsRef.current && lastBoundsRef.current.isValid()) {
      mapRef.current.fitBounds(lastBoundsRef.current, { padding: [36, 36] });
    }
  };

  useEffect(() => {
    if (schematicMode || !containerRef.current) return;
    if (!mapRef.current) {
      mapRef.current = L.map(containerRef.current, {
        dragging: true,
        touchZoom: true,
        doubleClickZoom: true,
        boxZoom: true,
        keyboard: true,
        zoomControl: true,
        scrollWheelZoom: true,
      });
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors · NetBridge AI (GPS-Free)',
        maxZoom: 18,
      }).addTo(mapRef.current);
      layerGroupRef.current = L.layerGroup().addTo(mapRef.current);
      lastFittedRouteIdRef.current = null;
    }

    const map = mapRef.current;
    const group = layerGroupRef.current!;
    group.clearLayers();

    const coords: L.LatLngExpression[] = [];
    if (route.geometry && route.geometry.length >= 2) {
      for (const [lat, lng] of route.geometry) {
        coords.push([lat, lng]);
      }
    }

    route.segments.forEach((seg, idx) => {
      const opEntry = selectedOperator === 'Best' ? null : seg.operatorScores[selectedOperator];
      const baseQuality = opEntry ? opEntry.quality : seg.quality;
      const aiEstimate =
        showAiEstimate && baseQuality === 'insufficient_data'
          ? getSegmentModelEstimate(seg, selectedOperator)
          : null;
      const isEstimated = Boolean(aiEstimate);
      const q: SignalQuality = aiEstimate ? aiEstimate.quality : baseQuality;
      const color = SIGNAL_META[q].color;
      const isNoSig = q === 'no_signal';
      const isUnknown = q === 'insufficient_data';
      if (!(route.geometry && route.geometry.length >= 2)) {
        coords.push([seg.lat, seg.lng]);
      }

      const lineStyle: L.PolylineOptions = isEstimated
        ? {
            color,
            weight: 5,
            opacity: 0.72,
            dashArray: '8 6',
          }
        : {
            color,
            weight: isNoSig ? 8 : isUnknown ? 5 : 6,
            opacity: isUnknown ? 0.78 : 0.92,
            dashArray: isNoSig ? '10 8' : isUnknown ? '4 8' : undefined,
          };

      if (seg.geometry && seg.geometry.length >= 2) {
        L.polyline(seg.geometry, lineStyle).addTo(group);
      } else if (idx < route.segments.length - 1) {
        const next = route.segments[idx + 1];
        L.polyline(
          [
            [seg.lat, seg.lng],
            [next.lat, next.lng],
          ],
          lineStyle,
        ).addTo(group);
      }

      const isActive = idx === activeSegmentIndex;
      const marker = L.circleMarker([seg.lat, seg.lng], {
        radius: isActive ? 10 : isNoSig ? 8 : 6,
        color: '#ffffff',
        weight: isActive ? 3 : 2,
        fillColor: color,
        fillOpacity: isEstimated ? 0.85 : isUnknown ? 0.85 : 1,
      }).addTo(group);

      const dbmVal = aiEstimate ? aiEstimate.dbm : opEntry ? opEntry.dbm : seg.signalDbm;
      const techVal = aiEstimate ? aiEstimate.tech : opEntry ? opEntry.tech : seg.tech;
      const srcVal = (opEntry && opEntry.source) || seg.source;
      const confVal = opEntry && typeof opEntry.confidence === 'number' ? opEntry.confidence : seg.confidence;
      const nVal = opEntry && typeof opEntry.sampleCount === 'number' ? opEntry.sampleCount : seg.sampleCount;
      const readingText = isEstimated
        ? `AI Estimated (Not Measured) — ${techVal} · ${SIGNAL_META[q].label}${dbmVal != null ? ` (${dbmVal} dBm)` : ''}`
        : q === 'insufficient_data'
          ? 'No verified readings yet'
          : `${techVal} · ${SIGNAL_META[q].label}${dbmVal != null ? ` (${dbmVal} dBm)` : ''}`;
      const confText = isEstimated
        ? 'Demo model hint only · Not a real measurement'
        : q === 'insufficient_data'
          ? srcVal
          : `${srcVal}${nVal != null ? ` · n=${nVal}` : ''} · Conf ${Math.round(confVal * 100)}%`;

      marker.bindTooltip(
        `<div style="font-family:sans-serif;font-size:12px;">
          <strong>${seg.name}</strong><br/>
          ${readingText}<br/>
          <span style="color:#666">${confText}</span>
        </div>`,
        { direction: 'top', offset: [0, -6] },
      );

      marker.on('click', () => {
        if (onSelectSegmentRef.current) onSelectSegmentRef.current(idx);
      });

      // Approximate cell-tower radius ring for the active segment (GPS-free visual honesty)
      if (isActive) {
        L.circle([seg.lat, seg.lng], {
          radius: isNoSig ? 1200 : 420,
          color: isNoSig ? '#D96B52' : isUnknown ? '#7D8B80' : '#3E7B78',
          fillColor: isNoSig ? '#D96B52' : isUnknown ? '#7D8B80' : '#7A9E7E',
          fillOpacity: 0.16,
          weight: 1.5,
          dashArray: '5 5',
        }).addTo(group);
      }
    });

    if (coords.length > 0) {
      const bounds = L.latLngBounds(coords);
      lastBoundsRef.current = bounds;
      // Only fit bounds when the ROUTE itself changes so user panning/zooming never snaps back!
      const routeKey = `${route.id}:${coords.length}`;
      if (lastFittedRouteIdRef.current !== routeKey) {
        map.fitBounds(bounds, { padding: [36, 36] });
        lastFittedRouteIdRef.current = routeKey;
      }
    }

    return () => {
      // Keep instance alive across prop updates; cleanup on unmount below
    };
  }, [route, activeSegmentIndex, selectedOperator, showAiEstimate, schematicMode]);

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-sage-400/25 bg-[#E8F1E7]">
      {/* Map controls */}
      <div className="absolute right-3 top-3 z-[400] flex items-center gap-2">
        {!schematicMode && (
          <button
            type="button"
            onClick={fitToRoute}
            title="Re-center on full route"
            className="inline-flex items-center gap-1.5 rounded-full border border-sage-400/30 bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-ink shadow-sm transition hover:bg-sage-50"
          >
            <Maximize2 className="h-3.5 w-3.5 text-teal-muted" />
            Fit Route
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (mapRef.current) {
              mapRef.current.remove();
              mapRef.current = null;
            }
            lastFittedRouteIdRef.current = null;
            setSchematicMode((v) => !v);
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-sage-400/30 bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-ink shadow-sm transition hover:bg-sage-50"
        >
          {schematicMode ? <Layers className="h-3.5 w-3.5 text-teal-muted" /> : <WifiOff className="h-3.5 w-3.5 text-teal-muted" />}
          {schematicMode ? 'OpenStreetMap View' : 'Offline Schematic'}
        </button>
      </div>

      {schematicMode ? (
        <div style={{ height }} className="flex flex-col justify-center bg-gradient-to-br from-[#EAF3EA] via-[#F5F2E6] to-[#DCECE0] p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-teal-muted">Cached Offline Route Map</p>
              <p className="font-display text-lg font-semibold text-ink">{route.name}</p>
            </div>
            <span className="rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-semibold text-ink-soft">
              No tiles required
            </span>
          </div>
          <svg viewBox="0 0 640 160" className="h-44 w-full">
            <path
              d="M36 120 Q150 40 260 92 T470 72 T604 44"
              fill="none"
              stroke="#D8E5D7"
              strokeWidth="16"
              strokeLinecap="round"
            />
            {route.segments.map((seg, i) => {
              const x = 36 + (i / Math.max(1, route.segments.length - 1)) * 568;
              const y = 118 - (seg.elevationM / 2400) * 78;
              const next = route.segments[i + 1];
              const baseQ =
                selectedOperator === 'Best' ? seg.quality : seg.operatorScores[selectedOperator].quality;
              const est =
                showAiEstimate && baseQ === 'insufficient_data'
                  ? getSegmentModelEstimate(seg, selectedOperator)
                  : null;
              const q: SignalQuality = est ? est.quality : baseQ;
              const isAct = i === activeSegmentIndex;
              return (
                <g key={seg.id} className="cursor-pointer" onClick={() => onSelectSegment?.(i)}>
                  {next && (
                    <line
                      x1={x}
                      y1={y}
                      x2={36 + ((i + 1) / Math.max(1, route.segments.length - 1)) * 568}
                      y2={118 - (next.elevationM / 2400) * 78}
                      stroke={SIGNAL_META[q].color}
                      strokeWidth="6"
                      strokeDasharray={est || q === 'no_signal' ? '8 6' : q === 'insufficient_data' ? '4 8' : undefined}
                      strokeLinecap="round"
                    />
                  )}
                  {isAct && (
                    <circle cx={x} cy={y} r="17" fill={SIGNAL_META[q].color} opacity="0.2" />
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r={isAct ? 9 : 6.5}
                    fill={SIGNAL_META[q].color}
                    stroke="#FFFFFF"
                    strokeWidth="2.5"
                  />
                  <text
                    x={x}
                    y={y + 24}
                    textAnchor="middle"
                    fontSize="9.5"
                    fontWeight="600"
                    fill="#35503A"
                  >
                    {seg.startKm} km
                  </text>
                </g>
              );
            })}
          </svg>
          <p className="mt-2 text-xs text-ink-soft">
            Elevation-aware offline route profile. Click any checkpoint dot to inspect coverage details.
          </p>
        </div>
      ) : (
        <div ref={containerRef} style={{ height, width: '100%', cursor: 'grab' }} />
      )}

      {/* Legend strip */}
      <div className="flex flex-wrap items-center gap-3 border-t border-sage-400/20 bg-white/90 px-4 py-2 text-[11px] font-medium text-ink-soft">
        {(['excellent', 'moderate', 'weak', 'no_signal', 'insufficient_data'] as const).map((q) => (
          <span key={q} className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{
                backgroundColor: SIGNAL_META[q].color,
                border: q === 'insufficient_data' ? '1px dashed #4F5D52' : undefined,
              }}
            />
            {SIGNAL_META[q].label}
          </span>
        ))}
        <span className="ml-auto text-[10px] text-ink-muted">
          {showAiEstimate
            ? 'Dashed line = AI Estimated (not measured) · Dashed circle = approx. cell area (no GPS)'
            : 'Dashed circle = approx. cell area (no GPS)'}
        </span>
      </div>
    </div>
  );
};
