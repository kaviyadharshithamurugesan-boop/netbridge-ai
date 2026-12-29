"""Comprehensive Phase 1 tests for unified signal_policy.py.

Covers:
- All 4 operators independently: Jio, Airtel, Vi, BSNL
- All radio technologies separately: 5G, 4G, 3G, 2G, None
- Unified documented dBm thresholds & out-of-range rejection
- Recency validation (fresh vs aged vs stale > 180 days)
- Distance/radius validation (<= 2.5 km vs > 2.5 km)
- Strict exclusion of demo rows (is_demo == True)
- Honest Insufficient Data state when no valid real readings exist
- Verified Measured (n >= 3) vs Sparse Measured (n = 1..2) confidence honesty
- Never borrowing one operator's sample count to mark another operator as measured
- Explicit no_signal readings with signal_dbm=None
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import signal_policy as sp


def run_signal_policy_tests() -> dict:
    results: list[dict] = []

    def rec(name: str, ok: bool, detail: str = "") -> None:
        results.append({"name": name, "passed": bool(ok), "detail": detail})
        assert ok, f"FAILED: {name} — {detail}"

    now = datetime(2026, 12, 29, 12, 0, 0, tzinfo=timezone.utc)
    anchor_lat, anchor_lng = 11.3410, 77.7172  # Erode

    # 1. Unified dBm thresholds: 5G / 4G (LTE/NR RSRP)
    rec("4g_excellent_threshold", sp.classify_signal_dbm(-85, "4G") == "excellent")
    rec("4g_moderate_threshold", sp.classify_signal_dbm(-86, "4G") == "moderate" and sp.classify_signal_dbm(-100, "4G") == "moderate")
    rec("4g_weak_threshold", sp.classify_signal_dbm(-105, "4G") == "weak" and sp.classify_signal_dbm(-114, "4G") == "weak")
    rec("4g_no_signal_threshold", sp.classify_signal_dbm(-115, "4G") == "no_signal")
    rec("5g_thresholds_match_nr", sp.classify_signal_dbm(-82, "5G") == "excellent" and sp.classify_signal_dbm(-108, "5G") == "weak" and sp.classify_signal_dbm(-118, "5G") == "no_signal")

    # 2. 3G UMTS and 2G GSM distinct scales
    rec("3g_distinct_thresholds", sp.classify_signal_dbm(-90, "3G") == "moderate" and sp.classify_signal_dbm(-102, "3G") == "weak" and sp.classify_signal_dbm(-110, "3G") == "no_signal")
    rec("2g_distinct_thresholds", sp.classify_signal_dbm(-75, "2G") == "excellent" and sp.classify_signal_dbm(-85, "2G") == "moderate" and sp.classify_signal_dbm(-95, "2G") == "weak" and sp.classify_signal_dbm(-105, "2G") == "no_signal")

    # 3. Physical range validation / outlier rejection
    rec("4g_valid_bounds", sp.is_dbm_valid(-140, "4G") and sp.is_dbm_valid(-44, "4G"))
    rec("4g_rejects_impossible_dbm", (not sp.is_dbm_valid(-20, "4G")) and (not sp.is_dbm_valid(-160, "4G")))
    rec("5g_rejects_impossible_dbm", not sp.is_dbm_valid(-10, "5G"))
    rec("2g_rejects_impossible_dbm", not sp.is_dbm_valid(-130, "2G"))
    rec("out_of_range_returns_insufficient_data", sp.classify_signal_dbm(-10, "4G") == "insufficient_data")

    # 4. Empty measurements -> honest Insufficient Data across all 4 operators
    empty_res = sp.evaluate_segment_operators(anchor_lat, anchor_lng, [], now=now)
    rec(
        "empty_is_insufficient_data",
        empty_res["segmentQuality"] == "insufficient_data"
        and empty_res["segmentDbm"] is None
        and empty_res["segmentTech"] == "Unknown"
        and empty_res["segmentConfidence"] == 0.0
        and empty_res["bestOperator"] is None
        and empty_res["measuredOperators"] == []
        and set(empty_res["insufficientOperators"]) == {"Jio", "Airtel", "Vi", "BSNL"},
        str(empty_res["segmentQuality"]),
    )

    # 5. Per-operator isolation: 1 Airtel reading MUST NOT mark Jio, Vi, or BSNL as measured
    one_airtel = [
        {
            "operator": "Airtel",
            "technology": "4G",
            "signal_dbm": -105,
            "quality": "weak",
            "approx_lat": anchor_lat,
            "approx_lng": anchor_lng,
            "created_at": (now - timedelta(days=2)).isoformat(),
            "is_demo": False,
        }
    ]
    res_airtel = sp.evaluate_segment_operators(anchor_lat, anchor_lng, one_airtel, now=now)
    rec(
        "single_airtel_stays_4g_weak_sparse",
        res_airtel["operatorScores"]["Airtel"]["tech"] == "4G"
        and res_airtel["operatorScores"]["Airtel"]["quality"] == "weak"
        and res_airtel["operatorScores"]["Airtel"]["dbm"] == -105
        and res_airtel["operatorScores"]["Airtel"]["source"] == "Sparse Measured (Community)"
        and res_airtel["operatorScores"]["Airtel"]["sampleCount"] == 1
        and res_airtel["operatorScores"]["Airtel"]["confidence"] <= 0.59,
        str(res_airtel["operatorScores"]["Airtel"]),
    )
    rec(
        "other_operators_remain_insufficient_data",
        all(
            res_airtel["operatorScores"][op]["quality"] == "insufficient_data"
            and res_airtel["operatorScores"][op]["sampleCount"] == 0
            and res_airtel["operatorScores"][op]["dbm"] is None
            and res_airtel["operatorScores"][op]["confidence"] == 0.0
            for op in ("Jio", "Vi", "BSNL")
        ),
    )

    # 6. All 4 operators (Jio, Airtel, Vi, BSNL) with separate 4G & 5G tech buckets!
    multi_samples = [
        # Jio: 3 fresh 5G samples (Verified Measured) + 1 weak 4G sample (kept separate!)
        {"operator": "Jio", "technology": "5G", "signal_dbm": -78, "quality": "excellent", "approx_lat": anchor_lat, "approx_lng": anchor_lng, "created_at": (now - timedelta(days=1)).isoformat(), "is_demo": False},
        {"operator": "Jio", "technology": "5G", "signal_dbm": -82, "quality": "excellent", "approx_lat": anchor_lat + 0.005, "approx_lng": anchor_lng, "created_at": (now - timedelta(days=3)).isoformat(), "is_demo": False},
        {"operator": "Jio", "technology": "5G", "signal_dbm": -80, "quality": "excellent", "approx_lat": anchor_lat, "approx_lng": anchor_lng + 0.005, "created_at": (now - timedelta(days=5)).isoformat(), "is_demo": False},
        {"operator": "Jio", "technology": "4G", "signal_dbm": -106, "quality": "weak", "approx_lat": anchor_lat, "approx_lng": anchor_lng, "created_at": (now - timedelta(days=2)).isoformat(), "is_demo": False},
        # Vi: explicit no_signal (dbm=None)
        {"operator": "Vi", "technology": "None", "signal_dbm": None, "quality": "no_signal", "approx_lat": anchor_lat, "approx_lng": anchor_lng, "created_at": (now - timedelta(days=1)).isoformat(), "is_demo": False},
        # BSNL: 2G moderate + 4G weak separated
        {"operator": "BSNL", "technology": "2G", "signal_dbm": -82, "quality": "moderate", "approx_lat": anchor_lat, "approx_lng": anchor_lng, "created_at": (now - timedelta(days=4)).isoformat(), "is_demo": False},
        {"operator": "BSNL", "technology": "4G", "signal_dbm": -104, "quality": "weak", "approx_lat": anchor_lat, "approx_lng": anchor_lng, "created_at": (now - timedelta(days=2)).isoformat(), "is_demo": False},
    ]
    res_multi = sp.evaluate_segment_operators(anchor_lat, anchor_lng, multi_samples, now=now)
    jio_sc = res_multi["operatorScores"]["Jio"]
    rec(
        "jio_5g_and_4g_kept_separate_and_verified",
        jio_sc["source"] == "Verified Measured (Community)"
        and jio_sc["sampleCount"] == 4
        and jio_sc["byTech"]["5G"]["quality"] == "excellent"
        and jio_sc["byTech"]["4G"]["quality"] == "weak"
        and jio_sc["byTech"]["4G"]["dbm"] == -106
        and jio_sc["tech"] == "5G",
        str(jio_sc["byTech"]),
    )
    rec(
        "vi_explicit_no_signal_supported",
        res_multi["operatorScores"]["Vi"]["quality"] == "no_signal"
        and res_multi["operatorScores"]["Vi"]["tech"] == "None"
        and res_multi["operatorScores"]["Vi"]["dbm"] is None,
        str(res_multi["operatorScores"]["Vi"]),
    )
    rec(
        "bsnl_2g_and_4g_separate_scales",
        res_multi["operatorScores"]["BSNL"]["byTech"]["2G"]["quality"] == "moderate"
        and res_multi["operatorScores"]["BSNL"]["byTech"]["4G"]["quality"] == "weak",
        str(res_multi["operatorScores"]["BSNL"]["byTech"]),
    )
    rec(
        "airtel_still_insufficient_when_unmeasured",
        res_multi["operatorScores"]["Airtel"]["quality"] == "insufficient_data"
        and res_multi["operatorScores"]["Airtel"]["sampleCount"] == 0,
    )

    # 7. Recency validation: stale (> 180 days) excluded; fresh outweighs old
    recency_samples = [
        {"operator": "Airtel", "technology": "4G", "signal_dbm": -75, "quality": "excellent", "approx_lat": anchor_lat, "approx_lng": anchor_lng, "created_at": (now - timedelta(days=200)).isoformat(), "is_demo": False},
    ]
    rec(
        "stale_measurement_excluded",
        sp.evaluate_segment_operators(anchor_lat, anchor_lng, recency_samples, now=now)["segmentQuality"] == "insufficient_data",
    )
    decay_samples = [
        {"operator": "Airtel", "technology": "4G", "signal_dbm": -110, "quality": "weak", "approx_lat": anchor_lat, "approx_lng": anchor_lng, "created_at": (now - timedelta(days=1)).isoformat(), "is_demo": False},
        {"operator": "Airtel", "technology": "4G", "signal_dbm": -78, "quality": "excellent", "approx_lat": anchor_lat, "approx_lng": anchor_lng, "created_at": (now - timedelta(days=120)).isoformat(), "is_demo": False},
    ]
    decay_res = sp.evaluate_segment_operators(anchor_lat, anchor_lng, decay_samples, now=now)
    rec(
        "fresh_sample_outweighs_old_sample",
        decay_res["operatorScores"]["Airtel"]["dbm"] < -100,
        f"weighted_dbm={decay_res['operatorScores']['Airtel']['dbm']}",
    )

    # 8. Distance/radius validation (> 2.5 km excluded)
    far_sample = [
        # ~0.04 deg lat ≈ 4.45 km away -> MUST be excluded!
        {"operator": "Airtel", "technology": "5G", "signal_dbm": -72, "quality": "excellent", "approx_lat": anchor_lat + 0.04, "approx_lng": anchor_lng, "created_at": now.isoformat(), "is_demo": False},
    ]
    rec(
        "out_of_radius_sample_excluded",
        sp.evaluate_segment_operators(anchor_lat, anchor_lng, far_sample, now=now)["segmentQuality"] == "insufficient_data",
    )

    # 9. Demo rows strictly excluded
    demo_sample = [
        {"operator": "Airtel", "technology": "5G", "signal_dbm": -70, "quality": "excellent", "approx_lat": anchor_lat, "approx_lng": anchor_lng, "created_at": now.isoformat(), "is_demo": True},
    ]
    rec(
        "demo_rows_strictly_excluded",
        sp.evaluate_segment_operators(anchor_lat, anchor_lng, demo_sample, now=now)["segmentQuality"] == "insufficient_data",
    )

    # 10. Invalid dBm rows rejected silently without corrupting valid samples
    bad_dbm = [
        {"operator": "Jio", "technology": "4G", "signal_dbm": -10, "quality": "excellent", "approx_lat": anchor_lat, "approx_lng": anchor_lng, "created_at": now.isoformat(), "is_demo": False},
    ]
    rec(
        "invalid_dbm_ignored_as_insufficient",
        sp.evaluate_segment_operators(anchor_lat, anchor_lng, bad_dbm, now=now)["segmentQuality"] == "insufficient_data",
    )

    return {"all_passed": all(r["passed"] for r in results), "count": len(results), "tests": results}


if __name__ == "__main__":
    print(json.dumps(run_signal_policy_tests(), indent=2))
