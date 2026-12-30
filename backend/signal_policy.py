"""Unified Signal Classification, Measurement Quality & Blending Policy (Phase 3).

Single source of truth shared across:
- `backend/ml/pipeline.py`
- `backend/routing.py`
- `backend/csv_importer.py`
- `backend/seed.py`
- `backend/main.py`

TECHNICAL BASIS (3GPP-aligned reference ranges, configurable via `SIGNAL_THRESHOLDS_JSON`):
- LTE_RSRP (4G LTE, 3GPP TS 36.133, valid: -140 to -44 dBm):
    * excellent : >= -80 dBm
    * high      : -90 <= dBm < -80
    * medium    : -100 <= dBm < -90
    * low       : -110 <= dBm < -100
    * very_weak : -120 <= dBm < -110
    * no_signal : < -120 dBm  (or explicit ServiceState OUT_OF_SERVICE / POWER_OFF)
- NR_SSRSRP (5G NR, 3GPP TS 38.133, valid: -156 to -31 dBm):
    * excellent : >= -80 dBm
    * high      : -90 <= dBm < -80
    * medium    : -100 <= dBm < -90
    * low       : -110 <= dBm < -100
    * very_weak : -120 <= dBm < -110
    * no_signal : < -120 dBm  (or explicit ServiceState OUT_OF_SERVICE / POWER_OFF)
- UMTS_RSCP (3G WCDMA/UMTS, 3GPP TS 25.133, valid: -120 to -25 dBm):
    * excellent : >= -75 dBm
    * high      : -85 <= dBm < -75
    * medium    : -95 <= dBm < -85
    * low       : -105 <= dBm < -95
    * very_weak : -112 <= dBm < -105
    * no_signal : < -112 dBm
- GSM_RSSI (2G GSM, 3GPP TS 45.008, valid: -113 to -51 dBm):
    * excellent : >= -65 dBm
    * high      : -75 <= dBm < -65
    * medium    : -85 <= dBm < -75
    * low       : -95 <= dBm < -85
    * very_weak : -105 <= dBm < -95
    * no_signal : < -105 dBm

STRICT HONESTY & HYGIENE RULES:
- Missing, null, 0, CellInfo.UNAVAILABLE (2147483647), or out-of-range readings -> `insufficient_data`
  (NEVER converted to 0 and NEVER inferred as `no_signal`).
- NEVER averages incompatible metrics (NR_SSRSRP vs LTE_RSRP vs UMTS_RSCP vs GSM_RSSI).
- Keeps `signal_level` strictly separate from `measurement_quality` (`high`/`medium`/`low`/`invalid`).
- Strictly excludes demo / synthetic rows (`is_demo == True`).
- Tightened default spatial radius `MATCH_RADIUS_KM = 1.5` (env `SIGNAL_MATCH_RADIUS_KM`),
  explicit age labelling (`fresh` < 7d, `recent` 7-30d, `aging` 30-90d, `outdated` 90-180d,
  excluded > 180d). Never interpolates across large unmeasured gaps.
"""

from __future__ import annotations

import copy
import json
import math
import os
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

OPERATORS: List[str] = ["Jio", "Airtel", "Vi", "BSNL"]
KNOWN_TECHS: Tuple[str, ...] = ("5G", "4G", "3G", "2G", "None")
TECH_PRIORITY: Dict[str, int] = {"5G": 4, "4G": 3, "3G": 2, "2G": 1, "None": 0, "Unknown": -1}

# Supports both new 6-tier values and legacy aliases (`moderate`, `weak`) for backward compatibility
QUALITY_RANK: Dict[str, int] = {
    "insufficient_data": -1,
    "no_signal": 0,
    "very_weak": 1,
    "weak": 1,
    "low": 2,
    "medium": 3,
    "moderate": 3,
    "high": 4,
    "excellent": 5,
}

# Android CellInfo.UNAVAILABLE sentinel constants
UNAVAILABLE_SENTINELS = {2147483647, -2147483648, -999, 99}
NO_SERVICE_STATES = {"STATE_OUT_OF_SERVICE", "STATE_POWER_OFF", "OUT_OF_SERVICE", "AIRPLANE_MODE", "POWER_OFF"}

# Metric threshold tuple: (min_valid, max_valid, very_weak_cut, low_cut, medium_cut, high_cut, excellent_cut)
# Classification:
#   no_signal : val < very_weak_cut
#   very_weak : very_weak_cut <= val < low_cut
#   low       : low_cut <= val < medium_cut
#   medium    : medium_cut <= val < high_cut
#   high      : high_cut <= val < excellent_cut
#   excellent : val >= excellent_cut
DEFAULT_METRIC_THRESHOLDS: Dict[str, Tuple[int, int, int, int, int, int, int]] = {
    "NR_SSRSRP": (-156, -31, -120, -110, -100, -90, -80),
    "LTE_RSRP": (-140, -44, -120, -110, -100, -90, -80),
    "UMTS_RSCP": (-120, -25, -112, -105, -95, -85, -75),
    "GSM_RSSI": (-113, -51, -105, -95, -85, -75, -65),
}

TECH_TO_METRIC: Dict[str, str] = {
    "5G": "NR_SSRSRP",
    "4G": "LTE_RSRP",
    "3G": "UMTS_RSCP",
    "2G": "GSM_RSSI",
    "None": "NONE",
}


def load_metric_thresholds() -> Dict[str, Tuple[int, int, int, int, int, int, int]]:
    """Load configurable metric thresholds (defaults overridden via SIGNAL_THRESHOLDS_JSON)."""
    thresholds = copy.deepcopy(DEFAULT_METRIC_THRESHOLDS)
    raw = os.getenv("SIGNAL_THRESHOLDS_JSON", "").strip()
    if not raw:
        return thresholds
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            for metric, vals in parsed.items():
                if metric in thresholds and isinstance(vals, list) and len(vals) == 7:
                    nums = tuple(int(v) for v in vals)
                    if nums[0] < nums[2] < nums[3] < nums[4] < nums[5] < nums[6] <= nums[1]:
                        thresholds[metric] = nums  # type: ignore[assignment]
    except Exception:
        # Never crash startup due to malformed optional override; keep 3GPP defaults
        pass
    return thresholds


METRIC_THRESHOLDS = load_metric_thresholds()

MATCH_RADIUS_KM = float(os.getenv("SIGNAL_MATCH_RADIUS_KM", "1.5"))
MAX_MEASUREMENT_AGE_DAYS = float(os.getenv("SIGNAL_MAX_AGE_DAYS", "180.0"))
OUTDATED_AGE_DAYS = 90.0
AGING_AGE_DAYS = 30.0
RECENT_AGE_DAYS = 7.0
RECENCY_HALF_LIFE_DAYS = 30.0
MIN_SAMPLES_VERIFIED = 3

POLICY_VERSION = "phase3-3gpp-6tier-v1"


def normalize_tech(raw_tech: Optional[str]) -> str:
    if not raw_tech:
        return "Unknown"
    t = str(raw_tech).strip().upper()
    if t in ("5G", "NR", "5G NR", "NR_NSA", "NR_SA"):
        return "5G"
    if t in ("4G", "LTE", "4G LTE", "LTE_CA", "LTE-A", "LTE+"):
        return "4G"
    if t in ("3G", "UMTS", "WCDMA", "HSPA", "HSPA+", "HSDPA", "HSUPA"):
        return "3G"
    if t in ("2G", "GSM", "EDGE", "GPRS"):
        return "2G"
    if t in ("NONE", "NO SIGNAL", "NO_SIGNAL", "OUT_OF_SERVICE", "NO_SERVICE", "POWER_OFF"):
        return "None"
    return "Unknown"


def resolve_metric_type(tech: Optional[str], explicit_metric: Optional[str] = None) -> str:
    """Resolve canonical metric type strictly (never conflating RSSI with RSRP/SS-RSRP)."""
    if explicit_metric:
        m = str(explicit_metric).strip().upper().replace("-", "_")
        if m in ("NR_SSRSRP", "SS_RSRP", "5G_SSRSRP", "NR_RSRP"):
            return "NR_SSRSRP"
        if m in ("LTE_RSRP", "RSRP", "4G_RSRP"):
            return "LTE_RSRP"
        if m in ("UMTS_RSCP", "RSCP", "WCDMA_RSCP", "3G_RSCP"):
            return "UMTS_RSCP"
        if m in ("GSM_RSSI", "RSSI", "2G_RSSI"):
            return "GSM_RSSI"
        if m in ("NONE", "NO_SERVICE"):
            return "NONE"
    norm = normalize_tech(tech)
    return TECH_TO_METRIC.get(norm, "UNKNOWN")


def get_thresholds_for_metric(metric_type: str) -> Optional[Tuple[int, int, int, int, int, int, int]]:
    active = load_metric_thresholds() if os.getenv("SIGNAL_THRESHOLDS_JSON") else METRIC_THRESHOLDS
    return active.get(metric_type)


def is_dbm_valid_for_metric(dbm: Optional[float], metric_type: str) -> bool:
    if dbm is None:
        return False
    try:
        val = float(dbm)
    except (TypeError, ValueError):
        return False
    if not math.isfinite(val) or val == 0.0:
        return False
    if int(round(val)) in UNAVAILABLE_SENTINELS:
        return False
    bounds = get_thresholds_for_metric(metric_type)
    if bounds is None:
        return False
    lo, hi = bounds[0], bounds[1]
    return lo <= val <= hi


def is_dbm_valid(dbm: Optional[float], tech: Optional[str]) -> bool:
    """Backward-compatible validator using the metric type corresponding to `tech`."""
    if dbm is None:
        return True
    metric = resolve_metric_type(tech)
    if metric == "NONE":
        return -156.0 <= float(dbm) <= -31.0 and int(round(float(dbm))) not in UNAVAILABLE_SENTINELS
    return is_dbm_valid_for_metric(dbm, metric)


def classify_metric(
    dbm: Optional[float],
    metric_type: str,
    service_state: Optional[str] = None,
) -> str:
    """Classify a single radio measurement into 6 signal tiers or `insufficient_data`.

    Rules:
    - Explicit out-of-service / airplane mode -> `no_signal`.
    - Missing / null / 0 / UNAVAILABLE / out-of-range -> `insufficient_data` (NEVER `no_signal`).
    """
    ss = str(service_state or "").strip().upper()
    if ss in NO_SERVICE_STATES or metric_type == "NONE":
        return "no_signal"
    if not is_dbm_valid_for_metric(dbm, metric_type):
        return "insufficient_data"
    bounds = get_thresholds_for_metric(metric_type)
    assert bounds is not None
    _lo, _hi, vw_cut, low_cut, med_cut, high_cut, exc_cut = bounds
    val = float(dbm)  # type: ignore[arg-type]
    if val < vw_cut:
        return "no_signal"
    if val < low_cut:
        return "very_weak"
    if val < med_cut:
        return "low"
    if val < high_cut:
        return "medium"
    if val < exc_cut:
        return "high"
    return "excellent"


def classify_signal_dbm(
    dbm: Optional[float],
    tech: Optional[str] = "4G",
    metric_type: Optional[str] = None,
    service_state: Optional[str] = None,
) -> str:
    """Unified classification entry point (supports tech or explicit metric_type)."""
    resolved_metric = resolve_metric_type(tech, metric_type)
    ss = str(service_state or "").strip().upper()
    if ss in NO_SERVICE_STATES or resolved_metric == "NONE":
        return "no_signal"
    if dbm is None:
        return "insufficient_data"
    return classify_metric(dbm, resolved_metric, service_state=service_state)


def classify_age_label(age_days: float) -> str:
    if age_days <= RECENT_AGE_DAYS:
        return "fresh"
    if age_days <= AGING_AGE_DAYS:
        return "recent"
    if age_days <= OUTDATED_AGE_DAYS:
        return "aging"
    return "outdated"


def evaluate_measurement_quality(
    *,
    metric_type: str,
    signal_dbm: Optional[float],
    service_state: Optional[str] = None,
    location_accuracy_m: Optional[float] = None,
    is_registered: Optional[bool] = None,
    source_type: str = "drive_test_csv",
    age_days: float = 0.0,
) -> str:
    """Keep measurement quality strictly separate from signal strength level.

    Returns: `'high'` | `'medium'` | `'low'` | `'invalid'`
    """
    ss = str(service_state or "").strip().upper()
    is_explicit_no_service = ss in NO_SERVICE_STATES or metric_type == "NONE"
    if not is_explicit_no_service and not is_dbm_valid_for_metric(signal_dbm, metric_type):
        return "invalid"
    if age_days > MAX_MEASUREMENT_AGE_DAYS:
        return "invalid"

    score = 0
    if source_type == "android_native":
        score += 3
    elif source_type == "drive_test_csv":
        score += 2
    else:
        score += 1  # manual community self-report

    if location_accuracy_m is not None:
        if location_accuracy_m <= 25:
            score += 2
        elif location_accuracy_m <= 100:
            score += 1
        elif location_accuracy_m > 500:
            score -= 1

    if is_registered is True:
        score += 1
    elif is_registered is False and not is_explicit_no_service:
        score -= 1

    if age_days > OUTDATED_AGE_DAYS:
        score -= 2
    elif age_days > AGING_AGE_DAYS:
        score -= 1

    if score >= 5:
        return "high"
    if score >= 3:
        return "medium"
    return "low"


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    h = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * r * math.asin(min(1.0, math.sqrt(h)))


def _parse_timestamp(raw: Any) -> Optional[datetime]:
    if raw is None:
        return None
    if isinstance(raw, datetime):
        return raw if raw.tzinfo is not None else raw.replace(tzinfo=timezone.utc)
    if isinstance(raw, str):
        s = raw.strip()
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        try:
            dt = datetime.fromisoformat(s)
            return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)
        except ValueError:
            return None
    return None


def compute_measurement_weight(distance_km: float, age_days: float) -> float:
    """Combined spatial inverse-distance weight × exponential recency decay weight."""
    dist_w = 1.0 / max(0.25, distance_km)
    recency_w = 0.5 ** (max(0.0, age_days) / RECENCY_HALF_LIFE_DAYS)
    return dist_w * recency_w


def _compute_confidence(sample_count: int, newest_age_days: float, dbm_values: List[int]) -> float:
    """Coverage confidence strictly from sample count, recency, and spread (never borrowed)."""
    if sample_count <= 0:
        return 0.0
    count_factor = min(1.0, sample_count / 5.0)
    recency_factor = 0.5 ** (max(0.0, newest_age_days) / (RECENCY_HALF_LIFE_DAYS * 2.0))
    if len(dbm_values) >= 2:
        mean = sum(dbm_values) / len(dbm_values)
        var = sum((v - mean) ** 2 for v in dbm_values) / len(dbm_values)
        std_dev = math.sqrt(var)
        spread_penalty = min(0.35, std_dev / 35.0)
    else:
        spread_penalty = 0.18
    raw = (0.35 + 0.55 * count_factor) * recency_factor - spread_penalty
    if sample_count < MIN_SAMPLES_VERIFIED:
        raw = min(raw, 0.59)
    return round(max(0.15, min(0.95, raw)), 2)


def evaluate_segment_operators(
    anchor_lat: float,
    anchor_lng: float,
    measurements: Optional[List[Dict[str, Any]]],
    model_hints: Optional[Dict[str, Dict[str, Any]]] = None,
    now: Optional[datetime] = None,
    match_radius_km: float = MATCH_RADIUS_KM,
    max_age_days: float = MAX_MEASUREMENT_AGE_DAYS,
) -> Dict[str, Any]:
    """Evaluate Jio, Airtel, Vi, and BSNL independently per operator AND per metric/tech.

    NEVER mixes NR_SSRSRP, LTE_RSRP, UMTS_RSCP, and GSM_RSSI averages.
    NEVER interpolates across unmeasured gaps or converts missing data into `no_signal`.
    """
    ref_now = now or datetime.now(timezone.utc)
    # Keyed by (operator -> metric_type -> list of samples)
    grouped: Dict[str, Dict[str, List[Tuple[float, float, Optional[int], datetime, str, str, str]]]] = {
        op: {} for op in OPERATORS
    }

    for rep in measurements or []:
        if rep.get("is_demo"):
            continue
        op = str(rep.get("operator") or "").strip()
        if op not in grouped:
            continue
        rlat = rep.get("approx_lat") if rep.get("approx_lat") is not None else rep.get("lat")
        rlng = rep.get("approx_lng") if rep.get("approx_lng") is not None else rep.get("lng")
        if rlat is None or rlng is None:
            continue
        try:
            d_km = haversine_km(anchor_lat, anchor_lng, float(rlat), float(rlng))
        except (TypeError, ValueError):
            continue
        if d_km > match_radius_km:
            continue

        ts = _parse_timestamp(rep.get("measured_at") or rep.get("created_at"))
        if ts is None:
            continue
        age_days = (ref_now - ts).total_seconds() / 86400.0
        if age_days < -1.0 or age_days > max_age_days:
            continue
        age_days = max(0.0, age_days)

        norm_tech = normalize_tech(rep.get("technology") or rep.get("tech"))
        metric_type = resolve_metric_type(norm_tech, rep.get("metric_type"))
        service_state = str(rep.get("service_state") or "").strip().upper()
        raw_quality = str(rep.get("quality") or "").strip().lower()
        raw_dbm = rep.get("signal_dbm")
        raw_source = str(rep.get("source_type") or rep.get("data_source") or "community")

        if metric_type == "NONE" or service_state in NO_SERVICE_STATES or (raw_quality == "no_signal" and raw_dbm is None):
            m_qual = evaluate_measurement_quality(
                metric_type="NONE",
                signal_dbm=None,
                service_state=service_state or "STATE_OUT_OF_SERVICE",
                location_accuracy_m=rep.get("location_accuracy_m"),
                is_registered=rep.get("is_registered"),
                source_type=raw_source,
                age_days=age_days,
            )
            grouped[op].setdefault("NONE", []).append((d_km, age_days, None, ts, raw_source, "None", m_qual))
            continue

        if raw_dbm is None or not is_dbm_valid_for_metric(raw_dbm, metric_type):
            continue

        m_qual = evaluate_measurement_quality(
            metric_type=metric_type,
            signal_dbm=float(raw_dbm),
            service_state=service_state,
            location_accuracy_m=rep.get("location_accuracy_m"),
            is_registered=rep.get("is_registered"),
            source_type=raw_source,
            age_days=age_days,
        )
        if m_qual == "invalid":
            continue
        grouped[op].setdefault(metric_type, []).append(
            (d_km, age_days, int(round(float(raw_dbm))), ts, raw_source, norm_tech, m_qual)
        )

    op_scores: Dict[str, Dict[str, Any]] = {}
    measured_ops: List[str] = []
    insufficient_ops: List[str] = []
    total_samples = 0
    any_outdated = False

    for op in OPERATORS:
        metric_buckets = grouped[op]
        by_tech: Dict[str, Dict[str, Any]] = {}
        op_sample_count = 0
        newest_ts: Optional[datetime] = None
        newest_age = 9999.0
        all_dbms: List[int] = []
        source_types_seen: set[str] = set()
        m_quals_seen: List[str] = []

        for m_key, hits in metric_buckets.items():
            op_sample_count += len(hits)
            for h in hits:
                source_types_seen.add(h[4])
                m_quals_seen.append(h[6])
            t_newest_ts = max(h[3] for h in hits)
            t_newest_age = min(h[1] for h in hits)
            tech_label = hits[0][5]
            if newest_ts is None or t_newest_ts > newest_ts:
                newest_ts = t_newest_ts
                newest_age = t_newest_age

            if m_key == "NONE":
                by_tech["None"] = {
                    "quality": "no_signal",
                    "dbm": None,
                    "metricType": "NONE",
                    "sampleCount": len(hits),
                    "lastMeasuredAt": t_newest_ts.isoformat(),
                    "ageLabel": classify_age_label(t_newest_age),
                }
                continue

            w_sum = 0.0
            v_sum = 0.0
            for d_km, age_days, dbm_val, _ts, _src, _tl, _mq in hits:
                assert dbm_val is not None
                w = compute_measurement_weight(d_km, age_days)
                w_sum += w
                v_sum += w * dbm_val
                all_dbms.append(dbm_val)
            avg_dbm = int(round(v_sum / w_sum))
            by_tech[tech_label] = {
                "quality": classify_metric(avg_dbm, m_key),
                "dbm": avg_dbm,
                "metricType": m_key,
                "sampleCount": len(hits),
                "lastMeasuredAt": t_newest_ts.isoformat(),
                "ageLabel": classify_age_label(t_newest_age),
            }

        hint = (model_hints or {}).get(op)
        if op_sample_count == 0:
            insufficient_ops.append(op)
            op_scores[op] = {
                "quality": "insufficient_data",
                "dbm": None,
                "tech": "Unknown",
                "metricType": "UNKNOWN",
                "measurementQuality": "invalid",
                "measurementAgeLabel": "none",
                "isOutdated": False,
                "sampleCount": 0,
                "source": "Insufficient Data",
                "confidence": 0.0,
                "lastMeasuredAt": None,
                "byTech": {},
                "modelEstimate": hint,
            }
            continue

        measured_ops.append(op)
        total_samples += op_sample_count
        age_label = classify_age_label(newest_age)
        is_outdated = age_label == "outdated"
        if is_outdated:
            any_outdated = True

        # Representative tech strictly from THIS operator's measured buckets (never mixes metrics)
        rep_tech = max(
            by_tech.keys(),
            key=lambda tk: (
                by_tech[tk]["sampleCount"],
                QUALITY_RANK.get(by_tech[tk]["quality"], -1),
                TECH_PRIORITY.get(tk, -1),
            ),
        )
        rep_info = by_tech[rep_tech]
        if "android_native" in source_types_seen:
            origin_tag = "Android Native"
        elif "drive_test_csv" in source_types_seen:
            origin_tag = "Drive Test"
        else:
            origin_tag = "Community"

        source_label = (
            f"Verified Measured ({origin_tag})"
            if op_sample_count >= MIN_SAMPLES_VERIFIED
            else f"Sparse Measured ({origin_tag})"
        )
        conf = _compute_confidence(op_sample_count, newest_age, all_dbms)
        mq_rank = {"high": 3, "medium": 2, "low": 1, "invalid": 0}
        best_mq = max(m_quals_seen, key=lambda q: mq_rank.get(q, 0)) if m_quals_seen else "low"

        op_scores[op] = {
            "quality": rep_info["quality"],
            "dbm": rep_info["dbm"],
            "tech": rep_tech,
            "metricType": rep_info["metricType"],
            "measurementQuality": best_mq,
            "measurementAgeLabel": age_label,
            "isOutdated": is_outdated,
            "sampleCount": op_sample_count,
            "source": source_label,
            "confidence": conf,
            "lastMeasuredAt": newest_ts.isoformat() if newest_ts else None,
            "byTech": by_tech,
            "modelEstimate": hint,
        }

    if not measured_ops:
        return {
            "operatorScores": op_scores,
            "bestOperator": None,
            "segmentQuality": "insufficient_data",
            "segmentTech": "Unknown",
            "segmentMetricType": "UNKNOWN",
            "segmentMeasurementQuality": "invalid",
            "segmentAgeLabel": "none",
            "isOutdated": False,
            "segmentDbm": None,
            "segmentSource": "Insufficient Data",
            "segmentConfidence": 0.0,
            "segmentSampleCount": 0,
            "measuredOperators": [],
            "insufficientOperators": insufficient_ops,
        }

    best_op = max(
        measured_ops,
        key=lambda op: (
            QUALITY_RANK.get(op_scores[op]["quality"], -1),
            op_scores[op]["dbm"] if op_scores[op]["dbm"] is not None else -999,
            op_scores[op]["sampleCount"],
        ),
    )
    best_sc = op_scores[best_op]
    return {
        "operatorScores": op_scores,
        "bestOperator": best_op,
        "segmentQuality": best_sc["quality"],
        "segmentTech": best_sc["tech"],
        "segmentMetricType": best_sc["metricType"],
        "segmentMeasurementQuality": best_sc["measurementQuality"],
        "segmentAgeLabel": best_sc["measurementAgeLabel"],
        "isOutdated": any_outdated,
        "segmentDbm": best_sc["dbm"],
        "segmentSource": best_sc["source"],
        "segmentConfidence": best_sc["confidence"],
        "segmentSampleCount": total_samples,
        "measuredOperators": measured_ops,
        "insufficientOperators": insufficient_ops,
    }
