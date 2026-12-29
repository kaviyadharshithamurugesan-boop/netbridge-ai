"""Unified Signal Classification, Validation & Per-Operator / Per-Tech Blending Policy (Phase 1).

Single source of truth shared across:
- `backend/ml/pipeline.py`
- `backend/routing.py`
- `backend/seed.py`
- `backend/main.py`

DOCUMENTED dBm THRESHOLDS (3GPP / ITU-R aligned reference bands):
- 5G NR / 4G LTE (RSRP, valid range: -140 to -44 dBm):
    * excellent : >= -85 dBm
    * moderate  : -100 <= dBm < -85
    * weak      : -114 <= dBm < -100
    * no_signal : < -114 dBm
- 3G UMTS (RSCP, valid range: -120 to -25 dBm):
    * excellent : >= -85 dBm
    * moderate  : -98 <= dBm < -85
    * weak      : -108 <= dBm < -98
    * no_signal : < -108 dBm
- 2G GSM (RSSI, valid range: -113 to -51 dBm):
    * excellent : >= -75 dBm
    * moderate  : -89 <= dBm < -75
    * weak      : -101 <= dBm < -89
    * no_signal : < -101 dBm

MEASUREMENT HYGIENE RULES:
- Strictly separates operators: Jio, Airtel, Vi, BSNL (one operator's sample NEVER affects another).
- Strictly separates radio technologies: 5G, 4G, 3G, 2G, None (never averages 2G RSSI with 5G RSRP).
- Excludes demo rows (`is_demo == True`).
- Distance validation: MATCH_RADIUS_KM = 2.5 km (avoids smearing town readings over adjacent dead zones).
- Recency validation: MAX_MEASUREMENT_AGE_DAYS = 180 days (exponential half-life = 45 days).
- Minimum samples:
    * n >= 3 : Verified Measured (Community)
    * n 1..2 : Sparse Measured (Community)
    * n == 0 : Insufficient Data (never disguised as a real measurement!)
- NOTE: Tower-proximity or OSM integrations are intentionally NOT part of Phase 1.
"""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

OPERATORS: List[str] = ["Jio", "Airtel", "Vi", "BSNL"]
KNOWN_TECHS: Tuple[str, ...] = ("5G", "4G", "3G", "2G", "None")
TECH_PRIORITY: Dict[str, int] = {"5G": 4, "4G": 3, "3G": 2, "2G": 1, "None": 0, "Unknown": -1}
QUALITY_RANK: Dict[str, int] = {
    "insufficient_data": -1,
    "no_signal": 0,
    "weak": 1,
    "moderate": 2,
    "excellent": 3,
}

# (min_valid_dbm, max_valid_dbm, weak_cutoff, moderate_cutoff, excellent_cutoff)
# Signal is:
#   no_signal : dbm < weak_cutoff
#   weak      : weak_cutoff <= dbm < moderate_cutoff
#   moderate  : moderate_cutoff <= dbm < excellent_cutoff
#   excellent : dbm >= excellent_cutoff
TECH_THRESHOLDS: Dict[str, Tuple[int, int, int, int, int]] = {
    "5G": (-140, -44, -114, -100, -85),
    "4G": (-140, -44, -114, -100, -85),
    "3G": (-120, -25, -108, -98, -85),
    "2G": (-113, -51, -101, -89, -75),
}
DEFAULT_THRESHOLD = TECH_THRESHOLDS["4G"]

MATCH_RADIUS_KM = 2.5
MAX_MEASUREMENT_AGE_DAYS = 180.0
RECENCY_HALF_LIFE_DAYS = 45.0
MIN_SAMPLES_VERIFIED = 3

POLICY_VERSION = "phase1-3gpp-v1"


def normalize_tech(raw_tech: Optional[str]) -> str:
    if not raw_tech:
        return "Unknown"
    t = str(raw_tech).strip().upper()
    if t in ("5G", "NR", "5G NR"):
        return "5G"
    if t in ("4G", "LTE", "4G LTE"):
        return "4G"
    if t in ("3G", "UMTS", "WCDMA", "HSPA", "HSPA+"):
        return "3G"
    if t in ("2G", "GSM", "EDGE", "GPRS"):
        return "2G"
    if t in ("NONE", "NO SIGNAL", "NO_SIGNAL", "OUT_OF_SERVICE"):
        return "None"
    return "Unknown"


def get_thresholds_for_tech(tech: Optional[str]) -> Tuple[int, int, int, int, int]:
    norm = normalize_tech(tech)
    return TECH_THRESHOLDS.get(norm, DEFAULT_THRESHOLD)


def is_dbm_valid(dbm: Optional[float], tech: Optional[str]) -> bool:
    """Validate that a signal dBm reading lies inside the physical range for its radio tech."""
    if dbm is None:
        return True
    try:
        val = float(dbm)
    except (TypeError, ValueError):
        return False
    lo, hi, _w, _m, _e = get_thresholds_for_tech(tech)
    return lo <= val <= hi


def classify_signal_dbm(dbm: Optional[float], tech: Optional[str] = "4G") -> str:
    """Classify a numeric dBm reading using the unified, technology-aware thresholds."""
    norm = normalize_tech(tech)
    if norm == "None":
        return "no_signal"
    if dbm is None:
        return "insufficient_data"
    lo, hi, weak_cut, mod_cut, exc_cut = get_thresholds_for_tech(norm)
    val = float(dbm)
    if not (lo <= val <= hi):
        return "insufficient_data"
    if val < weak_cut:
        return "no_signal"
    if val < mod_cut:
        return "weak"
    if val < exc_cut:
        return "moderate"
    return "excellent"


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
    """Honest confidence derived strictly from sample count, recency, and spread (never borrowed)."""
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
    """Evaluate Jio, Airtel, Vi, and BSNL independently per operator AND per radio tech.

    Returns:
      {
        "operatorScores": { op: { quality, dbm, tech, sampleCount, source, confidence,
                                  lastMeasuredAt, byTech, modelEstimate } },
        "bestOperator": str | None,
        "segmentQuality": str,        # 'insufficient_data' if NO operator has valid real samples
        "segmentTech": str,           # 'Unknown' if NO operator has valid real samples
        "segmentDbm": int | None,     # None if NO operator has valid real samples
        "segmentSource": str,         # 'Verified Measured (Community)' | 'Sparse Measured (Community)' | 'Insufficient Data'
        "segmentConfidence": float,   # 0.0 when insufficient_data
        "segmentSampleCount": int,
        "measuredOperators": List[str],
        "insufficientOperators": List[str],
      }
    """
    ref_now = now or datetime.now(timezone.utc)
    grouped: Dict[str, Dict[str, List[Tuple[float, float, Optional[int], datetime, str]]]] = {
        op: {} for op in OPERATORS
    }

    for rep in measurements or []:
        # Strictly exclude demo rows
        if rep.get("is_demo"):
            continue
        op = str(rep.get("operator") or "").strip()
        if op not in grouped:
            continue
        rlat = rep.get("approx_lat")
        rlng = rep.get("approx_lng")
        if rlat is None or rlng is None:
            continue
        try:
            d_km = haversine_km(anchor_lat, anchor_lng, float(rlat), float(rlng))
        except (TypeError, ValueError):
            continue
        if d_km > match_radius_km:
            continue

        ts = _parse_timestamp(rep.get("created_at") or rep.get("measured_at"))
        if ts is None:
            continue
        age_days = (ref_now - ts).total_seconds() / 86400.0
        if age_days < -1.0 or age_days > max_age_days:
            continue
        age_days = max(0.0, age_days)

        norm_tech = normalize_tech(rep.get("technology") or rep.get("tech"))
        raw_quality = str(rep.get("quality") or "").strip().lower()
        raw_dbm = rep.get("signal_dbm")

        raw_source = str(rep.get("source_type") or rep.get("data_source") or "community")
        if norm_tech == "None" or (raw_quality == "no_signal" and raw_dbm is None):
            grouped[op].setdefault("None", []).append((d_km, age_days, None, ts, raw_source))
            continue

        if raw_dbm is None or not is_dbm_valid(raw_dbm, norm_tech):
            continue
        grouped[op].setdefault(norm_tech, []).append((d_km, age_days, int(round(float(raw_dbm))), ts, raw_source))

    op_scores: Dict[str, Dict[str, Any]] = {}
    measured_ops: List[str] = []
    insufficient_ops: List[str] = []
    total_samples = 0

    for op in OPERATORS:
        tech_buckets = grouped[op]
        by_tech: Dict[str, Dict[str, Any]] = {}
        op_sample_count = 0
        newest_ts: Optional[datetime] = None
        newest_age = 9999.0
        all_dbms: List[int] = []
        has_drive_test = False

        for t_key, hits in tech_buckets.items():
            op_sample_count += len(hits)
            if any(h[4] == "drive_test_csv" for h in hits):
                has_drive_test = True
            t_newest_ts = max(h[3] for h in hits)
            t_newest_age = min(h[1] for h in hits)
            if newest_ts is None or t_newest_ts > newest_ts:
                newest_ts = t_newest_ts
                newest_age = t_newest_age

            if t_key == "None":
                by_tech["None"] = {
                    "quality": "no_signal",
                    "dbm": None,
                    "sampleCount": len(hits),
                    "lastMeasuredAt": t_newest_ts.isoformat(),
                }
                continue

            w_sum = 0.0
            v_sum = 0.0
            t_dbms: List[int] = []
            for d_km, age_days, dbm_val, _ts, _src in hits:
                assert dbm_val is not None
                w = compute_measurement_weight(d_km, age_days)
                w_sum += w
                v_sum += w * dbm_val
                t_dbms.append(dbm_val)
                all_dbms.append(dbm_val)
            avg_dbm = int(round(v_sum / w_sum))
            by_tech[t_key] = {
                "quality": classify_signal_dbm(avg_dbm, t_key),
                "dbm": avg_dbm,
                "sampleCount": len(hits),
                "lastMeasuredAt": t_newest_ts.isoformat(),
            }

        hint = (model_hints or {}).get(op)
        if op_sample_count == 0:
            insufficient_ops.append(op)
            op_scores[op] = {
                "quality": "insufficient_data",
                "dbm": None,
                "tech": "Unknown",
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

        # Choose representative tech strictly from THIS operator's measured buckets:
        # prefer highest weighted sample evidence, breaking ties by tech capability & signal quality
        rep_tech = max(
            by_tech.keys(),
            key=lambda tk: (
                by_tech[tk]["sampleCount"],
                QUALITY_RANK.get(by_tech[tk]["quality"], -1),
                TECH_PRIORITY.get(tk, -1),
            ),
        )
        rep_info = by_tech[rep_tech]
        origin_tag = "Drive Test" if has_drive_test else "Community"
        source_label = (
            f"Verified Measured ({origin_tag})"
            if op_sample_count >= MIN_SAMPLES_VERIFIED
            else f"Sparse Measured ({origin_tag})"
        )
        conf = _compute_confidence(op_sample_count, newest_age, all_dbms)

        op_scores[op] = {
            "quality": rep_info["quality"],
            "dbm": rep_info["dbm"],
            "tech": rep_tech,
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
            "segmentDbm": None,
            "segmentSource": "Insufficient Data",
            "segmentConfidence": 0.0,
            "segmentSampleCount": 0,
            "measuredOperators": [],
            "insufficientOperators": insufficient_ops,
        }

    # Segment summary reflects ONLY actually measured operators (never unmeasured demo hints)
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
        "segmentDbm": best_sc["dbm"],
        "segmentSource": best_sc["source"],
        "segmentConfidence": best_sc["confidence"],
        "segmentSampleCount": total_samples,
        "measuredOperators": measured_ops,
        "insufficientOperators": insufficient_ops,
    }
