/**
 * Pure geometry & error-formatting helpers for opt-in GPS Live Journey Tracking.
 *
 * IMPORTANT:
 * - Zero mock GPS coordinates and zero fake signal measurements.
 * - GPS provides location only — never actual cellular dBm signal strength.
 */

import { PlannedRoute, RouteSegment } from '../types';

export interface LiveGpsFix {
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  headingDeg: number | null;
  speedMps: number | null;
  timestampMs: number;
}

export interface RouteProgressMetrics {
  nearestSegmentIndex: number;
  nearestSegment: RouteSegment | null;
  offRouteKm: number;
  isOffRoute: boolean;
  distanceCoveredKm: number;
  distanceRemainingKm: number;
  distanceToDestinationKm: number;
  progressPct: number;
}

const EARTH_RADIUS_KM = 6371.0;

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function evaluatePositionOnRoute(
  lat: number,
  lng: number,
  route: PlannedRoute,
): RouteProgressMetrics {
  const pathPts: [number, number][] =
    route.geometry && route.geometry.length >= 2
      ? route.geometry
      : route.segments.map((s) => [s.lat, s.lng]);

  if (pathPts.length === 0) {
    return {
      nearestSegmentIndex: 0,
      nearestSegment: null,
      offRouteKm: 0,
      isOffRoute: false,
      distanceCoveredKm: 0,
      distanceRemainingKm: route.distanceKm,
      distanceToDestinationKm: route.distanceKm,
      progressPct: 0,
    };
  }

  // Build cumulative arc length along the selected road polyline
  const cumKm: number[] = [0];
  for (let i = 1; i < pathPts.length; i++) {
    cumKm.push(cumKm[i - 1] + haversineKm(pathPts[i - 1][0], pathPts[i - 1][1], pathPts[i][0], pathPts[i][1]));
  }
  const totalArc = cumKm[cumKm.length - 1] || 1;

  // Find nearest vertex on the selected road route
  let bestIdx = 0;
  let bestDistKm = Infinity;
  for (let i = 0; i < pathPts.length; i++) {
    const d = haversineKm(lat, lng, pathPts[i][0], pathPts[i][1]);
    if (d < bestDistKm) {
      bestDistKm = d;
      bestIdx = i;
    }
  }

  const ratio = Math.max(0, Math.min(1, cumKm[bestIdx] / totalArc));
  const coveredKm = Number((ratio * route.distanceKm).toFixed(2));
  const remainingKm = Number(Math.max(0, route.distanceKm - coveredKm).toFixed(2));

  // Find nearest route segment checkpoint for honest coverage context
  let nearestSegIdx = 0;
  let nearestSegDist = Infinity;
  route.segments.forEach((seg, idx) => {
    const d = haversineKm(lat, lng, seg.lat, seg.lng);
    if (d < nearestSegDist) {
      nearestSegDist = d;
      nearestSegIdx = idx;
    }
  });

  const destPt =
    route.destinationCoords ||
    (route.segments.length > 0
      ? [route.segments[route.segments.length - 1].lat, route.segments[route.segments.length - 1].lng]
      : pathPts[pathPts.length - 1]);
  const distToDest = Number(haversineKm(lat, lng, destPt[0], destPt[1]).toFixed(2));

  return {
    nearestSegmentIndex: nearestSegIdx,
    nearestSegment: route.segments[nearestSegIdx] || null,
    offRouteKm: Number(bestDistKm.toFixed(2)),
    isOffRoute: bestDistKm > 1.0,
    distanceCoveredKm: coveredKm,
    distanceRemainingKm: remainingKm,
    distanceToDestinationKm: distToDest,
    progressPct: Math.round(ratio * 100),
  };
}

export function formatGeolocationError(err: GeolocationPositionError): string {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return 'Location permission denied. Allow location access for this site in your browser settings, then click Start Journey again.';
    case err.POSITION_UNAVAILABLE:
      return 'GPS location is currently unavailable. Check that device Location Services are enabled and try outdoors.';
    case err.TIMEOUT:
      return 'Timed out waiting for a GPS fix. Move to an area with clearer sky view and try again.';
    default:
      return err.message || 'Unable to retrieve your live GPS location.';
  }
}
