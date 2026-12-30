/**
 * Positioning & Native Android Telephony Bridge Interfaces.
 *
 * HONESTY NOTES:
 * - Web browsers CANNOT directly access Android TelephonyManager, CellInfo APIs,
 *   RSRP/SS-RSRP dBm readings, SIM slots, or native SMS.
 * - Opt-in browser GPS (`navigator.geolocation`) is available strictly on explicit
 *   user action ("Start Journey") inside LiveLocationPage — it provides location only,
 *   never cellular dBm signal strength.
 * - When packaged inside an Android Kotlin / Capacitor shell, `window.NetBridgeAndroid`
 *   provides genuine dual-SIM readings matching `android-bridge/SignalTelemetryCollector.kt`.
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

export interface NativeSignalSample {
  operator: string | null;
  mcc: string | null;
  mnc: string | null;
  technology: string;
  metric_type: 'NR_SSRSRP' | 'LTE_RSRP' | 'UMTS_RSCP' | 'GSM_RSSI' | 'NONE' | 'UNKNOWN';
  signal_dbm: number | null;
  rsrq_db: number | null;
  sinr_db: number | null;
  sim_slot: number;
  subscription_id: number;
  cell_id_hash: string | null;
  service_state: string;
  is_registered: boolean;
  is_serving_cell: boolean;
  android_sdk_int: number;
  device_model: string;
  measured_at: string;
}

export interface NativeCapabilities {
  isAndroidBridgeConnected: boolean;
  canReadCellTower: boolean;
  canReadSignalDbm: boolean;
  canSendNativeSms: boolean;
  canSwitchSecondarySim: boolean;
  canDetectWifiCalling: boolean;
  canReadBattery: boolean;
  canUseOptInBrowserGps: boolean;
}

interface NetBridgeAndroidBridge {
  readSignalSamplesJson?: () => string;
}

export function detectNativeCapabilities(): NativeCapabilities {
  const win = window as unknown as { NetBridgeAndroid?: NetBridgeAndroidBridge };
  const bridged = Boolean(win.NetBridgeAndroid);
  return {
    isAndroidBridgeConnected: bridged,
    canReadCellTower: bridged,
    canReadSignalDbm: bridged && typeof win.NetBridgeAndroid?.readSignalSamplesJson === 'function',
    canSendNativeSms: bridged,
    canSwitchSecondarySim: bridged,
    canDetectWifiCalling: bridged,
    canReadBattery: 'getBattery' in navigator || bridged,
    canUseOptInBrowserGps: typeof navigator !== 'undefined' && 'geolocation' in navigator,
  };
}

/**
 * Read real dual-SIM samples ONLY when running inside the compiled Android native shell.
 * Returns an empty array in standard web browsers (never fabricates readings).
 */
export function readNativeSignalSamples(): NativeSignalSample[] {
  const win = window as unknown as { NetBridgeAndroid?: NetBridgeAndroidBridge };
  if (typeof win.NetBridgeAndroid?.readSignalSamplesJson !== 'function') {
    return [];
  }
  try {
    const raw = win.NetBridgeAndroid.readSignalSamplesJson();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as NativeSignalSample[]) : [];
  } catch {
    return [];
  }
}

/**
 * Computes an honest approximate checkpoint label for fallback views when live GPS is inactive.
 * Does NOT fabricate fake cell IDs or pretend hardcoded radii are measured accuracy.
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
      approxLat: Number(lat.toFixed(4)),
      approxLng: Number(lng.toFixed(4)),
      cellId: 'USER-CONFIRMED',
      updatedAtIso: new Date().toISOString(),
      limitationNote: 'Manually confirmed landmark checkpoint (no automatic GPS used).',
    };
  }
  if (isNoSignal) {
    return {
      label: `Last cached near ${segmentName}`,
      source: 'cached_route_checkpoint',
      accuracyMeters: null,
      approxLat: Number(lat.toFixed(4)),
      approxLng: Number(lng.toFixed(4)),
      cellId: 'UNAVAILABLE',
      updatedAtIso: new Date().toISOString(),
      limitationNote:
        'Live network positioning is unavailable during complete signal loss. Showing cached route checkpoint — NOT a live position.',
    };
  }
  return {
    label: `${segmentName} (Route Checkpoint)`,
    source: 'cached_route_checkpoint',
    accuracyMeters: null,
    approxLat: Number(lat.toFixed(4)),
    approxLng: Number(lng.toFixed(4)),
    cellId: 'NOT-AVAILABLE-IN-BROWSER',
    updatedAtIso: new Date().toISOString(),
    limitationNote:
      'Web browsers cannot read hardware cell IDs or cellular dBm. Start Journey on Live Location for opt-in GPS position, or use the Android native app for real Telephony readings.',
  };
}
