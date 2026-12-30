# NetBridge AI — Android Native Signal Bridge (Reference Module)

> **HONEST STATUS:** This is a **reference Kotlin module** defining the native Android `TelephonyManager` collector and permission manifest. It has **not yet been compiled in an Android Gradle/Capacitor project or tested on physical Android devices**. Do not claim real-device Android integration is complete until Gradle builds succeed and physical hardware tests pass.

## Why a Native Android Layer Is Required
Standard mobile and desktop **web browsers cannot read cellular `RSRP`, `SS-RSRP`, `RSRQ`, `SINR`, or SIM slot metadata**. JavaScript inside Chrome/Edge/Safari is restricted from `TelephonyManager` and `CellInfo` for privacy and OS sandboxing reasons.

NetBridge AI keeps its React + TypeScript frontend unchanged and defines a clean bridge contract (`window.NetBridgeAndroid.readSignalSamplesJson()`) in `frontend/src/services/nativeBridge.ts`.

## Files
- `AndroidManifest.permissions.xml` — Minimal permissions (`ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, `READ_PHONE_STATE`, `ACCESS_NETWORK_STATE`, `INTERNET`). **Zero SMS, call-log, or contacts permissions.**
- `SignalTelemetryCollector.kt` — Dual-SIM collector using `SubscriptionManager` + `TelephonyManager.createForSubscriptionId()`:
  - API 31+ (`Android 12+`): `TelephonyCallback.SignalStrengthsListener`
  - API 29–30 (`Android 10–11`): `PhoneStateListener` fallback
  - Explicit `metric_type`: `NR_SSRSRP`, `LTE_RSRP`, `UMTS_RSCP`, `GSM_RSSI`, `NONE`
  - Optional `rsrq_db`, `sinr_db`
  - Converts `CellInfo.UNAVAILABLE` (`2147483647`), `0`, `-999`, `99` to `null` — **never `0` or fake `no_signal`**
  - Handles airplane mode (`STATE_POWER_OFF`) and `STATE_OUT_OF_SERVICE`
  - Hashes raw cell IDs (SHA-256 truncated to 24 hex chars)

## Backend Upload Endpoint
```http
POST /api/measurements/native-telemetry
Authorization: Bearer <supabase_jwt>
Content-Type: application/json
```
Requires `user_consented: true` AND `location_consented: true`. Rejects unauthenticated callers (`401`) and missing consent (`403`). Stores genuine rows in `drive_test_measurements` with `source_type="android_native"`, `is_demo=false`, strictly separate from synthetic/demo data.

## Known Android Device & OS Limitations
1. **OEM / Chipset differences:** Qualcomm, MediaTek, and Exynos modems expose inconsistent fields. Some Xiaomi/Vivo/Realme/Samsung builds return `CellInfo.UNAVAILABLE` for `RSRQ`, `SINR`, or 5G `SS-RSRP`.
2. **5G NSA vs SA:** On Jio/Airtel 5G NSA, devices often report LTE anchor `RSRP` while `NR SS-RSRP` is delayed or unavailable. Never mix the two metrics.
3. **Dual-SIM standby:** Inactive/secondary SIMs often expose stale or missing signal values until selected or refreshed.
4. **OS throttling:** `requestCellInfoUpdate()` is throttled by Android (typically every few seconds to ~10 s); fast highway travel may leave gaps.
5. **Aggressive battery managers:** OEM background task killers may pause collection unless foreground service notification permission is explicitly granted (optional, not required for foreground capture).
6. **Hardware/body attenuation:** Hand grip, phone case, pocket, and vehicle metal roof can shift readings by 5–15 dB.

## Real-Device Validation Matrix (Pending Hardware Tests)
- [ ] Google Pixel (Android 14 / 15) — single SIM & eSIM+SIM dual SIM (LTE & 5G SA/NSA)
- [ ] Samsung Galaxy (One UI, Android 12–14) — dual physical SIM (Jio + Airtel)
- [ ] Xiaomi / Redmi / POCO (MIUI / HyperOS) — background/permission denial behavior
- [ ] OnePlus (OxygenOS) — `NR_SSRSRP` vs `LTE_RSRP` separation
- [ ] Vivo / Realme (MediaTek chipset) — `CellInfo.UNAVAILABLE` handling
- [ ] Airplane mode (`STATE_POWER_OFF`), underground parking (`STATE_OUT_OF_SERVICE`), permission denied, and GPS timeout scenarios
