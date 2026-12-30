package ai.netbridge.telemetry

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.telephony.CellIdentityGsm
import android.telephony.CellIdentityLte
import android.telephony.CellIdentityNr
import android.telephony.CellIdentityWcdma
import android.telephony.CellInfo
import android.telephony.CellInfoGsm
import android.telephony.CellInfoLte
import android.telephony.CellInfoNr
import android.telephony.CellInfoWcdma
import android.telephony.PhoneStateListener
import android.telephony.ServiceState
import android.telephony.SignalStrength
import android.telephony.SubscriptionManager
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.time.Instant
import java.util.concurrent.Executor

/**
 * NetBridge AI — Native Android Dual-SIM Cellular Signal Collector (Reference Implementation).
 *
 * STATUS: Reference Kotlin source module. Requires compiling inside an Android Gradle / Capacitor
 * project and validation on physical Android devices (Android 10–15) before claiming full accuracy.
 *
 * HONESTY & PRIVACY RULES:
 * - Never fabricates readings or replaces CellInfo.UNAVAILABLE (2147483647) with 0.
 * - Keeps LTE RSRP, 5G NR SS-RSRP, UMTS RSCP, and GSM RSSI strictly typed (`metric_type`).
 * - Hashes raw cell IDs (SHA-256 truncated) before leaving the device.
 * - Enumerates dual-SIM slots independently via SubscriptionManager.
 * - Requests NO SMS, call-log, or contacts permissions.
 */
data class NativeSignalReading(
    val operator: String?,
    val mcc: String?,
    val mnc: String?,
    val technology: String,          // "5G" | "4G" | "3G" | "2G" | "None" | "Unknown"
    val metricType: String,          // "NR_SSRSRP" | "LTE_RSRP" | "UMTS_RSCP" | "GSM_RSSI" | "NONE" | "UNKNOWN"
    val signalDbm: Int?,             // null when UNAVAILABLE — never 0!
    val rsrqDb: Double?,
    val sinrDb: Double?,
    val simSlot: Int,
    val subscriptionId: Int,
    val cellIdHash: String?,
    val serviceState: String,        // "STATE_IN_SERVICE" | "STATE_OUT_OF_SERVICE" | "STATE_EMERGENCY_ONLY" | "STATE_POWER_OFF"
    val isRegistered: Boolean,
    val isServingCell: Boolean,
    val androidSdkInt: Int,
    val deviceModel: String,
    val measuredAtIso: String
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("operator", operator)
        put("mcc", mcc)
        put("mnc", mnc)
        put("technology", technology)
        put("metric_type", metricType)
        put("signal_dbm", signalDbm ?: JSONObject.NULL)
        put("rsrq_db", rsrqDb ?: JSONObject.NULL)
        put("sinr_db", sinrDb ?: JSONObject.NULL)
        put("sim_slot", simSlot)
        put("subscription_id", subscriptionId)
        put("cell_id_hash", cellIdHash ?: JSONObject.NULL)
        put("service_state", serviceState)
        put("is_registered", isRegistered)
        put("is_serving_cell", isServingCell)
        put("android_sdk_int", androidSdkInt)
        put("device_model", deviceModel)
        put("measured_at", measuredAtIso)
    }
}

class SignalTelemetryCollector(private val context: Context) {

    private val activeCallbacks = mutableListOf<Pair<TelephonyManager, Any>>()

    fun hasRequiredPermissions(): Boolean {
        val fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
        val phone = ContextCompat.checkSelfPermission(context, Manifest.permission.READ_PHONE_STATE) ==
            PackageManager.PERMISSION_GRANTED
        return fine && phone
    }

    fun isAirplaneModeOn(): Boolean =
        Settings.Global.getInt(context.contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0) != 0

    private fun cleanMetric(raw: Int): Int? =
        if (raw == CellInfo.UNAVAILABLE || raw == Int.MIN_VALUE || raw == 0 || raw == -999 || raw == 99) null else raw

    private fun hashCellId(raw: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(raw.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }.take(24)
    }

    private fun mapServiceState(state: ServiceState?): String {
        if (isAirplaneModeOn()) return "STATE_POWER_OFF"
        return when (state?.state) {
            ServiceState.STATE_IN_SERVICE -> "STATE_IN_SERVICE"
            ServiceState.STATE_OUT_OF_SERVICE -> "STATE_OUT_OF_SERVICE"
            ServiceState.STATE_EMERGENCY_ONLY -> "STATE_EMERGENCY_ONLY"
            ServiceState.STATE_POWER_OFF -> "STATE_POWER_OFF"
            else -> "STATE_UNKNOWN"
        }
    }

    /**
     * Collect a single point-in-time snapshot across all active SIM slots (dual-SIM aware).
     * Caller MUST obtain explicit user consent + runtime permissions first.
     */
    @SuppressLint("MissingPermission")
    fun readAllActiveSims(): List<NativeSignalReading> {
        if (!hasRequiredPermissions()) {
            throw SecurityException("ACCESS_FINE_LOCATION and READ_PHONE_STATE permissions are required.")
        }

        val subManager = context.getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE) as SubscriptionManager
        val baseTm = context.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager
        val subs = subManager.activeSubscriptionInfoList.orEmpty()
        val nowIso = Instant.now().toString()
        val model = "${Build.MANUFACTURER} ${Build.MODEL}".trim()

        if (subs.isEmpty()) {
            return emptyList()
        }

        val results = mutableListOf<NativeSignalReading>()
        for (sub in subs) {
            val tm = baseTm.createForSubscriptionId(sub.subscriptionId)
            val svcState = mapServiceState(tm.serviceState)
            val carrier = sub.carrierName?.toString()
            val mcc = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) sub.mccString else sub.mcc.toString()
            val mnc = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) sub.mncString else sub.mnc.toString()

            if (svcState == "STATE_POWER_OFF" || svcState == "STATE_OUT_OF_SERVICE") {
                results += NativeSignalReading(
                    operator = carrier,
                    mcc = mcc,
                    mnc = mnc,
                    technology = "None",
                    metricType = "NONE",
                    signalDbm = null,
                    rsrqDb = null,
                    sinrDb = null,
                    simSlot = sub.simSlotIndex,
                    subscriptionId = sub.subscriptionId,
                    cellIdHash = null,
                    serviceState = svcState,
                    isRegistered = false,
                    isServingCell = false,
                    androidSdkInt = Build.VERSION.SDK_INT,
                    deviceModel = model,
                    measuredAtIso = nowIso
                )
                continue
            }

            val serving = tm.allCellInfo.orEmpty().firstOrNull { it.isRegistered }
            results += parseCellInfo(
                cell = serving,
                carrier = carrier,
                mcc = mcc,
                mnc = mnc,
                simSlot = sub.simSlotIndex,
                subId = sub.subscriptionId,
                svcState = svcState,
                model = model,
                nowIso = nowIso
            )
        }
        return results
    }

    private fun parseCellInfo(
        cell: CellInfo?,
        carrier: String?,
        mcc: String?,
        mnc: String?,
        simSlot: Int,
        subId: Int,
        svcState: String,
        model: String,
        nowIso: String
    ): NativeSignalReading {
        if (cell == null) {
            return NativeSignalReading(
                operator = carrier,
                mcc = mcc,
                mnc = mnc,
                technology = "Unknown",
                metricType = "UNKNOWN",
                signalDbm = null,
                rsrqDb = null,
                sinrDb = null,
                simSlot = simSlot,
                subscriptionId = subId,
                cellIdHash = null,
                serviceState = svcState,
                isRegistered = false,
                isServingCell = false,
                androidSdkInt = Build.VERSION.SDK_INT,
                deviceModel = model,
                measuredAtIso = nowIso
            )
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && cell is CellInfoNr) {
            val ss = cell.cellSignalStrength as android.telephony.CellSignalStrengthNr
            val id = cell.cellIdentity as CellIdentityNr
            return NativeSignalReading(
                operator = id.operatorAlphaLong?.toString() ?: carrier,
                mcc = id.mccString ?: mcc,
                mnc = id.mncString ?: mnc,
                technology = "5G",
                metricType = "NR_SSRSRP",
                signalDbm = cleanMetric(ss.ssRsrp),
                rsrqDb = cleanMetric(ss.ssRsrq)?.toDouble(),
                sinrDb = cleanMetric(ss.ssSinr)?.toDouble(),
                simSlot = simSlot,
                subscriptionId = subId,
                cellIdHash = hashCellId("NR:${id.nci}:${id.pci}:${id.tac}"),
                serviceState = svcState,
                isRegistered = cell.isRegistered,
                isServingCell = cell.isRegistered,
                androidSdkInt = Build.VERSION.SDK_INT,
                deviceModel = model,
                measuredAtIso = nowIso
            )
        }

        return when (cell) {
            is CellInfoLte -> {
                val ss = cell.cellSignalStrength
                val id = cell.cellIdentity
                NativeSignalReading(
                    operator = id.operatorAlphaLong?.toString() ?: carrier,
                    mcc = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) id.mccString else null) ?: mcc,
                    mnc = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) id.mncString else null) ?: mnc,
                    technology = "4G",
                    metricType = "LTE_RSRP",
                    signalDbm = cleanMetric(ss.rsrp),
                    rsrqDb = cleanMetric(ss.rsrq)?.toDouble(),
                    sinrDb = cleanMetric(ss.rssnr)?.toDouble(),
                    simSlot = simSlot,
                    subscriptionId = subId,
                    cellIdHash = hashCellId("LTE:${id.ci}:${id.pci}:${id.tac}"),
                    serviceState = svcState,
                    isRegistered = cell.isRegistered,
                    isServingCell = cell.isRegistered,
                    androidSdkInt = Build.VERSION.SDK_INT,
                    deviceModel = model,
                    measuredAtIso = nowIso
                )
            }
            is CellInfoWcdma -> {
                val ss = cell.cellSignalStrength
                val id = cell.cellIdentity
                NativeSignalReading(
                    operator = id.operatorAlphaLong?.toString() ?: carrier,
                    mcc = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) id.mccString else null) ?: mcc,
                    mnc = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) id.mncString else null) ?: mnc,
                    technology = "3G",
                    metricType = "UMTS_RSCP",
                    signalDbm = cleanMetric(ss.dbm),
                    rsrqDb = null,
                    sinrDb = null,
                    simSlot = simSlot,
                    subscriptionId = subId,
                    cellIdHash = hashCellId("UMTS:${id.cid}:${id.psc}:${id.lac}"),
                    serviceState = svcState,
                    isRegistered = cell.isRegistered,
                    isServingCell = cell.isRegistered,
                    androidSdkInt = Build.VERSION.SDK_INT,
                    deviceModel = model,
                    measuredAtIso = nowIso
                )
            }
            is CellInfoGsm -> {
                val ss = cell.cellSignalStrength
                val id = cell.cellIdentity
                NativeSignalReading(
                    operator = id.operatorAlphaLong?.toString() ?: carrier,
                    mcc = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) id.mccString else null) ?: mcc,
                    mnc = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) id.mncString else null) ?: mnc,
                    technology = "2G",
                    metricType = "GSM_RSSI",
                    signalDbm = cleanMetric(ss.dbm),
                    rsrqDb = null,
                    sinrDb = null,
                    simSlot = simSlot,
                    subscriptionId = subId,
                    cellIdHash = hashCellId("GSM:${id.cid}:${id.lac}"),
                    serviceState = svcState,
                    isRegistered = cell.isRegistered,
                    isServingCell = cell.isRegistered,
                    androidSdkInt = Build.VERSION.SDK_INT,
                    deviceModel = model,
                    measuredAtIso = nowIso
                )
            }
            else -> NativeSignalReading(
                operator = carrier,
                mcc = mcc,
                mnc = mnc,
                technology = "Unknown",
                metricType = "UNKNOWN",
                signalDbm = null,
                rsrqDb = null,
                sinrDb = null,
                simSlot = simSlot,
                subscriptionId = subId,
                cellIdHash = null,
                serviceState = svcState,
                isRegistered = false,
                isServingCell = false,
                androidSdkInt = Build.VERSION.SDK_INT,
                deviceModel = model,
                measuredAtIso = nowIso
            )
        }
    }

    /**
     * Start listening for live SignalStrength changes on API 31+ (TelephonyCallback)
     * with PhoneStateListener fallback on API 29-30.
     */
    @SuppressLint("MissingPermission")
    fun startListening(executor: Executor, onChange: (JSONArray) -> Unit) {
        if (!hasRequiredPermissions()) return
        stopListening()

        val subManager = context.getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE) as SubscriptionManager
        val baseTm = context.getSystemService(Context.TELEPHONY_SERVICE) as TelephonyManager
        for (sub in subManager.activeSubscriptionInfoList.orEmpty()) {
            val tm = baseTm.createForSubscriptionId(sub.subscriptionId)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val cb = object : TelephonyCallback(), TelephonyCallback.SignalStrengthsListener {
                    override fun onSignalStrengthsChanged(signalStrength: SignalStrength) {
                        val arr = JSONArray()
                        readAllActiveSims().forEach { arr.put(it.toJson()) }
                        onChange(arr)
                    }
                }
                tm.registerTelephonyCallback(executor, cb)
                activeCallbacks += tm to cb
            } else {
                @Suppress("DEPRECATION")
                val listener = object : PhoneStateListener() {
                    @Deprecated("Deprecated in Java")
                    override fun onSignalStrengthsChanged(signalStrength: SignalStrength?) {
                        val arr = JSONArray()
                        readAllActiveSims().forEach { arr.put(it.toJson()) }
                        onChange(arr)
                    }
                }
                @Suppress("DEPRECATION")
                tm.listen(listener, PhoneStateListener.LISTEN_SIGNAL_STRENGTHS)
                activeCallbacks += tm to listener
            }
        }
    }

    fun stopListening() {
        for ((tm, cb) in activeCallbacks) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && cb is TelephonyCallback) {
                tm.unregisterTelephonyCallback(cb)
            } else if (cb is PhoneStateListener) {
                @Suppress("DEPRECATION")
                tm.listen(cb, PhoneStateListener.LISTEN_NONE)
            }
        }
        activeCallbacks.clear()
    }
}
