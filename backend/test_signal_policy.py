"""Comprehensive unit tests for Phase 3 metric-specific 6-tier signal policy."""

from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(__file__))

from signal_policy import (  # noqa: E402
    MATCH_RADIUS_KM,
    classify_age_label,
    classify_metric,
    classify_signal_dbm,
    evaluate_measurement_quality,
    evaluate_segment_operators,
    is_dbm_valid_for_metric,
)

RESULTS = []


def record(name: str, passed: bool, detail: str = "") -> None:
    RESULTS.append({"name": name, "passed": bool(passed), "detail": detail})


def main() -> int:
    # 1. LTE_RSRP exact 6-tier boundaries
    record("lte_excellent", classify_metric(-80, "LTE_RSRP") == "excellent")
    record("lte_high", classify_metric(-81, "LTE_RSRP") == "high" and classify_metric(-90, "LTE_RSRP") == "high")
    record("lte_medium", classify_metric(-91, "LTE_RSRP") == "medium" and classify_metric(-100, "LTE_RSRP") == "medium")
    record("lte_low", classify_metric(-101, "LTE_RSRP") == "low" and classify_metric(-110, "LTE_RSRP") == "low")
    record("lte_very_weak", classify_metric(-111, "LTE_RSRP") == "very_weak" and classify_metric(-120, "LTE_RSRP") == "very_weak")
    record("lte_no_signal", classify_metric(-121, "LTE_RSRP") == "no_signal")

    # 2. NR_SSRSRP distinct physical range (-156..-31)
    record("nr_valid_bounds", is_dbm_valid_for_metric(-150, "NR_SSRSRP") and not is_dbm_valid_for_metric(-150, "LTE_RSRP"))
    record("nr_excellent_and_very_weak", classify_metric(-78, "NR_SSRSRP") == "excellent" and classify_metric(-118, "NR_SSRSRP") == "very_weak")

    # 3. UMTS_RSCP and GSM_RSSI distinct scales
    record("umts_distinct", classify_metric(-75, "UMTS_RSCP") == "excellent" and classify_metric(-100, "UMTS_RSCP") == "low" and classify_metric(-113, "UMTS_RSCP") == "no_signal")
    record("gsm_distinct", classify_metric(-65, "GSM_RSSI") == "excellent" and classify_metric(-82, "GSM_RSSI") == "medium" and classify_metric(-106, "GSM_RSSI") == "no_signal")

    # 4. Missing / 0 / UNAVAILABLE / out-of-range -> insufficient_data (NEVER no_signal!)
    record("missing_is_insufficient", classify_metric(None, "LTE_RSRP") == "insufficient_data")
    record("zero_is_insufficient", classify_metric(0, "LTE_RSRP") == "insufficient_data")
    record("unavailable_sentinel_insufficient", classify_metric(2147483647, "NR_SSRSRP") == "insufficient_data")
    record("out_of_range_insufficient", classify_metric(-20, "LTE_RSRP") == "insufficient_data")

    # 5. Explicit ServiceState OUT_OF_SERVICE / POWER_OFF -> no_signal
    record("airplane_mode_no_signal", classify_signal_dbm(None, "None", service_state="STATE_POWER_OFF") == "no_signal")
    record("out_of_service_no_signal", classify_signal_dbm(None, "4G", service_state="STATE_OUT_OF_SERVICE") == "no_signal")

    # 6. Measurement quality strictly separated from signal strength
    mq_high = evaluate_measurement_quality(
        metric_type="NR_SSRSRP",
        signal_dbm=-118,  # very weak radio signal, but HIGH quality real native measurement!
        location_accuracy_m=12,
        is_registered=True,
        source_type="android_native",
        age_days=1,
    )
    mq_low = evaluate_measurement_quality(
        metric_type="LTE_RSRP",
        signal_dbm=-75,  # strong dBm, but LOW quality stale self-report!
        location_accuracy_m=800,
        is_registered=False,
        source_type="community",
        age_days=120,
    )
    mq_inv = evaluate_measurement_quality(metric_type="LTE_RSRP", signal_dbm=0, age_days=1)
    record("mq_high_even_on_weak_signal", mq_high == "high", mq_high)
    record("mq_low_even_on_strong_signal", mq_low == "low", mq_low)
    record("mq_invalid_on_zero_dbm", mq_inv == "invalid", mq_inv)

    # 7. Mixed metrics (NR_SSRSRP, LTE_RSRP, GSM_RSSI) NEVER averaged together
    now = datetime(2026, 12, 30, 12, 0, tzinfo=timezone.utc)
    samples = [
        {"operator": "Jio", "technology": "5G", "metric_type": "NR_SSRSRP", "signal_dbm": -78, "approx_lat": 11.3410, "approx_lng": 77.7172, "measured_at": (now - timedelta(days=1)).isoformat(), "source_type": "android_native", "is_demo": False},
        {"operator": "Jio", "technology": "4G", "metric_type": "LTE_RSRP", "signal_dbm": -108, "approx_lat": 11.3412, "approx_lng": 77.7174, "measured_at": (now - timedelta(days=1)).isoformat(), "source_type": "android_native", "is_demo": False},
        {"operator": "Jio", "technology": "2G", "metric_type": "GSM_RSSI", "signal_dbm": -82, "approx_lat": 11.3413, "approx_lng": 77.7175, "measured_at": (now - timedelta(days=1)).isoformat(), "source_type": "android_native", "is_demo": False},
    ]
    ev = evaluate_segment_operators(11.3410, 77.7172, samples, now=now)
    jio_bt = ev["operatorScores"]["Jio"]["byTech"]
    record(
        "separate_metric_buckets_never_mixed",
        jio_bt["5G"]["dbm"] == -78 and jio_bt["4G"]["dbm"] == -108 and jio_bt["2G"]["dbm"] == -82
        and jio_bt["5G"]["metricType"] == "NR_SSRSRP" and jio_bt["4G"]["metricType"] == "LTE_RSRP" and jio_bt["2G"]["metricType"] == "GSM_RSSI",
        str(jio_bt),
    )

    # 8. Outdated age warning & tight radius check
    old_sample = [
        {"operator": "Airtel", "technology": "4G", "metric_type": "LTE_RSRP", "signal_dbm": -85, "approx_lat": 11.3410, "approx_lng": 77.7172, "measured_at": (now - timedelta(days=120)).isoformat(), "source_type": "drive_test_csv", "is_demo": False}
    ]
    ev_old = evaluate_segment_operators(11.3410, 77.7172, old_sample, now=now)
    record("outdated_flagged_properly", ev_old["isOutdated"] is True and ev_old["segmentAgeLabel"] == "outdated", str(ev_old["segmentAgeLabel"]))
    record("age_labels_correct", classify_age_label(2) == "fresh" and classify_age_label(14) == "recent" and classify_age_label(45) == "aging" and classify_age_label(120) == "outdated")

    # 9. Out-of-radius sample NOT smeared across gap
    far_sample = [
        {"operator": "Vi", "technology": "4G", "signal_dbm": -75, "approx_lat": 11.3600, "approx_lng": 77.7172, "measured_at": (now - timedelta(days=1)).isoformat(), "is_demo": False}
    ]
    ev_far = evaluate_segment_operators(11.3410, 77.7172, far_sample, now=now, match_radius_km=MATCH_RADIUS_KM)
    record("gap_not_interpolated", ev_far["segmentQuality"] == "insufficient_data", f"radius={MATCH_RADIUS_KM}")

    # 10. Demo rows strictly excluded
    demo_sample = [
        {"operator": "BSNL", "technology": "4G", "signal_dbm": -72, "approx_lat": 11.3410, "approx_lng": 77.7172, "measured_at": (now - timedelta(days=1)).isoformat(), "is_demo": True}
    ]
    ev_demo = evaluate_segment_operators(11.3410, 77.7172, demo_sample, now=now)
    record("demo_strictly_excluded", ev_demo["segmentQuality"] == "insufficient_data")

    # 11. Configurable env threshold override
    os.environ["SIGNAL_THRESHOLDS_JSON"] = json.dumps({"LTE_RSRP": [-140, -44, -122, -112, -102, -92, -82]})
    try:
        record("env_threshold_override_works", classify_metric(-82, "LTE_RSRP") == "excellent" and classify_metric(-121, "LTE_RSRP") == "very_weak")
    finally:
        os.environ.pop("SIGNAL_THRESHOLDS_JSON", None)

    all_ok = all(r["passed"] for r in RESULTS)
    print(json.dumps({"all_passed": all_ok, "count": len(RESULTS), "tests": RESULTS}, indent=2))
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
