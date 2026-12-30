"""
Database schema & SQLAlchemy setup for NetBridge AI.

Reuses the existing SQLite database (`backend/netbridge_local.db`) by default
and switches seamlessly to PostgreSQL when `DATABASE_URL` is configured.
Enables SQLite foreign key enforcement via PRAGMA foreign_keys=ON.
"""

from __future__ import annotations

from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    create_engine,
    event,
    text,
)
from sqlalchemy.orm import declarative_base, relationship, sessionmaker

from config import DATABASE_URL

is_sqlite = DATABASE_URL.startswith("sqlite")
connect_args = {"check_same_thread": False} if is_sqlite else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, pool_pre_ping=True, future=True)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso_now(dt: datetime | None) -> str:
    return (dt or utcnow()).isoformat()


# ---------------------------------------------------------------------------
# 1. Schema Migrations Tracking
# ---------------------------------------------------------------------------
class SchemaMigration(Base):
    __tablename__ = "schema_migrations"

    version = Column(String(64), primary_key=True)
    description = Column(String(255), nullable=False)
    applied_at = Column(DateTime(timezone=True), default=utcnow)


# ---------------------------------------------------------------------------
# 2. Users & User Profiles
# ---------------------------------------------------------------------------
class UserAccount(Base):
    __tablename__ = "users"

    id = Column(String(64), primary_key=True, index=True)
    display_name = Column(String(120), nullable=False)
    email = Column(String(160), unique=True, nullable=False, index=True)
    password_hash = Column(String(256), nullable=False)
    preferred_operator = Column(String(32), default="Airtel")
    location_sharing_consent = Column(Boolean, default=False)
    community_data_consent = Column(Boolean, default=False)
    auto_preemptive_alerts = Column(Boolean, default=True)
    is_demo_account = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    profile = relationship("UserProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    privacy_settings = relationship("UserPrivacySettings", back_populates="user", uselist=False, cascade="all, delete-orphan")
    theme_settings = relationship("UserThemeSettings", back_populates="user", uselist=False, cascade="all, delete-orphan")
    travel_stats = relationship("TravelStatistics", back_populates="user", uselist=False, cascade="all, delete-orphan")
    contacts = relationship("TrustedContact", back_populates="user", cascade="all, delete-orphan")
    routes = relationship("SavedRoute", back_populates="user", cascade="all, delete-orphan")
    journeys = relationship("JourneyHistory", back_populates="user", cascade="all, delete-orphan")
    sos_records = relationship("EmergencySosRecord", back_populates="user", cascade="all, delete-orphan")
    checkins = relationship("JourneyCheckin", back_populates="user", cascade="all, delete-orphan")
    achievements = relationship("Achievement", back_populates="user", cascade="all, delete-orphan")
    memories = relationship("TravelMemory", back_populates="user", cascade="all, delete-orphan")
    postcards = relationship("TravelPostcard", back_populates="user", cascade="all, delete-orphan")
    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")
    network_alerts = relationship("NetworkAlert", back_populates="user", cascade="all, delete-orphan")


class UserProfile(Base):
    __tablename__ = "user_profiles"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    home_base = Column(String(160), default="Coimbatore, Tamil Nadu")
    preferred_operator = Column(String(32), default="Airtel")
    secondary_operator = Column(String(32), default="BSNL")
    blood_group = Column(String(16), default="O+")
    emergency_note = Column(Text, default="")
    medical_allergies = Column(String(255), default="None reported")
    battery_pct = Column(Integer, default=78)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user = relationship("UserAccount", back_populates="profile")


# ---------------------------------------------------------------------------
# 3. Trusted Contacts
# ---------------------------------------------------------------------------
class TrustedContact(Base):
    __tablename__ = "trusted_contacts"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    relationship_label = Column("relationship", String(60), nullable=False)
    phone_masked = Column(String(48), nullable=False)
    priority = Column(Integer, default=1)
    notify_preemptive = Column(Boolean, default=True)
    notify_restored = Column(Boolean, default=True)
    notify_sos = Column(Boolean, default=True)
    share_live_location = Column(Boolean, default=True)
    last_ack = Column(String(200), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("UserAccount", back_populates="contacts")


# ---------------------------------------------------------------------------
# 4. Saved Routes & Network Intelligence Tables
# ---------------------------------------------------------------------------
class NetworkOperator(Base):
    __tablename__ = "network_operators"

    id = Column(String(32), primary_key=True)  # airtel | jio | bsnl | vi
    name = Column(String(32), unique=True, nullable=False, index=True)
    color_hex = Column(String(16), nullable=False)
    avg_signal_dbm = Column(Integer, nullable=False)
    availability_pct = Column(Float, nullable=False)
    hill_reliability_pct = Column(Float, nullable=False)
    avg_speed_mbps = Column(Float, nullable=False)
    latency_ms = Column(Integer, nullable=False)
    dead_zones_per_100km = Column(Float, nullable=False)
    tech_mix_json = Column(Text, nullable=False, default="{}")
    is_demo = Column(Boolean, default=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    coverage_records = relationship("NetworkCoverageRecord", back_populates="operator_ref")
    signal_records = relationship("SignalHistory", back_populates="operator_ref")


class SavedRoute(Base):
    __tablename__ = "saved_routes"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(160), nullable=False)
    origin = Column(String(160), nullable=False)
    destination = Column(String(160), nullable=False)
    distance_km = Column(Float, nullable=False)
    eta_minutes = Column(Integer, nullable=False)
    network_risk_score = Column(Integer, nullable=False)
    safety_score = Column(Integer, default=80)
    dead_zone_count = Column(Integer, default=0)
    recommended_operator = Column(String(32), default="Airtel")
    terrain = Column(String(160), default="Mixed Corridor")
    is_alternative = Column(Boolean, default=False)
    is_saved = Column(Boolean, default=True)
    last_travelled = Column(String(64), nullable=True)
    segments_json = Column(Text, nullable=False, default="[]")
    is_demo = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("UserAccount", back_populates="routes")
    coverage_records = relationship("NetworkCoverageRecord", back_populates="route", cascade="all, delete-orphan")
    dead_zones = relationship("NetworkDeadZone", back_populates="route", cascade="all, delete-orphan")
    journeys = relationship("JourneyHistory", back_populates="route")


class NetworkCoverageRecord(Base):
    __tablename__ = "network_coverage_records"

    id = Column(String(64), primary_key=True, index=True)
    route_id = Column(String(64), ForeignKey("saved_routes.id", ondelete="CASCADE"), nullable=False, index=True)
    operator_id = Column(String(32), ForeignKey("network_operators.id", ondelete="SET NULL"), nullable=True, index=True)
    segment_name = Column(String(160), nullable=False)
    start_km = Column(Float, nullable=False)
    end_km = Column(Float, nullable=False)
    technology = Column(String(16), nullable=False)
    quality = Column(String(24), nullable=False)  # excellent | moderate | weak | no_signal
    signal_dbm = Column(Integer, nullable=True)
    confidence = Column(Float, default=0.8)
    elevation_m = Column(Integer, default=300)
    approx_lat = Column(Float, nullable=False)  # rounded to 2 decimals for privacy
    approx_lng = Column(Float, nullable=False)
    data_source = Column(String(64), default="Predicted (AI Demo Model)")
    note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    route = relationship("SavedRoute", back_populates="coverage_records")
    operator_ref = relationship("NetworkOperator", back_populates="coverage_records")


class NetworkDeadZone(Base):
    __tablename__ = "network_dead_zones"

    id = Column(String(64), primary_key=True, index=True)
    route_id = Column(String(64), ForeignKey("saved_routes.id", ondelete="CASCADE"), nullable=True, index=True)
    name = Column(String(160), nullable=False)
    route_label = Column(String(160), nullable=False)
    start_km = Column(Float, default=0.0)
    end_km = Column(Float, default=0.0)
    est_duration_min = Column(Integer, default=12)
    avg_signal_dbm = Column(Integer, default=-120)
    report_count = Column(Integer, default=1)
    confidence = Column(Float, default=0.78)
    risk_level = Column(String(24), default="High")  # Low | Moderate | High | Critical
    recovery_point = Column(String(160), nullable=True)
    approx_lat = Column(Float, nullable=False)
    approx_lng = Column(Float, nullable=False)
    data_source = Column(String(64), default="Community Report (Demo)")
    created_at = Column(DateTime(timezone=True), default=utcnow)

    route = relationship("SavedRoute", back_populates="dead_zones")


class SignalHistory(Base):
    __tablename__ = "signal_history"

    id = Column(String(64), primary_key=True, index=True)
    operator_id = Column(String(32), ForeignKey("network_operators.id", ondelete="SET NULL"), nullable=True, index=True)
    operator_name = Column(String(32), nullable=False, index=True)
    route_id = Column(String(64), ForeignKey("saved_routes.id", ondelete="SET NULL"), nullable=True, index=True)
    sample_label = Column(String(64), nullable=False)
    km_marker = Column(Float, default=0.0)
    signal_dbm = Column(Integer, nullable=False)
    technology = Column(String(16), default="4G")
    quality = Column(String(24), default="moderate")
    data_source = Column(String(64), default="Demo Corridor Sample")
    recorded_at = Column(DateTime(timezone=True), default=utcnow)

    operator_ref = relationship("NetworkOperator", back_populates="signal_records")


# ---------------------------------------------------------------------------
# 5. Journey History, Check-ins & Travel Stats
# ---------------------------------------------------------------------------
class JourneyHistory(Base):
    __tablename__ = "journey_history"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    route_id = Column(String(64), ForeignKey("saved_routes.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(160), nullable=False)
    route_name = Column(String(160), nullable=False)
    journey_date = Column(String(32), nullable=False)
    distance_km = Column(Float, nullable=False)
    duration_min = Column(Integer, nullable=False)
    availability_pct = Column(Integer, default=85)
    dead_zones_crossed = Column(Integer, default=0)
    mood = Column(String(32), default="Serene")
    highlight = Column(Text, nullable=False)
    notes = Column(Text, default="")
    is_demo = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("UserAccount", back_populates="journeys")
    route = relationship("SavedRoute", back_populates="journeys")


class JourneyCheckin(Base):
    __tablename__ = "journey_checkins"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    location_label = Column(String(200), nullable=False)
    location_source = Column(String(64), default="user_confirmed_checkpoint")
    status = Column(String(32), default="sent")  # sent | pending
    note = Column(Text, default="Safe check-in confirmed.")
    timer_minutes = Column(Integer, nullable=True)
    recipients_json = Column(Text, default="[]")
    is_demo = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("UserAccount", back_populates="checkins")


class TravelStatistics(Base):
    __tablename__ = "travel_statistics"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    total_distance_km = Column(Float, default=0.0)
    total_journeys = Column(Integer, default=0)
    avg_availability_pct = Column(Float, default=86.0)
    dead_zones_discovered = Column(Integer, default=0)
    completed_safely = Column(Integer, default=0)
    weekly_summary_json = Column(Text, default="[]")
    is_demo = Column(Boolean, default=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user = relationship("UserAccount", back_populates="travel_stats")


# ---------------------------------------------------------------------------
# 6. Network Alerts, Emergency SOS & Delivery Status
# ---------------------------------------------------------------------------
class NetworkAlert(Base):
    __tablename__ = "network_alerts"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    alert_type = Column(String(48), nullable=False)  # dead_zone_warning | restored | weak_signal | battery
    severity = Column(String(24), default="warning")
    title = Column(String(160), nullable=False)
    body = Column(Text, nullable=False)
    route_name = Column(String(160), nullable=True)
    location_label = Column(String(200), nullable=True)
    is_demo = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("UserAccount", back_populates="network_alerts")


class EmergencySosRecord(Base):
    __tablename__ = "emergency_sos_records"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    idempotency_key = Column(String(96), unique=True, nullable=True, index=True)
    event_type = Column(String(48), nullable=False, default="SOS")  # SOS | Pre-emptive Alert | Network Restored | Check-in
    status = Column(String(32), nullable=False, default="Pending")  # Sending | Sent | Pending | Failed | Delivered
    channel = Column(String(64), nullable=False, default="Local Offline Retry Queue")
    location_label = Column(String(200), nullable=False)
    location_source = Column(String(64), nullable=False, default="cell_tower_estimate")
    accuracy_meters = Column(Integer, nullable=True)
    lat = Column(Float, nullable=True)
    lng = Column(Float, nullable=True)
    maps_url = Column(Text, nullable=True)
    user_name = Column(String(120), nullable=True)
    journey_status = Column(String(64), nullable=True)
    network_status = Column(String(64), nullable=True)
    battery_pct = Column(Integer, nullable=True)
    audit_log_json = Column(Text, nullable=True)
    message = Column(Text, nullable=False)
    recipients_json = Column(Text, default="[]")
    attempts = Column(Integer, default=1)
    is_resolved = Column(Boolean, default=False)
    honest_note = Column(Text, default="")
    is_demo = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("UserAccount", back_populates="sos_records")
    delivery_statuses = relationship(
        "EmergencyDeliveryStatus", back_populates="sos_record", cascade="all, delete-orphan"
    )


class EmergencyDeliveryStatus(Base):
    __tablename__ = "emergency_delivery_status"

    id = Column(String(64), primary_key=True, index=True)
    sos_record_id = Column(
        String(64), ForeignKey("emergency_sos_records.id", ondelete="CASCADE"), nullable=False, index=True
    )
    recipient_name = Column(String(120), nullable=False)
    channel = Column(String(64), nullable=False)
    # HONESTY RULE: Never fabricate 'Delivered' without real carrier/FCM receipt!
    status = Column(String(32), nullable=False, default="Pending")
    attempt_number = Column(Integer, default=1)
    honest_note = Column(Text, default="")
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    sos_record = relationship("EmergencySosRecord", back_populates="delivery_statuses")


# Kept for backwards compatibility with existing pre-migration table
class EmergencyEvent(Base):
    __tablename__ = "emergency_events"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type = Column(String(48), nullable=False)
    status = Column(String(32), nullable=False)
    channel = Column(String(48), nullable=False)
    location_label = Column(String(200), nullable=False)
    location_source = Column(String(64), nullable=False, default="cell_tower_estimate")
    accuracy_meters = Column(Integer, nullable=True)
    message = Column(Text, nullable=False)
    attempts = Column(Integer, default=1)
    is_demo = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


# ---------------------------------------------------------------------------
# 7. Achievements, Memories, Postcards & Notifications
# ---------------------------------------------------------------------------
class Achievement(Base):
    __tablename__ = "achievements"
    __table_args__ = (UniqueConstraint("user_id", "badge_key", name="uq_user_badge"),)

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    badge_key = Column(String(48), nullable=False)
    title = Column(String(120), nullable=False)
    description = Column(Text, nullable=False)
    category = Column(String(48), nullable=False)
    progress = Column(Integer, default=0)
    target = Column(Integer, default=1)
    unlocked = Column(Boolean, default=False)
    unlocked_at = Column(String(48), nullable=True)
    icon = Column(String(32), default="compass")

    user = relationship("UserAccount", back_populates="achievements")


class TravelMemory(Base):
    __tablename__ = "travel_memories"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(160), nullable=False)
    location = Column(String(160), nullable=False)
    memory_date = Column(String(48), nullable=False)
    caption = Column(Text, default="")
    palette_json = Column(Text, default='["#DCECE0","#7A9E7E","#3E7B78"]')
    signal_tag = Column(String(24), default="moderate")
    image_url = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("UserAccount", back_populates="memories")


class TravelPostcard(Base):
    __tablename__ = "travel_postcards"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(160), nullable=False)
    route_label = Column(String(160), nullable=False)
    message = Column(Text, nullable=False)
    stamp = Column(String(80), nullable=False)
    theme = Column(String(24), default="forest")
    distance_km = Column(Float, default=0.0)
    safety_score = Column(Integer, default=80)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("UserAccount", back_populates="postcards")


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(32), default="info")
    title = Column(String(160), nullable=False)
    body = Column(Text, nullable=False)
    severity = Column(String(24), default="info")
    link = Column(String(120), nullable=True)
    is_read = Column(Boolean, default=False)
    timestamp_label = Column(String(48), default="Just now")
    is_demo = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("UserAccount", back_populates="notifications")


# ---------------------------------------------------------------------------
# 8. User Privacy Settings & Theme Settings
# ---------------------------------------------------------------------------
class UserPrivacySettings(Base):
    __tablename__ = "user_privacy_settings"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    location_sharing_consent = Column(Boolean, default=True)
    community_data_consent = Column(Boolean, default=False)
    auto_preemptive_alerts = Column(Boolean, default=True)
    auto_network_restored_alert = Column(Boolean, default=True)
    low_battery_alert_enabled = Column(Boolean, default=True)
    low_battery_threshold = Column(Integer, default=25)
    share_approximate_only = Column(Boolean, default=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user = relationship("UserAccount", back_populates="privacy_settings")


class UserThemeSettings(Base):
    __tablename__ = "user_theme_settings"

    id = Column(String(64), primary_key=True, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    palette = Column(String(32), default="cream")
    reduced_motion = Column(Boolean, default=False)
    show_net_buddy = Column(Boolean, default=True)
    show_animated_world = Column(Boolean, default=True)
    show_demo_banner = Column(Boolean, default=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user = relationship("UserAccount", back_populates="theme_settings")


# ---------------------------------------------------------------------------
# 9. Community Network Reports (reuses existing community_measurements table!)
# ---------------------------------------------------------------------------
class CommunityMeasurement(Base):
    """Data-minimized community coverage report (no GPS, approximate cell area only)."""

    __tablename__ = "community_measurements"

    id = Column(String(64), primary_key=True, index=True)
    contributor_alias = Column(String(64), nullable=False, default="Anonymous Explorer")
    operator = Column(String(32), nullable=False, index=True)
    technology = Column(String(16), nullable=False)
    signal_dbm = Column(Integer, nullable=True)
    quality = Column(String(24), nullable=False)
    throughput_mbps = Column(Float, nullable=True)
    latency_ms = Column(Integer, nullable=True)
    packet_loss_pct = Column(Float, nullable=True)
    area_label = Column(String(160), nullable=False)
    approx_lat = Column(Float, nullable=False)  # rounded to 2 decimal places (~1.1 km grid)
    approx_lng = Column(Float, nullable=False)
    data_quality = Column(String(48), default="Community Submitted")
    data_source = Column(String(32), default="consented_user_report")
    is_demo = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)


# ---------------------------------------------------------------------------
# 10. Verified Drive-Test CSV Imports (strictly separate from demo/synthetic data)
# ---------------------------------------------------------------------------
class DriveTestMeasurement(Base):
    """Validated real signal logs imported from Android drive-test CSV files or native telemetry."""

    __tablename__ = "drive_test_measurements"

    id = Column(String(64), primary_key=True, index=True)
    dedup_hash = Column(String(64), unique=True, nullable=False, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    batch_id = Column(String(64), nullable=False, index=True)
    operator = Column(String(32), nullable=False, index=True)
    technology = Column(String(16), nullable=False, index=True)
    metric_type = Column(String(24), nullable=True)  # NR_SSRSRP | LTE_RSRP | UMTS_RSCP | GSM_RSSI | NONE
    signal_dbm = Column(Integer, nullable=True)
    rsrq_db = Column(Float, nullable=True)
    sinr_db = Column(Float, nullable=True)
    quality = Column(String(24), nullable=False)
    measurement_quality = Column(String(16), nullable=True)  # high | medium | low | invalid
    sim_slot = Column(Integer, nullable=True)
    subscription_id = Column(Integer, nullable=True)
    mcc = Column(String(8), nullable=True)
    mnc = Column(String(8), nullable=True)
    cell_id_hash = Column(String(64), nullable=True)
    location_accuracy_m = Column(Float, nullable=True)
    android_sdk_int = Column(Integer, nullable=True)
    device_model = Column(String(96), nullable=True)
    service_state = Column(String(32), nullable=True)
    is_registered = Column(Boolean, nullable=True)
    is_serving_cell = Column(Boolean, nullable=True)
    lat = Column(Float, nullable=False, index=True)
    lng = Column(Float, nullable=False, index=True)
    measured_at = Column(DateTime(timezone=True), nullable=False, index=True)
    source_type = Column(String(32), nullable=False, default="drive_test_csv")
    is_demo = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)


def check_db_connection() -> bool:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


def init_db() -> None:
    Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
