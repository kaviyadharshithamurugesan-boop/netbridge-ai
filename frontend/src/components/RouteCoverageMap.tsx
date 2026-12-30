import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Compass,
  Layers,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  WifiOff,
} from 'lucide-react';
import { SIGNAL_META } from '../data/mockData';
import { OperatorName, PlannedRoute, RouteSegment, SignalQuality } from '../types';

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

const OSM_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '&copy; OpenStreetMap contributors · NetBridge AI (GPS-Free)',
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: 'osm-tiles',
      type: 'raster',
      source: 'osm',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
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

/** Generate a true geodesic approximate circle polygon (in GeoJSON [lng, lat]) for GPS-free cell area ring. */
function makeApproxCircleGeoJson(
  lat: number,
  lng: number,
  radiusMeters: number,
  steps = 48,
): GeoJSON.Feature<GeoJSON.Polygon> {
  const coords: [number, number][] = [];
  const earthRadius = 6371000;
  const latRad = (lat * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const dLat = (radiusMeters * Math.sin(angle)) / earthRadius;
    const dLng = (radiusMeters * Math.cos(angle)) / (earthRadius * Math.max(0.01, Math.cos(latRad)));
    coords.push([lng + (dLng * 180) / Math.PI, lat + (dLat * 180) / Math.PI]);
  }
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [coords] },
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildOverlayGeoJson(
  route: PlannedRoute,
  activeSegmentIndex: number,
  selectedOperator: OperatorName | 'Best',
  showAiEstimate: boolean,
) {
  const lineFeatures: GeoJSON.Feature<GeoJSON.LineString>[] = [];
  const markerFeatures: GeoJSON.Feature<GeoJSON.Point>[] = [];
  const bounds = new maplibregl.LngLatBounds();
  let hasBounds = false;

  if (route.geometry && route.geometry.length >= 2) {
    for (const [lat, lng] of route.geometry) {
      bounds.extend([lng, lat]);
      hasBounds = true;
    }
  }

  let activeCircle: GeoJSON.FeatureCollection<GeoJSON.Polygon> = {
    type: 'FeatureCollection',
    features: [],
  };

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
      bounds.extend([seg.lng, seg.lat]);
      hasBounds = true;
    }

    const lineStyle = isEstimated ? 'dashed' : isNoSig ? 'nosig' : isUnknown ? 'unknown' : 'solid';
    if (seg.geometry && seg.geometry.length >= 2) {
      lineFeatures.push({
        type: 'Feature',
        properties: { idx, color, lineStyle },
        geometry: {
          type: 'LineString',
          coordinates: seg.geometry.map(([lat, lng]) => [lng, lat]),
        },
      });
    } else if (idx < route.segments.length - 1) {
      const next = route.segments[idx + 1];
      lineFeatures.push({
        type: 'Feature',
        properties: { idx, color, lineStyle },
        geometry: {
          type: 'LineString',
          coordinates: [
            [seg.lng, seg.lat],
            [next.lng, next.lat],
          ],
        },
      });
    }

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

    const isActive = idx === activeSegmentIndex;
    markerFeatures.push({
      type: 'Feature',
      properties: {
        idx,
        color,
        radius: isActive ? 9 : isNoSig ? 7.5 : 6,
        strokeWidth: isActive ? 3 : 2,
        opacity: isEstimated || isUnknown ? 0.88 : 1,
        name: seg.name,
        readingText,
        confText,
      },
      geometry: { type: 'Point', coordinates: [seg.lng, seg.lat] },
    });

    if (isActive) {
      activeCircle = {
        type: 'FeatureCollection',
        features: [makeApproxCircleGeoJson(seg.lat, seg.lng, isNoSig ? 1200 : 420)],
      };
      activeCircle.features[0].properties = {
        color: isNoSig ? '#D96B52' : isUnknown ? '#7D8B80' : '#3E7B78',
        fillColor: isNoSig ? '#D96B52' : isUnknown ? '#7D8B80' : '#7A9E7E',
      };
    }
  });

  return {
    lines: { type: 'FeatureCollection' as const, features: lineFeatures },
    markers: { type: 'FeatureCollection' as const, features: markerFeatures },
    activeCircle,
    bounds: hasBounds ? bounds : null,
  };
}

export interface MapPinPoint {
  lat: number;
  lng: number;
  label?: string;
}

export interface LiveLocationPin {
  lat: number;
  lng: number;
  accuracyMeters?: number | null;
  headingDeg?: number | null;
}

interface RouteCoverageMapProps {
  route: PlannedRoute;
  activeSegmentIndex?: number;
  selectedOperator?: OperatorName | 'Best';
  showAiEstimate?: boolean;
  startPin?: MapPinPoint | null;
  endPin?: MapPinPoint | null;
  liveLocationPin?: LiveLocationPin | null;
  pickMode?: 'none' | 'start' | 'end';
  height?: string;
  onSelectSegment?: (idx: number) => void;
  onMapPick?: (lat: number, lng: number, target: 'start' | 'end') => void;
}

function makeLiveGpsElement(): HTMLDivElement {
  const outer = document.createElement('div');
  outer.title = 'Your Live GPS Location';
  outer.style.width = '22px';
  outer.style.height = '22px';
  outer.style.borderRadius = '9999px';
  outer.style.background = 'rgba(37, 99, 235, 0.22)';
  outer.style.display = 'flex';
  outer.style.alignItems = 'center';
  outer.style.justifyContent = 'center';
  const dot = document.createElement('div');
  dot.style.width = '12px';
  dot.style.height = '12px';
  dot.style.borderRadius = '9999px';
  dot.style.background = '#2563EB';
  dot.style.border = '2.5px solid #FFFFFF';
  dot.style.boxShadow = '0 2px 8px rgba(37, 99, 235, 0.55)';
  outer.appendChild(dot);
  return outer;
}

function makePinElement(letter: 'A' | 'B', bg: string, title?: string): HTMLDivElement {
  const el = document.createElement('div');
  el.textContent = letter;
  el.title = title || (letter === 'A' ? 'Start (A)' : 'Destination (B)');
  el.style.width = '28px';
  el.style.height = '28px';
  el.style.borderRadius = '9999px';
  el.style.background = bg;
  el.style.color = '#ffffff';
  el.style.border = '2.5px solid #ffffff';
  el.style.boxShadow = '0 3px 10px rgba(35, 51, 44, 0.35)';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.fontFamily = 'Plus Jakarta Sans, sans-serif';
  el.style.fontSize = '12px';
  el.style.fontWeight = '800';
  el.style.cursor = 'pointer';
  return el;
}

/**
 * Interactive OpenStreetMap coverage overlay map powered by MapLibre GL JS.
 * Supports true WebGL smooth zoom, free pan, 360-degree rotation, and 3D tilt (pitch)
 * while keeping route geometry, signal segments, markers, and tooltips aligned.
 * Includes an automatic Offline Schematic fallback when tiles/WebGL are unavailable.
 */
export const RouteCoverageMap: React.FC<RouteCoverageMapProps> = ({
  route,
  activeSegmentIndex = 0,
  selectedOperator = 'Best',
  showAiEstimate = false,
  startPin = null,
  endPin = null,
  liveLocationPin = null,
  pickMode = 'none',
  height = '340px',
  onSelectSegment,
  onMapPick,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const startMarkerRef = useRef<maplibregl.Marker | null>(null);
  const endMarkerRef = useRef<maplibregl.Marker | null>(null);
  const liveMarkerRef = useRef<maplibregl.Marker | null>(null);
  const styleReadyRef = useRef(false);
  const lastFittedRouteIdRef = useRef<string | null>(null);
  const lastBoundsRef = useRef<maplibregl.LngLatBounds | null>(null);
  const onSelectSegmentRef = useRef(onSelectSegment);
  onSelectSegmentRef.current = onSelectSegment;
  const pickModeRef = useRef(pickMode);
  pickModeRef.current = pickMode;
  const onMapPickRef = useRef(onMapPick);
  onMapPickRef.current = onMapPick;

  const [schematicMode, setSchematicMode] = useState(false);
  const [bearingDeg, setBearingDeg] = useState(0);
  const [pitchDeg, setPitchDeg] = useState(0);

  const syncOverlay = useCallback(
    (map: maplibregl.Map) => {
      if (!styleReadyRef.current) return;
      const data = buildOverlayGeoJson(route, activeSegmentIndex, selectedOperator, showAiEstimate);
      lastBoundsRef.current = data.bounds;

      const linesSrc = map.getSource('route-segments') as maplibregl.GeoJSONSource | undefined;
      const markersSrc = map.getSource('route-markers') as maplibregl.GeoJSONSource | undefined;
      const circleSrc = map.getSource('active-cell-area') as maplibregl.GeoJSONSource | undefined;

      linesSrc?.setData(data.lines);
      markersSrc?.setData(data.markers);
      circleSrc?.setData(data.activeCircle);

      // Fit bounds + reset orientation ONLY when the user selects a different route.
      // Manual drag, zoom, rotate, tilt, AI Estimate toggle, or operator filter NEVER snap back.
      if (data.bounds && lastFittedRouteIdRef.current !== route.id) {
        map.fitBounds(data.bounds, {
          padding: 44,
          bearing: 0,
          pitch: 0,
          duration: 450,
          maxZoom: 15,
        });
        lastFittedRouteIdRef.current = route.id;
      }
    },
    [route, activeSegmentIndex, selectedOperator, showAiEstimate],
  );

  // Initialize MapLibre GL map instance once (when not in schematicMode)
  useEffect(() => {
    if (schematicMode || !containerRef.current || mapRef.current) return;

    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: OSM_STYLE,
        center: [route.segments[0]?.lng ?? 77.3, route.segments[0]?.lat ?? 11.18],
        zoom: 9,
        maxPitch: 65,
        dragPan: true,
        scrollZoom: true,
        dragRotate: true,
        pitchWithRotate: true,
        touchZoomRotate: true,
        touchPitch: true,
        doubleClickZoom: true,
        keyboard: true,
        cooperativeGestures: false,
      });
    } catch {
      setSchematicMode(true);
      return;
    }

    mapRef.current = map;
    styleReadyRef.current = false;
    lastFittedRouteIdRef.current = null;

    const popup = new maplibregl.Popup({
      closeButton: false,
      closeOnClick: false,
      offset: 12,
      maxWidth: '280px',
    });
    popupRef.current = popup;

    const updateOrientationState = () => {
      const b = ((Math.round(map.getBearing()) % 360) + 360) % 360;
      setBearingDeg(b);
      setPitchDeg(Math.round(map.getPitch()));
    };
    map.on('rotate', updateOrientationState);
    map.on('pitch', updateOrientationState);

    map.on('load', () => {
      const initial = buildOverlayGeoJson(route, activeSegmentIndex, selectedOperator, showAiEstimate);
      lastBoundsRef.current = initial.bounds;

      map.addSource('active-cell-area', { type: 'geojson', data: initial.activeCircle });
      map.addLayer({
        id: 'active-cell-fill',
        type: 'fill',
        source: 'active-cell-area',
        paint: {
          'fill-color': ['coalesce', ['get', 'fillColor'], '#7A9E7E'],
          'fill-opacity': 0.16,
        },
      });
      map.addLayer({
        id: 'active-cell-outline',
        type: 'line',
        source: 'active-cell-area',
        paint: {
          'line-color': ['coalesce', ['get', 'color'], '#3E7B78'],
          'line-width': 1.5,
          'line-dasharray': [3, 3],
        },
      });

      map.addSource('route-segments', { type: 'geojson', data: initial.lines });
      map.addLayer({
        id: 'route-lines-solid',
        type: 'line',
        source: 'route-segments',
        filter: ['==', ['get', 'lineStyle'], 'solid'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 6,
          'line-opacity': 0.92,
        },
      });
      map.addLayer({
        id: 'route-lines-dashed',
        type: 'line',
        source: 'route-segments',
        filter: ['==', ['get', 'lineStyle'], 'dashed'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 5,
          'line-opacity': 0.78,
          'line-dasharray': [2.2, 1.8],
        },
      });
      map.addLayer({
        id: 'route-lines-nosig',
        type: 'line',
        source: 'route-segments',
        filter: ['==', ['get', 'lineStyle'], 'nosig'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 7.5,
          'line-opacity': 0.92,
          'line-dasharray': [2.4, 2],
        },
      });
      map.addLayer({
        id: 'route-lines-unknown',
        type: 'line',
        source: 'route-segments',
        filter: ['==', ['get', 'lineStyle'], 'unknown'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 5,
          'line-opacity': 0.78,
          'line-dasharray': [1, 2],
        },
      });

      map.addSource('route-markers', { type: 'geojson', data: initial.markers });
      map.addLayer({
        id: 'route-markers-layer',
        type: 'circle',
        source: 'route-markers',
        paint: {
          'circle-radius': ['get', 'radius'],
          'circle-color': ['get', 'color'],
          'circle-opacity': ['get', 'opacity'],
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': ['get', 'strokeWidth'],
          'circle-pitch-alignment': 'viewport',
        },
      });

      map.on('mouseenter', 'route-markers-layer', (e: maplibregl.MapLayerMouseEvent) => {
        map.getCanvas().style.cursor = 'pointer';
        const feat = e.features?.[0];
        if (!feat || feat.geometry.type !== 'Point') return;
        const p = feat.properties || {};
        popup
          .setLngLat(feat.geometry.coordinates as [number, number])
          .setHTML(
            `<div style="font-family:sans-serif;font-size:12px;line-height:1.35;">
              <strong>${escapeHtml(String(p.name || ''))}</strong><br/>
              ${escapeHtml(String(p.readingText || ''))}<br/>
              <span style="color:#666">${escapeHtml(String(p.confText || ''))}</span>
            </div>`,
          )
          .addTo(map);
      });
      map.on('mouseleave', 'route-markers-layer', () => {
        map.getCanvas().style.cursor = '';
        popup.remove();
      });
      map.on('click', (e: maplibregl.MapMouseEvent) => {
        if (pickModeRef.current !== 'none' && onMapPickRef.current) {
          onMapPickRef.current(
            Number(e.lngLat.lat.toFixed(6)),
            Number(e.lngLat.lng.toFixed(6)),
            pickModeRef.current,
          );
        }
      });

      map.on('click', 'route-markers-layer', (e: maplibregl.MapLayerMouseEvent) => {
        if (pickModeRef.current !== 'none') return;
        const feat = e.features?.[0];
        const idx = Number(feat?.properties?.idx);
        if (Number.isFinite(idx) && onSelectSegmentRef.current) {
          onSelectSegmentRef.current(idx);
        }
      });

      map.addSource('live-gps-accuracy', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'live-gps-accuracy-fill',
        type: 'fill',
        source: 'live-gps-accuracy',
        paint: {
          'fill-color': '#2563EB',
          'fill-opacity': 0.12,
        },
      });
      map.addLayer({
        id: 'live-gps-accuracy-outline',
        type: 'line',
        source: 'live-gps-accuracy',
        paint: {
          'line-color': '#2563EB',
          'line-width': 1.25,
          'line-opacity': 0.45,
        },
      });

      styleReadyRef.current = true;
      if (initial.bounds) {
        map.fitBounds(initial.bounds, {
          padding: 44,
          bearing: 0,
          pitch: 0,
          duration: 0,
          maxZoom: 15,
        });
        lastFittedRouteIdRef.current = route.id;
      }
      updateOrientationState();
    });

    return () => {
      startMarkerRef.current?.remove();
      startMarkerRef.current = null;
      endMarkerRef.current?.remove();
      endMarkerRef.current = null;
      liveMarkerRef.current?.remove();
      liveMarkerRef.current = null;
      popup.remove();
      map.remove();
      mapRef.current = null;
      styleReadyRef.current = false;
      popupRef.current = null;
    };
    // Intentionally initialize once per mount / schematic toggle; route updates go through syncOverlay below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schematicMode]);

  useEffect(() => {
    if (schematicMode || !mapRef.current) return;
    syncOverlay(mapRef.current);
  }, [schematicMode, syncOverlay]);

  // Sync distinct Start (A) and Destination (B) pins cleanly without disturbing pan/zoom/rotate/tilt
  useEffect(() => {
    const map = mapRef.current;
    if (schematicMode || !map) return;

    const effStart: MapPinPoint | null =
      startPin ||
      (route.originCoords
        ? { lat: route.originCoords[0], lng: route.originCoords[1], label: `Start (A): ${route.origin}` }
        : route.segments[0]
          ? { lat: route.segments[0].lat, lng: route.segments[0].lng, label: `Start (A): ${route.origin}` }
          : null);
    const lastSeg = route.segments[route.segments.length - 1];
    const effEnd: MapPinPoint | null =
      endPin ||
      (route.destinationCoords
        ? { lat: route.destinationCoords[0], lng: route.destinationCoords[1], label: `Destination (B): ${route.destination}` }
        : lastSeg
          ? { lat: lastSeg.lat, lng: lastSeg.lng, label: `Destination (B): ${route.destination}` }
          : null);

    if (effStart) {
      if (!startMarkerRef.current) {
        startMarkerRef.current = new maplibregl.Marker({
          element: makePinElement('A', '#2E6A4E', effStart.label),
          anchor: 'center',
        })
          .setLngLat([effStart.lng, effStart.lat])
          .addTo(map);
      } else {
        startMarkerRef.current.setLngLat([effStart.lng, effStart.lat]);
        startMarkerRef.current.getElement().title = effStart.label || 'Start (A)';
      }
    } else {
      startMarkerRef.current?.remove();
      startMarkerRef.current = null;
    }

    if (effEnd) {
      if (!endMarkerRef.current) {
        endMarkerRef.current = new maplibregl.Marker({
          element: makePinElement('B', '#B84B34', effEnd.label),
          anchor: 'center',
        })
          .setLngLat([effEnd.lng, effEnd.lat])
          .addTo(map);
      } else {
        endMarkerRef.current.setLngLat([effEnd.lng, effEnd.lat]);
        endMarkerRef.current.getElement().title = effEnd.label || 'Destination (B)';
      }
    } else {
      endMarkerRef.current?.remove();
      endMarkerRef.current = null;
    }
  }, [schematicMode, startPin, endPin, route]);

  // Update crosshair cursor while picking Start (A) or Destination (B) on map
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getCanvas().style.cursor = pickMode !== 'none' ? 'crosshair' : '';
  }, [pickMode, schematicMode]);

  // Sync live opt-in GPS position marker + accuracy circle without disturbing user pan/zoom/rotate/tilt
  useEffect(() => {
    const map = mapRef.current;
    if (schematicMode || !map) return;

    const accSrc = map.getSource('live-gps-accuracy') as maplibregl.GeoJSONSource | undefined;
    if (!liveLocationPin) {
      liveMarkerRef.current?.remove();
      liveMarkerRef.current = null;
      accSrc?.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    if (!liveMarkerRef.current) {
      liveMarkerRef.current = new maplibregl.Marker({
        element: makeLiveGpsElement(),
        anchor: 'center',
      })
        .setLngLat([liveLocationPin.lng, liveLocationPin.lat])
        .addTo(map);
    } else {
      liveMarkerRef.current.setLngLat([liveLocationPin.lng, liveLocationPin.lat]);
    }

    const accM = liveLocationPin.accuracyMeters;
    if (accSrc && typeof accM === 'number' && Number.isFinite(accM) && accM > 0) {
      accSrc.setData({
        type: 'FeatureCollection',
        features: [makeApproxCircleGeoJson(liveLocationPin.lat, liveLocationPin.lng, Math.max(12, accM))],
      });
    } else {
      accSrc?.setData({ type: 'FeatureCollection', features: [] });
    }
  }, [schematicMode, liveLocationPin]);

  const zoomIn = () => mapRef.current?.zoomIn({ duration: 220 });
  const zoomOut = () => mapRef.current?.zoomOut({ duration: 220 });
  const rotateLeft = () => {
    const map = mapRef.current;
    if (map) map.easeTo({ bearing: map.getBearing() - 45, duration: 280 });
  };
  const rotateRight = () => {
    const map = mapRef.current;
    if (map) map.easeTo({ bearing: map.getBearing() + 45, duration: 280 });
  };
  const toggleTilt = () => {
    const map = mapRef.current;
    if (map) map.easeTo({ pitch: map.getPitch() > 20 ? 0 : 50, duration: 320 });
  };
  const resetOrientation = () => {
    const map = mapRef.current;
    if (map) map.easeTo({ bearing: 0, pitch: 0, duration: 300 });
  };
  const fitToRoute = () => {
    const map = mapRef.current;
    const bounds = lastBoundsRef.current;
    if (map && bounds) {
      map.fitBounds(bounds, {
        padding: 44,
        // Preserve user's chosen map orientation when fitting!
        bearing: map.getBearing(),
        pitch: map.getPitch(),
        duration: 380,
        maxZoom: 15,
      });
    }
  };

  const controlBtnCls =
    'inline-flex h-7 items-center gap-1 rounded-full border border-sage-400/30 bg-white/95 px-2 text-[10px] font-semibold text-ink shadow-sm transition hover:bg-sage-50';

  return (
    <div className="relative overflow-hidden rounded-2xl border border-sage-400/25 bg-[#E8F1E7]">
      {/* Left compact zoom & orientation readout */}
      {!schematicMode && (
        <div className="absolute left-3 top-3 z-[400] flex flex-col gap-1.5">
          <div className="flex flex-col overflow-hidden rounded-full border border-sage-400/30 bg-white/95 shadow-sm">
            <button
              type="button"
              onClick={zoomIn}
              title="Zoom in"
              aria-label="Zoom in"
              className="flex h-7 w-7 items-center justify-center border-b border-sage-400/20 text-ink transition hover:bg-sage-50"
            >
              <Plus className="h-3.5 w-3.5 text-teal-muted" />
            </button>
            <button
              type="button"
              onClick={zoomOut}
              title="Zoom out"
              aria-label="Zoom out"
              className="flex h-7 w-7 items-center justify-center text-ink transition hover:bg-sage-50"
            >
              <Minus className="h-3.5 w-3.5 text-teal-muted" />
            </button>
          </div>
          {(bearingDeg !== 0 || pitchDeg !== 0) && (
            <span className="rounded-full border border-sage-400/25 bg-white/90 px-2 py-0.5 text-center text-[9px] font-bold text-teal-deep shadow-sm">
              {bearingDeg}°{pitchDeg > 0 ? ` · ${pitchDeg}° 3D` : ''}
            </span>
          )}
        </div>
      )}

      {/* Top-right compact rotate / tilt / reset / fit / offline controls */}
      <div className="absolute right-3 top-3 z-[400] flex max-w-[82%] flex-wrap items-center justify-end gap-1.5">
        {!schematicMode && (
          <>
            <button
              type="button"
              onClick={rotateLeft}
              title="Rotate left 45°"
              aria-label="Rotate left"
              className={controlBtnCls}
            >
              <RotateCcw className="h-3 w-3 text-teal-muted" />
            </button>
            <button
              type="button"
              onClick={rotateRight}
              title="Rotate right 45°"
              aria-label="Rotate right"
              className={controlBtnCls}
            >
              <RotateCw className="h-3 w-3 text-teal-muted" />
            </button>
            <button
              type="button"
              onClick={toggleTilt}
              title="Toggle 3D tilt view"
              className={`${controlBtnCls} ${pitchDeg > 20 ? '!border-teal-muted/50 !bg-sage-100 text-teal-deep' : ''}`}
            >
              {pitchDeg > 20 ? '2D' : '3D'}
            </button>
            <button
              type="button"
              onClick={resetOrientation}
              title="Reset North & flat view"
              aria-label="Reset orientation"
              className={controlBtnCls}
            >
              <Compass
                className="h-3 w-3 text-teal-muted transition-transform"
                style={{ transform: `rotate(${-bearingDeg}deg)` }}
              />
              Reset
            </button>
            <button
              type="button"
              onClick={fitToRoute}
              title="Re-center on full route"
              className={controlBtnCls}
            >
              <Maximize2 className="h-3 w-3 text-teal-muted" />
              Fit Route
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            lastFittedRouteIdRef.current = null;
            setBearingDeg(0);
            setPitchDeg(0);
            setSchematicMode((v) => !v);
          }}
          className={controlBtnCls}
        >
          {schematicMode ? <Layers className="h-3 w-3 text-teal-muted" /> : <WifiOff className="h-3 w-3 text-teal-muted" />}
          {schematicMode ? 'Map View' : 'Offline'}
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
        <div className="relative">
          {pickMode !== 'none' && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 z-[400] -translate-x-1/2 rounded-full border border-teal-muted/40 bg-white/95 px-3.5 py-1.5 text-[11px] font-bold text-teal-deep shadow-md">
              {pickMode === 'start'
                ? 'Click anywhere on the map to place Start (A) pin'
                : 'Click anywhere on the map to place Destination (B) pin'}
            </div>
          )}
          <div ref={containerRef} style={{ height, width: '100%' }} />
        </div>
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
            ? 'Dashed line = AI Estimated · Right-drag or two-finger to rotate/tilt'
            : 'Right-drag or two-finger to rotate/tilt · Dashed circle = approx. cell area'}
        </span>
      </div>
    </div>
  );
};
