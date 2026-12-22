/**
 * GPS-Free Positioning & Native Android Integration Interfaces.
 *
 * IMPORTANT:
 * - NetBridge AI MUST NOT use GPS (`navigator.geolocation` is intentionally never called).
 * - Browser web applications cannot directly access Android TelephonyManager,
 *   CellInfo APIs, SIM switching, or native background SMS permissions.
 * - These interfaces define the clean boundary where a Kotlin/Android WebView
 *   or Capacitor native plugin plugs in real hardware telemetry when packaged.
 */

export interface ApproxLocationEstimate {
  label: string;
  source: 'cell_tower_estimate' | 'network_based_service' | 'cached_route_checkpoint' | 'user_confirmed_checkpoint';
  accuracyMeters: number | null;
  approxLat: number;
  approxLng: number;
  cellId: string;
  updatedAtIso: string;
  limitationNote: string;
}

export interface NativeCapabilities {
  isAndroidBridgeConnected: boolean;
  canReadCellTower: boolean;
  canSendNativeSms: boolean;
  canSwitchSecondarySim: boolean;
  canDetectWifiCalling: boolean;
  canReadBattery: boolean;
}

export function detectNativeCapabilities(): NativeCapabilities {
  const win = window as unknown as { NetBridgeAndroid?: Record<string, unknown> };
  const bridged = Boolean(win.NetBridgeAndroid);
  return {
    isAndroidBridgeConnected: bridged,
    canReadCellTower: bridged,
    canSendNativeSms: bridged,
    canSwitchSecondarySim: bridged,
    canDetectWifiCalling: bridged,
    canReadBattery: 'getBattery' in navigator || bridged,
  };
}

/**
 * Computes an honest GPS-free location label for the current route segment.
 */
export function buildCellLocationEstimate(
  segmentName: string,
  lat: number,
  lng: number,
  isNoSignal: boolean,
  userConfirmed = false,
): ApproxLocationEstimate {
  if (userConfirmed) {
    return {
      label: `${segmentName} (User Checkpoint)`,
      source: 'user_confirmed_checkpoint',
      accuracyMeters: null,
      approxLat: Number(lat.toFixed(2)),
      approxLng: Number(lng.toFixed(2)),
      cellId: 'MANUAL-CHECKPOINT',
      updatedAtIso: new Date().toISOString(),
      limitationNote: 'Manually confirmed landmark — GPS is disabled by design.',
    };
  }
  if (isNoSignal) {
    return {
      label: `Last known near ${segmentName}`,
      source: 'cached_route_checkpoint',
      accuracyMeters: 1200,
      approxLat: Number(lat.toFixed(2)),
      approxLng: Number(lng.toFixed(2)),
      cellId: 'NO-CELL-CACHED',
      updatedAtIso: new Date().toISOString(),
      limitationNote:
        'Cell-based positioning is unavailable during complete network loss. Displaying last cached route checkpoint — NOT a live position.',
    };
  }
  return {
    label: `${segmentName} (Cell Area)`,
    source: 'cell_tower_estimate',
    accuracyMeters: 420,
    approxLat: Number(lat.toFixed(2)),
    approxLng: Number(lng.toFixed(2)),
    cellId: `404-45-${Math.abs(Math.round(lat * 100 + lng * 10))}`,
    updatedAtIso: new Date().toISOString(),
    limitationNote:
      'Approximate cell-tower estimation (demo). Accuracy varies from ~300 m in towns to several km in forested hills.',
  };
}
