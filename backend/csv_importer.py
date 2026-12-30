"""Secure CSV importer for real Android drive-test signal logs (Phase B+).

Supports three formats with automatic delimiter & column detection:
1. Standard NetBridge CSV:
   operator,technology,timestamp,latitude,longitude,signal_dbm
2. NetMonster CSV exports (comma or semicolon delimited, PLMN/MCC+MNC, epoch ms/s, LTE_CA/NR_NSA/etc.)
3. Network Cell Info Lite (NCIL) CSV exports (Radio/System, Signal/RSRP/RSCP/RSSI, Lat/Lon, Time)

HONESTY & ISOLATION RULES:
- Real field logs are stored with `source_type="drive_test_csv"` and `is_demo=False`.
- Any row marked TEST / SYNTHETIC / DEMO (via `data_type`, `note`, or caller flag) is stored
  strictly isolated with `source_type="synthetic_sample_csv"` and `is_demo=True`, NEVER
  classified as real measured data or blended into route coverage evaluations.
- Rejects invalid, incomplete, out-of-range, sentinel (`2147483647`), and far-future rows
  with row-level reasons.
- Deduplicates deterministically (within-batch AND against existing DB rows via SHA-256 hash).
"""

from __future__ import annotations

import csv
import hashlib
import io
import math
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from database import DriveTestMeasurement
from signal_policy import (
    classify_signal_dbm,
    evaluate_measurement_quality,
    is_dbm_valid,
    normalize_tech,
    resolve_metric_type,
)

MAX_CSV_BYTES = 2 * 1024 * 1024  # 2 MB
MAX_CSV_ROWS = 5000
MAX_REJECTED_DETAIL_ROWS = 100

OPERATOR_ALIASES: Dict[str, str] = {
    "jio": "Jio",
    "reliance jio": "Jio",
    "rjio": "Jio",
    "jio 4g": "Jio",
    "jio 5g": "Jio",
    "jio true 5g": "Jio",
    "airtel": "Airtel",
    "bharti airtel": "Airtel",
    "airtel 4g": "Airtel",
    "airtel 5g": "Airtel",
    "ind airtel": "Airtel",
    "vi": "Vi",
    "vodafone idea": "Vi",
    "vodafone": "Vi",
    "idea": "Vi",
    "vil": "Vi",
    "vi india": "Vi",
    "bsnl": "BSNL",
    "bsnl mobile": "BSNL",
    "cellone": "BSNL",
    "ind bsnl": "BSNL",
}

# Common Indian MCC/MNC codes (404 / 405) used by NetMonster & Network Cell Info Lite
MCC_MNC_OPERATORS: Dict[str, str] = {
    # Jio (Reliance Jio)
    **{f"405{mnc}": "Jio" for mnc in (
        "840", "854", "855", "856", "857", "858", "859", "860", "861", "862",
        "863", "864", "865", "866", "867", "868", "869", "870", "871", "872",
        "873", "874",
    )},
    # Airtel (Bharti Airtel)
    **{f"404{mnc}": "Airtel" for mnc in (
        "02", "03", "10", "16", "31", "40", "45", "49", "70", "90", "92", "93",
        "94", "95", "96", "97", "98",
    )},
    **{f"405{mnc}": "Airtel" for mnc in ("51", "52", "53", "54", "55", "56")},
    # Vi (Vodafone Idea)
    **{f"404{mnc}": "Vi" for mnc in (
        "01", "04", "05", "07", "11", "12", "13", "14", "15", "19", "20", "22",
        "24", "27", "30", "43", "44", "46", "56", "60", "78", "82", "84", "86",
        "87", "88", "89",
    )},
    # BSNL
    **{f"404{mnc}": "BSNL" for mnc in (
        "34", "38", "51", "53", "54", "55", "57", "58", "59", "62", "64", "66",
        "71", "72", "73", "74", "75", "76", "77", "79", "80", "81",
    )},
}

EXTRA_TECH_MAP: Dict[str, str] = {
    "NR_NSA": "5G",
    "NR_SA": "5G",
    "NR_SA_MMW": "5G",
    "NSA": "5G",
    "SA": "5G",
    "5G_NR": "5G",
    "5G-NR": "5G",
    "5G_NSA": "5G",
    "5G_SA": "5G",
    "LTE_CA": "4G",
    "LTE-A": "4G",
    "LTE_A": "4G",
    "LTEA": "4G",
    "LTE+": "4G",
    "4G+": "4G",
    "4G_LTE": "4G",
    "HSDPA": "3G",
    "HSUPA": "3G",
    "HSPA+": "3G",
    "HSPAP": "3G",
    "TD-SCDMA": "3G",
    "3G_UMTS": "3G",
    "E": "2G",
    "G": "2G",
    "2G_GSM": "2G",
    "NO_SERVICE": "None",
    "NOSERVICE": "None",
    "OFFLINE": "None",
    "EMERGENCY": "None",
    "EMERGENCY_ONLY": "None",
}

HEADER_ALIASES: Dict[str, Tuple[str, ...]] = {
    "operator": (
        "operator", "operator_name", "brand", "carrier", "network_name",
        "provider", "sim_operator", "plmn", "isp", "network",
    ),
    "mcc": ("mcc",),
    "mnc": ("mnc",),
    "technology": (
        "technology", "tech", "radio", "system", "network_type", "rat",
        "generation", "net_type", "type_radio",
    ),
    "timestamp": (
        "timestamp", "measured_at", "date_time", "datetime", "time", "date",
        "utc_time", "created_at",
    ),
    "latitude": ("latitude", "lat", "gps_lat"),
    "longitude": ("longitude", "lng", "lon", "long", "gps_lon", "gps_lng"),
    "signal_dbm": (
        "signal_dbm", "dbm", "rsrp", "rssi", "rscp", "signal",
        "signal_strength", "level_dbm", "asu_dbm", "ss_rsrp",
    ),
    "data_type": ("data_type", "data_kind", "sample_type", "sample_tag", "source_label", "label"),
    "note": ("note", "notes", "comment", "comments"),
}

INVALID_VALUE_TOKENS = {"", "n/a", "na", "null", "none", "-", "--", "unknown", "nan"}
ANDROID_UNAVAILABLE_SENTINELS = {2147483647, -2147483648, -999, 99}
SYNTHETIC_MARKERS = ("synthetic", "test_synthetic", "test/synthetic", "sample_test", "demo_test")


def _normalize_header(raw: str) -> str:
    return raw.strip().lower().lstrip("\ufeff").replace(" ", "_").replace("-", "_").replace("(", "").replace(")", "")


def normalize_operator(
    raw: Optional[str],
    mcc: Optional[str] = None,
    mnc: Optional[str] = None,
) -> Optional[str]:
    if raw:
        cleaned = " ".join(str(raw).strip().lower().replace("_", " ").split())
        if cleaned in OPERATOR_ALIASES:
            return OPERATOR_ALIASES[cleaned]
        digits = "".join(ch for ch in cleaned if ch.isdigit())
        if len(digits) in (5, 6) and digits in MCC_MNC_OPERATORS:
            return MCC_MNC_OPERATORS[digits]
        # Substring fallback for names like "IND-Airtel" or "Jio True5G TN"
        for key, canonical in (
            ("reliance jio", "Jio"),
            ("jio", "Jio"),
            ("bharti airtel", "Airtel"),
            ("airtel", "Airtel"),
            ("vodafone", "Vi"),
            ("idea", "Vi"),
            ("bsnl", "BSNL"),
            ("cellone", "BSNL"),
        ):
            if key in cleaned:
                return canonical
        if cleaned == "vi":
            return "Vi"
    if mcc and mnc:
        mcc_d = "".join(ch for ch in str(mcc) if ch.isdigit())
        mnc_d = "".join(ch for ch in str(mnc) if ch.isdigit())
        if len(mcc_d) == 3 and mnc_d:
            # Check exact and zero-padded 2-digit MNC
            for cand in (f"{mcc_d}{mnc_d}", f"{mcc_d}{mnc_d.zfill(2)}"):
                if cand in MCC_MNC_OPERATORS:
                    return MCC_MNC_OPERATORS[cand]
    return None


def _normalize_csv_tech(raw: Optional[str]) -> str:
    if not raw:
        return "Unknown"
    s = str(raw).strip().upper()
    if s in EXTRA_TECH_MAP:
        return EXTRA_TECH_MAP[s]
    # Handle NetMonster compound strings like "LTE 1800" or "NR 3500"
    first = s.replace("-", "_").replace("/", " ").split()[0]
    if first in EXTRA_TECH_MAP:
        return EXTRA_TECH_MAP[first]
    direct = normalize_tech(s)
    if direct != "Unknown":
        return direct
    return normalize_tech(first)


def _parse_measured_at(raw: Optional[str], now: datetime) -> Optional[datetime]:
    if not raw:
        return None
    s = str(raw).strip()
    if not s or s.lower() in INVALID_VALUE_TOKENS:
        return None

    # Support Unix epoch seconds or milliseconds (used by NetMonster exports)
    if s.isdigit():
        try:
            num = int(s)
            if 1_000_000_000_000 <= num <= 4_102_444_800_000:
                dt = datetime.fromtimestamp(num / 1000.0, tz=timezone.utc)
            elif 1_000_000_000 <= num <= 4_102_444_800:
                dt = datetime.fromtimestamp(num, tz=timezone.utc)
            else:
                return None
            return None if dt > now + timedelta(days=1) else dt
        except (ValueError, OSError, OverflowError):
            return None

    iso_cand = s[:-1] + "+00:00" if s.endswith("Z") else s
    dt: Optional[datetime] = None
    try:
        dt = datetime.fromisoformat(iso_cand)
    except ValueError:
        for fmt in (
            "%Y-%m-%d %H:%M:%S",
            "%Y-%m-%d %H:%M",
            "%d-%m-%Y %H:%M:%S",
            "%d/%m/%Y %H:%M:%S",
            "%d.%m.%Y %H:%M:%S",
            "%Y/%m/%d %H:%M:%S",
            "%Y-%m-%dT%H:%M:%S.%f",
        ):
            try:
                dt = datetime.strptime(s, fmt)
                break
            except ValueError:
                continue
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    # Reject obviously corrupted future timestamps (> 24 hours ahead)
    if dt > now + timedelta(days=1):
        return None
    return dt


def _detect_delimiter(header_line: str) -> str:
    counts = {
        ",": header_line.count(","),
        ";": header_line.count(";"),
        "\t": header_line.count("\t"),
    }
    best = max(counts, key=lambda k: counts[k])
    return best if counts[best] > 0 else ","


def _resolve_header_map(fieldnames: List[str]) -> Tuple[Dict[str, str], List[str], str]:
    normalized_pairs = [(_normalize_header(f), f) for f in fieldnames if f]
    used_cols: set[str] = set()
    resolved: Dict[str, str] = {}

    for canonical in ("operator", "mcc", "mnc", "technology", "timestamp", "latitude", "longitude", "signal_dbm", "data_type", "note"):
        for alias in HEADER_ALIASES[canonical]:
            hit = next((orig for norm, orig in normalized_pairs if norm == alias and orig not in used_cols), None)
            if hit is not None:
                resolved[canonical] = hit
                used_cols.add(hit)
                break

    # Detect source app format honestly from headers
    norm_set = {n for n, _ in normalized_pairs}
    if {"operator", "technology", "timestamp", "latitude", "longitude", "signal_dbm"}.issubset(norm_set):
        detected_format = "standard_netbridge"
    elif {"mcc", "mnc"}.issubset(norm_set) or "rsrp" in norm_set or "operator_name" in norm_set:
        if "system" in norm_set or "radio" in norm_set:
            detected_format = "network_cell_info_lite"
        else:
            detected_format = "netmonster"
    elif "radio" in norm_set or "system" in norm_set:
        detected_format = "network_cell_info_lite"
    else:
        detected_format = "custom_mapped"

    missing: List[str] = []
    if "operator" not in resolved and not ("mcc" in resolved and "mnc" in resolved):
        missing.append("operator (or mcc+mnc)")
    for req in ("technology", "timestamp", "latitude", "longitude", "signal_dbm"):
        if req not in resolved:
            missing.append(req)
    return resolved, missing, detected_format


def _row_is_synthetic(row: Dict[str, Any], header_map: Dict[str, str], force_synthetic: bool) -> bool:
    if force_synthetic:
        return True
    for key in ("data_type", "note"):
        col = header_map.get(key)
        if not col:
            continue
        val = str(row.get(col) or "").strip().lower()
        if any(marker in val for marker in SYNTHETIC_MARKERS):
            return True
    return False


def _make_dedup_hash(
    operator: str,
    technology: str,
    measured_at: datetime,
    lat: float,
    lng: float,
    signal_dbm: Optional[int],
    source_type: str,
) -> str:
    minute_bucket = measured_at.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M")
    raw = f"{source_type}|{operator}|{technology}|{minute_bucket}|{round(lat, 4)}|{round(lng, 4)}|{signal_dbm}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def build_csv_template() -> str:
    """Return a clean downloadable CSV template for real Android drive-test logs."""
    return (
        "operator,technology,timestamp,latitude,longitude,signal_dbm\n"
        "# Replace this comment with real readings recorded on your phone (Jio/Airtel/Vi/BSNL, 5G/4G/3G/2G/None).\n"
        "# Example: Airtel,4G,2026-12-29T09:30:00Z,11.3410,77.7172,-88\n"
        "# Also supported directly: NetMonster (; or ,) and Network Cell Info Lite CSV exports.\n"
    )


def build_synthetic_sample_csv(now: Optional[datetime] = None) -> str:
    """Return a clearly marked TEST/SYNTHETIC sample CSV along Erode -> Coimbatore.

    Every row carries `data_type=TEST_SYNTHETIC` so the importer ALWAYS isolates them
    (`is_demo=True`, `source_type='synthetic_sample_csv'`) and NEVER treats them as real readings.
    """
    ref = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    rows = [
        ("Jio", "5G", 11.3410, 77.7172, -79, 45),
        ("Jio", "5G", 11.3392, 77.7120, -82, 42),
        ("Jio", "5G", 11.3350, 77.7050, -84, 40),
        ("Airtel", "4G", 11.3410, 77.7172, -91, 38),
        ("Airtel", "4G", 11.3385, 77.7105, -94, 35),
        ("Airtel", "4G", 11.3340, 77.7025, -96, 33),
        ("Vi", "4G", 11.2420, 77.5210, -106, 28),
        ("Vi", "4G", 11.2400, 77.5150, -109, 25),
        ("Vi", "4G", 11.2380, 77.5100, -108, 22),
        ("BSNL", "3G", 11.1060, 77.1850, -96, 20),
        ("BSNL", "2G", 11.0950, 77.1620, -92, 18),
        ("BSNL", "None", 11.0800, 77.1400, "", 16),
        ("Airtel", "4G", 11.0168, 76.9558, -83, 12),
        ("Airtel", "4G", 11.0180, 76.9580, -81, 10),
        ("Airtel", "4G", 11.0195, 76.9605, -84, 8),
        ("Jio", "5G", 11.0168, 76.9558, -76, 6),
    ]
    lines = ["operator,technology,timestamp,latitude,longitude,signal_dbm,data_type,note"]
    for op, tech, lat, lng, dbm, mins_ago in rows:
        ts = (ref - timedelta(minutes=mins_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")
        lines.append(
            f"{op},{tech},{ts},{lat:.4f},{lng:.4f},{dbm},TEST_SYNTHETIC,"
            "TEST / SYNTHETIC SAMPLE - NOT A REAL MEASUREMENT"
        )
    return "\n".join(lines) + "\n"


def import_drive_test_csv(
    csv_text: str,
    db: Session,
    user_id: Optional[str] = None,
    now: Optional[datetime] = None,
    force_synthetic: bool = False,
) -> Dict[str, Any]:
    """Validate, deduplicate, and store CSV signal rows (isolating synthetic/test rows)."""
    if not csv_text or not csv_text.strip():
        raise ValueError("CSV file is empty.")
    encoded_size = len(csv_text.encode("utf-8"))
    if encoded_size > MAX_CSV_BYTES:
        raise ValueError(f"CSV file exceeds maximum size of {MAX_CSV_BYTES // (1024 * 1024)} MB.")

    # Strip leading BOM and comment lines (lines starting with '#')
    raw_lines = [ln for ln in csv_text.lstrip("\ufeff").splitlines() if ln.strip() and not ln.lstrip().startswith("#")]
    if not raw_lines:
        raise ValueError("CSV contains no header or data rows.")

    delimiter = _detect_delimiter(raw_lines[0])
    reader = csv.DictReader(io.StringIO("\n".join(raw_lines)), delimiter=delimiter)
    if not reader.fieldnames:
        raise ValueError("CSV header row is missing.")

    header_map, missing, detected_format = _resolve_header_map(list(reader.fieldnames))
    if missing:
        raise ValueError(
            "Unsupported CSV format — missing required column(s): "
            + ", ".join(missing)
            + ". Expected standard columns (operator,technology,timestamp,latitude,longitude,signal_dbm), "
            "NetMonster, or Network Cell Info Lite export."
        )

    ref_now = now or datetime.now(timezone.utc)
    batch_id = f"imp-{uuid.uuid4().hex[:10]}"
    total_rows = 0
    duplicate_count = 0
    rejected_count = 0
    synthetic_count = 0
    real_count = 0
    rejected_rows: List[Dict[str, Any]] = []
    seen_hashes: set[str] = set()
    candidates: List[DriveTestMeasurement] = []
    op_summary: Dict[str, int] = {"Jio": 0, "Airtel": 0, "Vi": 0, "BSNL": 0}
    tech_summary: Dict[str, int] = {"5G": 0, "4G": 0, "3G": 0, "2G": 0, "None": 0}

    def reject(row_num: int, reason: str) -> None:
        nonlocal rejected_count
        rejected_count += 1
        if len(rejected_rows) < MAX_REJECTED_DETAIL_ROWS:
            rejected_rows.append({"row": row_num, "reason": reason})

    for row_idx, row in enumerate(reader, start=2):  # 1-based; header is row 1
        total_rows += 1
        if total_rows > MAX_CSV_ROWS:
            raise ValueError(f"CSV exceeds maximum limit of {MAX_CSV_ROWS} data rows per upload.")

        raw_op = row.get(header_map["operator"], "") if "operator" in header_map else ""
        raw_mcc = row.get(header_map["mcc"], "") if "mcc" in header_map else ""
        raw_mnc = row.get(header_map["mnc"], "") if "mnc" in header_map else ""
        op = normalize_operator(raw_op, mcc=raw_mcc, mnc=raw_mnc)
        if not op:
            reject(
                row_idx,
                f"Unsupported or missing operator '{raw_op or f'{raw_mcc}/{raw_mnc}'}'. Expected Jio, Airtel, Vi, or BSNL.",
            )
            continue

        raw_tech = row.get(header_map["technology"], "")
        tech = _normalize_csv_tech(raw_tech)
        if tech == "Unknown":
            reject(row_idx, f"Unsupported or missing technology '{raw_tech}'. Expected 5G, 4G, 3G, 2G, LTE, NR, UMTS, GSM, or None.")
            continue

        raw_ts = row.get(header_map["timestamp"], "")
        measured_at = _parse_measured_at(raw_ts, ref_now)
        if measured_at is None:
            reject(row_idx, f"Invalid or future timestamp '{raw_ts}'. Use ISO-8601, YYYY-MM-DD HH:MM:SS, or Unix epoch.")
            continue

        raw_lat = str(row.get(header_map["latitude"], "") or "").strip()
        raw_lng = str(row.get(header_map["longitude"], "") or "").strip()
        try:
            lat = float(raw_lat)
            lng = float(raw_lng)
        except ValueError:
            reject(row_idx, f"Invalid coordinates (lat='{raw_lat}', lng='{raw_lng}').")
            continue
        if not (math.isfinite(lat) and math.isfinite(lng) and -90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
            reject(row_idx, f"Coordinates out of range (lat={lat}, lng={lng}).")
            continue

        raw_dbm = str(row.get(header_map["signal_dbm"], "") or "").strip()
        if raw_dbm.lower() in INVALID_VALUE_TOKENS:
            raw_dbm = ""

        signal_dbm: Optional[int]
        if tech == "None":
            if raw_dbm == "":
                signal_dbm = None
            else:
                try:
                    val = float(raw_dbm)
                    if int(round(val)) in ANDROID_UNAVAILABLE_SENTINELS:
                        signal_dbm = None
                    elif not math.isfinite(val) or not (-140.0 <= val <= -44.0):
                        reject(row_idx, f"Invalid signal_dbm '{raw_dbm}' for technology 'None'.")
                        continue
                    else:
                        signal_dbm = int(round(val))
                except ValueError:
                    reject(row_idx, f"Invalid numeric signal_dbm '{raw_dbm}'.")
                    continue
            quality = "no_signal"
        else:
            if raw_dbm == "":
                reject(row_idx, f"Missing signal_dbm for technology '{tech}'.")
                continue
            try:
                val = float(raw_dbm)
            except ValueError:
                reject(row_idx, f"Invalid numeric signal_dbm '{raw_dbm}'.")
                continue
            if not math.isfinite(val) or int(round(val)) in ANDROID_UNAVAILABLE_SENTINELS:
                reject(row_idx, f"Unavailable sentinel signal_dbm '{raw_dbm}' skipped.")
                continue
            if not is_dbm_valid(val, tech):
                reject(row_idx, f"signal_dbm ({raw_dbm}) is out of physical range for '{tech}'.")
                continue
            signal_dbm = int(round(val))
            quality = classify_signal_dbm(signal_dbm, tech)

        is_synth = _row_is_synthetic(row, header_map, force_synthetic)
        source_type = "synthetic_sample_csv" if is_synth else "drive_test_csv"
        metric_type = resolve_metric_type(tech)
        svc_state = "STATE_OUT_OF_SERVICE" if tech == "None" else "STATE_IN_SERVICE"
        age_days = max(0.0, (ref_now - measured_at).total_seconds() / 86400.0)
        m_qual = evaluate_measurement_quality(
            metric_type=metric_type,
            signal_dbm=signal_dbm,
            service_state=svc_state,
            source_type="drive_test_csv",
            age_days=age_days,
        )
        d_hash = _make_dedup_hash(op, tech, measured_at, lat, lng, signal_dbm, source_type)
        if d_hash in seen_hashes:
            duplicate_count += 1
            continue
        seen_hashes.add(d_hash)

        candidates.append(
            DriveTestMeasurement(
                id=f"{'syn' if is_synth else 'dt'}-{uuid.uuid4().hex[:12]}",
                dedup_hash=d_hash,
                user_id=user_id,
                batch_id=batch_id,
                operator=op,
                technology=tech,
                metric_type=metric_type,
                signal_dbm=signal_dbm,
                quality=quality,
                measurement_quality=m_qual,
                service_state=svc_state,
                lat=round(lat, 6),
                lng=round(lng, 6),
                measured_at=measured_at,
                source_type=source_type,
                is_demo=is_synth,
            )
        )

    existing_hashes: set[str] = set()
    cand_hashes = [c.dedup_hash for c in candidates]
    for start in range(0, len(cand_hashes), 400):
        chunk = cand_hashes[start : start + 400]
        rows = (
            db.query(DriveTestMeasurement.dedup_hash)
            .filter(DriveTestMeasurement.dedup_hash.in_(chunk))
            .all()
        )
        existing_hashes.update(r[0] for r in rows)

    to_insert: List[DriveTestMeasurement] = []
    for c in candidates:
        if c.dedup_hash in existing_hashes:
            duplicate_count += 1
            continue
        to_insert.append(c)
        op_summary[c.operator] = op_summary.get(c.operator, 0) + 1
        tech_summary[c.technology] = tech_summary.get(c.technology, 0) + 1
        if c.is_demo:
            synthetic_count += 1
        else:
            real_count += 1

    if to_insert:
        db.add_all(to_insert)
        db.commit()

    return {
        "batchId": batch_id,
        "detectedFormat": detected_format,
        "detectedDelimiter": "tab" if delimiter == "\t" else delimiter,
        "columnMapping": header_map,
        "totalRows": total_rows,
        "importedCount": len(to_insert),
        "realCount": real_count,
        "syntheticCount": synthetic_count,
        "duplicateCount": duplicate_count,
        "rejectedCount": rejected_count,
        "rejectedRows": rejected_rows,
        "operatorsSummary": op_summary,
        "techSummary": tech_summary,
        "sourceType": "mixed" if (real_count > 0 and synthetic_count > 0) else ("synthetic_sample_csv" if synthetic_count > 0 else "drive_test_csv"),
        "isDemo": synthetic_count > 0 and real_count == 0,
    }
