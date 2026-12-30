/**
 * Safe SOS helper utilities for NetBridge AI.
 *
 * - Never invents battery %, coordinates, or delivery receipts.
 * - Uses unique idempotency keys to prevent duplicate SOS alerts across retries.
 * - Isolates offline SOS retry queue per authenticated user ID.
 */

import { CommChannel } from '../types';

export interface QueuedSosPayload {
  localId: string;
  idempotency_key: string;
  event_type: string;
  channel: CommChannel;
  location_label: string;
  location_source: string;
  accuracy_meters: number | null;
  lat: number | null;
  lng: number | null;
  journey_status: string;
  network_status: string;
  battery_pct: number | null;
  message: string;
  recipients: string[];
  has_connectivity: boolean;
  createdAtIso: string;
}

const getQueueKey = (userId: string) => `netbridge_sos_queue_v1_${userId}`;

export function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sos-${crypto.randomUUID()}`;
  }
  return `sos-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function buildMapsUrl(lat: number | null | undefined, lng: number | null | undefined): string | null {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

/** Returns real battery percentage (0-100) ONLY when supported by the browser/platform, else null. */
export async function readBatteryPctIfSupported(): Promise<number | null> {
  try {
    const nav = navigator as unknown as {
      getBattery?: () => Promise<{ level?: number }>;
    };
    if (typeof nav.getBattery !== 'function') return null;
    const bat = await nav.getBattery();
    if (typeof bat.level === 'number' && Number.isFinite(bat.level)) {
      return Math.max(0, Math.min(100, Math.round(bat.level * 100)));
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * One-shot GPS lookup invoked strictly after the user completes the SOS countdown.
 * Returns null gracefully if denied, unavailable, or timed out (never invents coords).
 */
export function requestSosGpsFix(timeoutMs = 4500): Promise<{
  lat: number;
  lng: number;
  accuracyMeters: number | null;
} | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      resolve(null);
      return;
    }
    let settled = false;
    const finish = (val: { lat: number; lng: number; accuracyMeters: number | null } | null) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs + 400);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        window.clearTimeout(timer);
        finish({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracyMeters: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
        });
      },
      () => {
        window.clearTimeout(timer);
        finish(null);
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 15000 },
    );
  });
}

export function loadSosQueue(userId: string): QueuedSosPayload[] {
  try {
    const raw = localStorage.getItem(getQueueKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedSosPayload[]) : [];
  } catch {
    return [];
  }
}

export function saveSosQueue(userId: string, queue: QueuedSosPayload[]): void {
  try {
    localStorage.setItem(getQueueKey(userId), JSON.stringify(queue));
  } catch {
    // Ignore storage quota errors
  }
}
