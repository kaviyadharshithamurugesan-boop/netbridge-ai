"""
Idempotent database migration runner for NetBridge AI.

Safely upgrades an existing SQLite database (`netbridge_local.db`) in place
without deleting existing data, recording every applied version in
`schema_migrations`.
"""

from __future__ import annotations

from sqlalchemy import inspect, text

from database import Base, SchemaMigration, SessionLocal, engine, is_sqlite

MIGRATIONS: list[tuple[str, str]] = [
    ("001_initial_core_tables", "Ensure core users, contacts, routes, emergency_events & community_measurements tables exist"),
    ("002_extended_schema_columns", "Add new profile, consent, route, contact and community columns to existing tables"),
    ("003_full_domain_tables", "Create all 20+ NetBridge AI tables with foreign keys, relationships and indexes"),
    ("004_signal_telemetry_metadata", "Add metric_type, measurement_quality, RSRQ/SINR, dual-SIM and device metadata columns to drive_test_measurements"),
    ("005_sos_safety_metadata", "Add idempotency_key, coordinates, maps_url, journey/network/battery status and audit_log_json to emergency_sos_records"),
]


def _add_missing_columns(table_name: str, column_defs: list[tuple[str, str]]) -> list[str]:
    """Safely ALTER TABLE to add missing columns on SQLite/Postgres without data loss."""
    added: list[str] = []
    inspector = inspect(engine)
    if not inspector.has_table(table_name):
        return added
    existing = {col["name"] for col in inspector.get_columns(table_name)}
    with engine.begin() as conn:
        for col_name, col_sql in column_defs:
            if col_name not in existing:
                conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_sql}"))
                added.append(f"{table_name}.{col_name}")
    return added


def run_migrations() -> dict:
    """Create missing tables and apply incremental column migrations."""
    # Ensure schema_migrations + all declared SQLAlchemy tables exist
    Base.metadata.create_all(bind=engine)

    bool_false = "BOOLEAN DEFAULT 0" if is_sqlite else "BOOLEAN DEFAULT FALSE"
    bool_true = "BOOLEAN DEFAULT 1" if is_sqlite else "BOOLEAN DEFAULT TRUE"
    ts_type = "DATETIME" if is_sqlite else "TIMESTAMP WITH TIME ZONE"

    added_columns: list[str] = []
    # Safely upgrade pre-existing tables from v1
    added_columns += _add_missing_columns(
        "users",
        [
            ("is_demo_account", bool_false),
            ("updated_at", ts_type),
        ],
    )
    added_columns += _add_missing_columns(
        "trusted_contacts",
        [
            ("share_live_location", bool_true),
            ("last_ack", "VARCHAR(200)"),
        ],
    )
    added_columns += _add_missing_columns(
        "saved_routes",
        [
            ("safety_score", "INTEGER DEFAULT 80"),
            ("terrain", "VARCHAR(160) DEFAULT 'Mixed Corridor'"),
            ("is_alternative", bool_false),
            ("is_saved", bool_true),
            ("last_travelled", "VARCHAR(64)"),
            ("is_demo", bool_true),
        ],
    )
    added_columns += _add_missing_columns(
        "community_measurements",
        [
            ("data_quality", "VARCHAR(48) DEFAULT 'Community Submitted'"),
            ("is_demo", bool_false),
        ],
    )
    # Additive, non-destructive telemetry metadata columns for real Android native & CSV logs
    bool_null = "BOOLEAN" if is_sqlite else "BOOLEAN"
    added_columns += _add_missing_columns(
        "drive_test_measurements",
        [
            ("metric_type", "VARCHAR(24)"),
            ("rsrq_db", "FLOAT"),
            ("sinr_db", "FLOAT"),
            ("measurement_quality", "VARCHAR(16)"),
            ("sim_slot", "INTEGER"),
            ("subscription_id", "INTEGER"),
            ("mcc", "VARCHAR(8)"),
            ("mnc", "VARCHAR(8)"),
            ("cell_id_hash", "VARCHAR(64)"),
            ("location_accuracy_m", "FLOAT"),
            ("android_sdk_int", "INTEGER"),
            ("device_model", "VARCHAR(96)"),
            ("service_state", "VARCHAR(32)"),
            ("is_registered", bool_null),
            ("is_serving_cell", bool_null),
        ],
    )
    # Additive, non-destructive SOS safety, deduplication & audit columns
    added_columns += _add_missing_columns(
        "emergency_sos_records",
        [
            ("idempotency_key", "VARCHAR(96)"),
            ("lat", "FLOAT"),
            ("lng", "FLOAT"),
            ("maps_url", "TEXT"),
            ("user_name", "VARCHAR(120)"),
            ("journey_status", "VARCHAR(64)"),
            ("network_status", "VARCHAR(64)"),
            ("battery_pct", "INTEGER"),
            ("audit_log_json", "TEXT"),
        ],
    )

    applied: list[str] = []
    db = SessionLocal()
    try:
        done = {m.version for m in db.query(SchemaMigration).all()}
        for version, description in MIGRATIONS:
            if version not in done:
                db.add(SchemaMigration(version=version, description=description))
                applied.append(version)
        db.commit()
    finally:
        db.close()

    return {
        "dialect": "sqlite" if is_sqlite else "postgresql",
        "tables": sorted(inspect(engine).get_table_names()),
        "applied_migrations": applied,
        "added_columns": added_columns,
    }


if __name__ == "__main__":
    import json

    result = run_migrations()
    print(json.dumps(result, indent=2))
