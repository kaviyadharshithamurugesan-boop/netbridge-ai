"""Secure CSV importer for real Android drive-test signal logs (Phase B).

RULES:
- Accepts Jio, Airtel, Vi, BSNL and radio technologies 5G, 4G, 3G, 2G, None.
- Validates every row: operator, tech, timestamp, latitude, longitude, signal_dbm.
- Rejects invalid, incomplete, out-of-range, and far-future rows with row-level reasons.
- Deduplicates deterministically (within-batch AND against existing DB rows via SHA-256 hash).
- Stores strictly in `drive_test_measurements` with `is_demo=False`, separate from demo/synthetic data.
- Never converts AI estimates into measured readings.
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
from signal_policy import classify_signal_dbm, is_dbm_valid, normalize_tech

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
    "vi": "Vi",
    "vodafone idea": "Vi",
    "vodafone": "Vi",
    "idea": "Vi",
    "vil": "Vi",
    "bsnl": "BSNL",
    "bsnl mobile": "BSNL",
    "cellone": "BSNL",
}

HEADER_ALIASES: Dict[str, Tuple[str, ...]] = {
    "operator": ("operator", "carrier", "network", "provider", "sim_operator"),
    "technology": ("technology", "tech", "radio", "network_type", "rat", "generation"),
    "timestamp": ("timestamp", "measured_at", "time", "datetime", "date"),
    "latitude": ("latitude", "lat"),
    "longitude": ("longitude", "lng", "lon", "long"),
    "signal_dbm": ("signal_dbm", "dbm", "rsrp", "rssi", "rscp", "signal", "signal_strength"),
}


def normalize_operator(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    key = " ".join(str(raw).strip().lower().split())
    return OPERATOR_ALIASES.get(key)


def _parse_measured_at(raw: Optional[str], now: datetime) -> Optional[datetime]:
    if not raw:
        return None
    s = str(raw).strip()
    if not s:
        return None
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    dt: Optional[datetime] = None
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        for fmt in (
            "%Y-%m-%d %H:%M:%S",
            "%Y-%m-%d %H:%M",
            "%d-%m-%Y %H:%M:%S",
            "%d/%m/%Y %H:%M:%S",
            "%Y/%m/%d %H:%M:%S",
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


def _resolve_header_map(fieldnames: List[str]) -> Tuple[Dict[str, str], List[str]]:
    lowered = {f.strip().lower().lstrip("\ufeff"): f for f in fieldnames if f}
    resolved: Dict[str, str] = {}
    for canonical, aliases in HEADER_ALIASES.items():
        for alias in aliases:
            if alias in lowered:
                resolved[canonical] = lowered[alias]
                break
    required = ("operator", "technology", "timestamp", "latitude", "longitude")
    missing = [k for k in required if k not in resolved]
    return resolved, missing


def _make_dedup_hash(
    operator: str,
    technology: str,
    measured_at: datetime,
    lat: float,
    lng: float,
    signal_dbm: Optional[int],
) -> str:
    minute_bucket = measured_at.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M")
    raw = f"{operator}|{technology}|{minute_bucket}|{round(lat, 4)}|{round(lng, 4)}|{signal_dbm}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def import_drive_test_csv(
    csv_text: str,
    db: Session,
    user_id: Optional[str] = None,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Validate, deduplicate, and store real Android signal log rows from CSV text."""
    if not csv_text or not csv_text.strip():
        raise ValueError("CSV file is empty.")
    encoded_size = len(csv_text.encode("utf-8"))
    if encoded_size > MAX_CSV_BYTES:
        raise ValueError(f"CSV file exceeds maximum size of {MAX_CSV_BYTES // (1024 * 1024)} MB.")

    ref_now = now or datetime.now(timezone.utc)
    reader = csv.DictReader(io.StringIO(csv_text.lstrip("\ufeff")))
    if not reader.fieldnames:
        raise ValueError("CSV header row is missing.")

    header_map, missing = _resolve_header_map(list(reader.fieldnames))
    if missing:
        raise ValueError(
            "CSV is missing required column(s): "
            + ", ".join(missing)
            + ". Expected columns: operator,technology,timestamp,latitude,longitude,signal_dbm"
        )
    if "signal_dbm" not in header_map:
        raise ValueError(
            "CSV is missing required column 'signal_dbm' (may be blank only for technology='None' rows)."
        )

    batch_id = f"imp-{uuid.uuid4().hex[:10]}"
    total_rows = 0
    duplicate_count = 0
    rejected_count = 0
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

        raw_op = row.get(header_map["operator"], "")
        op = normalize_operator(raw_op)
        if not op:
            reject(row_idx, f"Unsupported or missing operator '{raw_op}'. Expected Jio, Airtel, Vi, or BSNL.")
            continue

        raw_tech = row.get(header_map["technology"], "")
        tech = normalize_tech(raw_tech)
        if tech == "Unknown":
            reject(row_idx, f"Unsupported or missing technology '{raw_tech}'. Expected 5G, 4G, 3G, 2G, or None.")
            continue

        raw_ts = row.get(header_map["timestamp"], "")
        measured_at = _parse_measured_at(raw_ts, ref_now)
        if measured_at is None:
            reject(row_idx, f"Invalid or future timestamp '{raw_ts}'. Use ISO-8601 or YYYY-MM-DD HH:MM:SS.")
            continue

        raw_lat = str(row.get(header_map["latitude"], "")).strip()
        raw_lng = str(row.get(header_map["longitude"], "")).strip()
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
        signal_dbm: Optional[int]
        if tech == "None":
            if raw_dbm == "":
                signal_dbm = None
            else:
                try:
                    val = float(raw_dbm)
                    if not math.isfinite(val) or not (-140.0 <= val <= -44.0):
                        reject(row_idx, f"Invalid signal_dbm '{raw_dbm}' for technology 'None'.")
                        continue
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
            if not math.isfinite(val) or not is_dbm_valid(val, tech):
                reject(row_idx, f"signal_dbm ({raw_dbm}) is out of physical range for '{tech}'.")
                continue
            signal_dbm = int(round(val))
            quality = classify_signal_dbm(signal_dbm, tech)

        d_hash = _make_dedup_hash(op, tech, measured_at, lat, lng, signal_dbm)
        if d_hash in seen_hashes:
            duplicate_count += 1
            continue
        seen_hashes.add(d_hash)

        candidates.append(
            DriveTestMeasurement(
                id=f"dt-{uuid.uuid4().hex[:12]}",
                dedup_hash=d_hash,
                user_id=user_id,
                batch_id=batch_id,
                operator=op,
                technology=tech,
                signal_dbm=signal_dbm,
                quality=quality,
                lat=round(lat, 6),
                lng=round(lng, 6),
                measured_at=measured_at,
                source_type="drive_test_csv",
                is_demo=False,
            )
        )

    # Check existing hashes in DB in batches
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

    if to_insert:
        db.add_all(to_insert)
        db.commit()

    return {
        "batchId": batch_id,
        "totalRows": total_rows,
        "importedCount": len(to_insert),
        "duplicateCount": duplicate_count,
        "rejectedCount": rejected_count,
        "rejectedRows": rejected_rows,
        "operatorsSummary": op_summary,
        "techSummary": tech_summary,
        "sourceType": "drive_test_csv",
        "isDemo": False,
    }
