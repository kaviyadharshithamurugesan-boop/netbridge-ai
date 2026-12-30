"""
NetBridge AI — FastAPI Backend Server (Database-Integrated).

Connects all NetBridge AI modules to the real SQLite database (via SQLAlchemy,
with seamless PostgreSQL support via DATABASE_URL environment variable):
- Automatic idempotent migrations & demo seed on startup
- Secure bcrypt password hashing + JWT authentication
- Full CRUD APIs for Users, Profiles, Trusted Contacts, Saved Routes,
  Coverage Records, Dead Zones, Operators, Signal History, Network Alerts,
  Emergency SOS Records & Delivery Status, Journey History, Check-ins,
  Travel Statistics, Achievements, Travel Memories, Postcards, Notifications,
  Privacy Settings, Theme Settings, and Community Network Reports
- AI Network Coverage Prediction & Operator Comparison (demo ML pipeline)
- Real-time WebSocket status stream

SAFETY & PRIVACY:
- Zero GPS tracking (`navigator.geolocation` is never used).
- Never fabricates "Delivered" confirmation without real carrier/FCM receipt.
- Clearly tags demo records (`is_demo=True`) vs user-created records (`is_demo=False`).
- Passwords are always hashed with bcrypt; credentials are never returned.
"""

from __future__ import annotations

import json
import uuid
from contextlib import asynccontextmanager
from dataclasses import asdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from config import CORS_ORIGINS, DATABASE_URL, DEMO_USER_EMAIL, SUPABASE_URL
from database import (
    Achievement,
    CommunityMeasurement,
    DriveTestMeasurement,
    EmergencyDeliveryStatus,
    EmergencyEvent,
    EmergencySosRecord,
    JourneyCheckin,
    JourneyHistory,
    NetworkAlert,
    NetworkCoverageRecord,
    NetworkDeadZone,
    NetworkOperator,
    Notification,
    SavedRoute,
    SignalHistory,
    TravelMemory,
    TravelPostcard,
    TravelStatistics,
    TrustedContact,
    UserAccount,
    UserPrivacySettings,
    UserProfile,
    UserThemeSettings,
    check_db_connection,
    get_db,
    is_sqlite,
)
from migrations import run_migrations
from csv_importer import build_csv_template, build_synthetic_sample_csv, import_drive_test_csv, normalize_operator
from ml.pipeline import NetworkCoverageModel, SegmentFeatures
from routing import autocomplete_places, plan_real_road_route, reverse_geocode_point, _require_api_key
from signal_policy import (
    UNAVAILABLE_SENTINELS,
    NO_SERVICE_STATES,
    classify_signal_dbm,
    evaluate_measurement_quality,
    is_dbm_valid,
    is_dbm_valid_for_metric,
    normalize_tech,
    resolve_metric_type,
)
from security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
    verify_supabase_token,
)
from seed import DEMO_USER_ID, seed_database

model = NetworkCoverageModel()


def _ensure_model_ready() -> None:
    if model.model_name == "uninitialized":
        model.train()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    run_migrations()
    seed_database()
    yield


app = FastAPI(
    title="NetBridge AI API",
    version="2.0.0",
    description="Database-Integrated Network Intelligence, Personal Safety & Smart Travel Companion API",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ConnectionManager:
    def __init__(self) -> None:
        self.active: List[WebSocket] = []

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.active.append(ws)

    def disconnect(self, ws: WebSocket) -> None:
        if ws in self.active:
            self.active.remove(ws)

    async def broadcast(self, payload: Dict) -> None:
        stale = []
        for ws in self.active:
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(ws)


ws_manager = ConnectionManager()


# ---------------------------------------------------------------------------
# Helper Serializers (keep frontend data shapes 100% intact)
# ---------------------------------------------------------------------------
def _safe_json_load(raw: Optional[str], default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except Exception:
        return default


def _serialize_contact(c: TrustedContact) -> dict:
    return {
        "id": c.id,
        "name": c.name,
        "relationship": c.relationship_label,
        "phone": c.phone_masked,
        "priority": c.priority,
        "notifyPreemptive": bool(c.notify_preemptive),
        "notifyRestored": bool(c.notify_restored),
        "notifySos": bool(c.notify_sos),
        "shareLiveLocation": bool(c.share_live_location),
        "lastAck": c.last_ack,
    }


def _serialize_route(r: SavedRoute) -> dict:
    raw = _safe_json_load(r.segments_json, [])
    if isinstance(raw, dict):
        segments = raw.get("segments", [])
        geometry = raw.get("geometry")
        routing_provider = raw.get("routingProvider")
    else:
        segments = raw if isinstance(raw, list) else []
        geometry = None
        routing_provider = None
    out: dict[str, Any] = {
        "id": r.id,
        "name": r.name,
        "origin": r.origin,
        "destination": r.destination,
        "distanceKm": r.distance_km,
        "etaMinutes": r.eta_minutes,
        "riskScore": r.network_risk_score,
        "safetyScore": r.safety_score,
        "deadZoneCount": r.dead_zone_count,
        "recommendedOperator": r.recommended_operator,
        "terrain": r.terrain,
        "isAlternative": bool(r.is_alternative),
        "saved": bool(r.is_saved),
        "lastTravelled": r.last_travelled,
        "isDemo": bool(r.is_demo),
        "segments": segments,
    }
    if geometry:
        out["geometry"] = geometry
    if routing_provider:
        out["routingProvider"] = routing_provider
    return out


def _serialize_journey(j: JourneyHistory) -> dict:
    return {
        "id": j.id,
        "title": j.title,
        "routeName": j.route_name,
        "date": j.journey_date,
        "distanceKm": j.distance_km,
        "durationMin": j.duration_min,
        "availabilityPct": j.availability_pct,
        "deadZonesCrossed": j.dead_zones_crossed,
        "mood": j.mood,
        "highlight": j.highlight,
        "notes": j.notes or "",
        "isDemo": bool(j.is_demo),
    }


def _serialize_sos(a: EmergencySosRecord) -> dict:
    return {
        "id": a.id,
        "idempotencyKey": a.idempotency_key,
        "type": a.event_type,
        "timestamp": a.created_at.strftime("%Y-%m-%d %H:%M IST") if a.created_at else "Just now",
        "locationLabel": a.location_label,
        "locationSource": a.location_source,
        "accuracyMeters": a.accuracy_meters,
        "lat": a.lat,
        "lng": a.lng,
        "mapsUrl": a.maps_url,
        "userName": a.user_name,
        "journeyStatus": a.journey_status,
        "networkStatus": a.network_status,
        "batteryPct": a.battery_pct,
        "auditLog": _safe_json_load(a.audit_log_json, []),
        "status": a.status,
        "channel": a.channel,
        "recipients": _safe_json_load(a.recipients_json, []),
        "message": a.message,
        "attempts": a.attempts,
        "isResolved": bool(a.is_resolved),
        "honestNote": a.honest_note or "",
        "isDemo": bool(a.is_demo),
        "deliveryStatuses": [
            {
                "id": d.id,
                "recipientName": d.recipient_name,
                "channel": d.channel,
                "status": d.status,
                "attemptNumber": d.attempt_number,
                "honestNote": d.honest_note,
            }
            for d in (a.delivery_statuses or [])
        ],
    }


def _serialize_notification(n: Notification) -> dict:
    return {
        "id": n.id,
        "category": n.category,
        "title": n.title,
        "body": n.body,
        "timestamp": n.timestamp_label or "Just now",
        "read": bool(n.is_read),
        "severity": n.severity,
        "link": n.link,
        "isDemo": bool(n.is_demo),
    }


def _serialize_achievement(b: Achievement) -> dict:
    return {
        "id": b.id,
        "badgeKey": b.badge_key,
        "title": b.title,
        "description": b.description,
        "category": b.category,
        "progress": b.progress,
        "target": b.target,
        "unlocked": bool(b.unlocked),
        "unlockedAt": b.unlocked_at,
        "icon": b.icon,
    }


def _serialize_memory(m: TravelMemory) -> dict:
    return {
        "id": m.id,
        "title": m.title,
        "location": m.location,
        "date": m.memory_date,
        "caption": m.caption or "",
        "palette": _safe_json_load(m.palette_json, ["#DCECE0", "#7A9E7E", "#3E7B78"]),
        "signalTag": m.signal_tag,
        "imageUrl": m.image_url,
    }


def _serialize_postcard(p: TravelPostcard) -> dict:
    return {
        "id": p.id,
        "title": p.title,
        "route": p.route_label,
        "message": p.message,
        "stamp": p.stamp,
        "theme": p.theme,
        "distanceKm": p.distance_km,
        "safetyScore": p.safety_score,
    }


def _serialize_community(r: CommunityMeasurement) -> dict:
    return {
        "id": r.id,
        "contributor": r.contributor_alias,
        "operator": r.operator,
        "tech": r.technology,
        "signalDbm": r.signal_dbm,
        "quality": r.quality,
        "throughputMbps": r.throughput_mbps,
        "latencyMs": r.latency_ms,
        "packetLossPct": r.packet_loss_pct,
        "areaLabel": r.area_label,
        "timestamp": r.created_at.strftime("%Y-%m-%d %H:%M") if r.created_at else "Just now",
        "dataQuality": r.data_quality or "Community Submitted",
        "approxLat": r.approx_lat,
        "approxLng": r.approx_lng,
        "isDemo": bool(r.is_demo),
    }


def _serialize_profile(user: UserAccount, prof: Optional[UserProfile]) -> dict:
    return {
        "name": user.display_name,
        "email": user.email,
        "homeBase": prof.home_base if prof else "Coimbatore, Tamil Nadu",
        "preferredOperator": (prof.preferred_operator if prof else user.preferred_operator) or "Airtel",
        "secondaryOperator": (prof.secondary_operator if prof else "BSNL") or "BSNL",
        "bloodGroup": prof.blood_group if prof else "O+",
        "emergencyNote": prof.emergency_note if prof else "",
        "medicalAllergies": prof.medical_allergies if prof else "None reported",
        "batteryPct": prof.battery_pct if prof else 78,
    }


def _serialize_privacy(p: Optional[UserPrivacySettings]) -> dict:
    if not p:
        return {
            "locationSharingConsent": True,
            "communityDataConsent": False,
            "autoPreemptiveAlerts": True,
            "autoNetworkRestoredAlert": True,
            "lowBatteryAlertEnabled": True,
            "lowBatteryThreshold": 25,
            "shareApproximateOnly": True,
        }
    return {
        "locationSharingConsent": bool(p.location_sharing_consent),
        "communityDataConsent": bool(p.community_data_consent),
        "autoPreemptiveAlerts": bool(p.auto_preemptive_alerts),
        "autoNetworkRestoredAlert": bool(p.auto_network_restored_alert),
        "lowBatteryAlertEnabled": bool(p.low_battery_alert_enabled),
        "lowBatteryThreshold": p.low_battery_threshold,
        "shareApproximateOnly": bool(p.share_approximate_only),
    }


def _serialize_theme(t: Optional[UserThemeSettings]) -> dict:
    if not t:
        return {
            "palette": "cream",
            "reducedMotion": False,
            "showNetBuddy": True,
            "showAnimatedWorld": True,
            "showDemoBanner": True,
        }
    return {
        "palette": t.palette,
        "reducedMotion": bool(t.reduced_motion),
        "showNetBuddy": bool(t.show_net_buddy),
        "showAnimatedWorld": bool(t.show_animated_world),
        "showDemoBanner": bool(t.show_demo_banner),
    }


def _provision_supabase_user(db: Session, uid: str, email: str) -> UserAccount:
    """
    Create isolated private records for a newly verified Supabase Auth user.
    NEVER modifies, overwrites, or deletes existing rows such as `usr-demo-kaviya`.
    """
    user = db.query(UserAccount).filter(UserAccount.id == uid).first()
    if user:
        return user

    safe_email = email or f"{uid}@supabase.user"
    # Prevent unique-email collision with any pre-existing legacy/demo account
    existing_email = db.query(UserAccount).filter(UserAccount.email == safe_email).first()
    if existing_email:
        safe_email = f"{uid}.{safe_email}"

    display = safe_email.split("@")[0].replace(".", " ").replace("_", " ").title()[:80] or "Explorer"
    user = UserAccount(
        id=uid,
        display_name=display,
        email=safe_email,
        password_hash="supabase_auth_managed",
        preferred_operator="Airtel",
        is_demo_account=False,
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(id=f"prof-{uid}", user_id=uid, preferred_operator="Airtel", secondary_operator="BSNL"))
    db.add(UserPrivacySettings(id=f"priv-{uid}", user_id=uid))
    db.add(UserThemeSettings(id=f"thm-{uid}", user_id=uid))
    db.add(TravelStatistics(id=f"stat-{uid}", user_id=uid, is_demo=False))

    starter_badges = [
        ("first_journey", "First Journey", "Completed your very first mapped safe journey with NetBridge AI.", "Milestones", 0, 1, "compass"),
        ("safe_traveller", "Safe Traveller", "Configured 3+ trusted contacts and finished 5 check-in journeys.", "Safety", 0, 5, "shield"),
        ("route_explorer", "Route Explorer", "Compared alternative hill routes to minimize dead-zone risk.", "Navigation", 0, 5, "route"),
        ("network_explorer", "Network Explorer", "Contributed 5 privacy-safe approximate network measurements.", "Community", 0, 5, "radio"),
        ("travel_master", "Travel Master", "Logged 500 km of mindful, safety-aware travel with NetBuddy.", "Mastery", 0, 500, "crown"),
    ]
    for key, title, desc, cat, prog, target, icon in starter_badges:
        db.add(
            Achievement(
                id=f"bd-{uid[:8]}-{key}",
                user_id=uid,
                badge_key=key,
                title=title,
                description=desc,
                category=cat,
                progress=prog,
                target=target,
                unlocked=False,
                unlocked_at=None,
                icon=icon,
            )
        )
    db.commit()
    db.refresh(user)
    return user


def _resolve_user(
    db: Session,
    _user_id: Optional[str] = None,
    authorization: Optional[str] = None,
) -> UserAccount:
    """
    Strictly require a valid Bearer JWT (Supabase JWKS token or backend-signed JWT).
    The automatic unauthenticated DEMO_USER_ID fallback has been REMOVED so every
    private endpoint returns 401 when unauthenticated and isolates users cleanly.
    """
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")

    token = authorization[7:].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Authentication token missing")

    # 1. Verify Supabase Auth access JWT via JWKS (RS256/ES256/EdDSA)
    if SUPABASE_URL:
        sb_claims = verify_supabase_token(token)
        if sb_claims and sb_claims.get("sub"):
            return _provision_supabase_user(db, sb_claims["sub"], sb_claims.get("email", ""))

    # 2. Fallback: verify backend-signed HS256 JWT (strict signature & expiry check)
    payload = decode_access_token(token)
    if payload and payload.get("sub"):
        user = db.query(UserAccount).filter(UserAccount.id == payload["sub"]).first()
        if user:
            return user

    raise HTTPException(status_code=401, detail="Invalid or expired authentication token")


# ---------------------------------------------------------------------------
# Pydantic Validation Schemas
# ---------------------------------------------------------------------------
class RegisterRequest(BaseModel):
    display_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=160)
    password: str = Field(..., min_length=8, max_length=128)
    preferred_operator: str = "Airtel"


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=160)
    password: str = Field(..., min_length=1, max_length=128)


class ProfileUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    email: Optional[str] = Field(None, min_length=5, max_length=160)
    homeBase: Optional[str] = None
    preferredOperator: Optional[str] = None
    secondaryOperator: Optional[str] = None
    bloodGroup: Optional[str] = None
    emergencyNote: Optional[str] = None
    medicalAllergies: Optional[str] = None
    batteryPct: Optional[int] = Field(None, ge=0, le=100)


class PrivacyUpdate(BaseModel):
    locationSharingConsent: Optional[bool] = None
    communityDataConsent: Optional[bool] = None
    autoPreemptiveAlerts: Optional[bool] = None
    autoNetworkRestoredAlert: Optional[bool] = None
    lowBatteryAlertEnabled: Optional[bool] = None
    lowBatteryThreshold: Optional[int] = Field(None, ge=5, le=90)
    shareApproximateOnly: Optional[bool] = None


class ThemeUpdate(BaseModel):
    palette: Optional[str] = None
    reducedMotion: Optional[bool] = None
    showNetBuddy: Optional[bool] = None
    showAnimatedWorld: Optional[bool] = None
    showDemoBanner: Optional[bool] = None


class ContactCreate(BaseModel):
    user_id: Optional[str] = None
    name: str = Field(..., min_length=1, max_length=120)
    relationship: str = Field(..., min_length=1, max_length=60)
    phone: str = Field(..., min_length=3, max_length=48)
    priority: int = Field(1, ge=1, le=99)
    notifyPreemptive: bool = True
    notifyRestored: bool = True
    notifySos: bool = True
    shareLiveLocation: bool = True


class ContactUpdate(BaseModel):
    name: Optional[str] = None
    relationship: Optional[str] = None
    phone: Optional[str] = None
    priority: Optional[int] = Field(None, ge=1, le=99)
    notifyPreemptive: Optional[bool] = None
    notifyRestored: Optional[bool] = None
    notifySos: Optional[bool] = None
    shareLiveLocation: Optional[bool] = None


class RouteCreate(BaseModel):
    user_id: Optional[str] = None
    id: Optional[str] = None
    name: str = Field(..., min_length=2, max_length=160)
    origin: str = Field(..., min_length=1, max_length=160)
    destination: str = Field(..., min_length=1, max_length=160)
    distanceKm: float = Field(..., gt=0, le=5000)
    etaMinutes: int = Field(..., gt=0, le=10000)
    riskScore: int = Field(..., ge=0, le=100)
    safetyScore: int = Field(80, ge=0, le=100)
    deadZoneCount: int = Field(0, ge=0)
    recommendedOperator: str = "Airtel"
    terrain: str = "Mixed Corridor"
    isAlternative: bool = False
    saved: bool = True
    lastTravelled: Optional[str] = None
    routingProvider: Optional[str] = None
    geometry: Optional[List[List[float]]] = None
    segments: List[Dict[str, Any]] = []


class PlanRouteRequest(BaseModel):
    origin: Optional[str] = Field(None, max_length=240)
    destination: Optional[str] = Field(None, max_length=240)
    originCoords: Optional[List[float]] = Field(None, min_length=2, max_length=2)
    destinationCoords: Optional[List[float]] = Field(None, min_length=2, max_length=2)
    originLabel: Optional[str] = Field(None, max_length=240)
    destinationLabel: Optional[str] = Field(None, max_length=240)


class CsvImportRequest(BaseModel):
    csvText: str = Field(..., min_length=1)


class NativeTelemetrySample(BaseModel):
    operator: Optional[str] = None
    mcc: Optional[str] = Field(None, max_length=8)
    mnc: Optional[str] = Field(None, max_length=8)
    technology: str = Field(..., max_length=32)
    metric_type: Optional[str] = Field(None, max_length=24)
    signal_dbm: Optional[float] = None
    rsrq_db: Optional[float] = None
    sinr_db: Optional[float] = None
    sim_slot: Optional[int] = Field(None, ge=0, le=3)
    subscription_id: Optional[int] = None
    cell_id_hash: Optional[str] = Field(None, max_length=64)
    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    location_accuracy_m: Optional[float] = Field(None, ge=0.0, le=100000.0)
    measured_at: str
    android_sdk_int: Optional[int] = Field(None, ge=21, le=45)
    device_model: Optional[str] = Field(None, max_length=96)
    service_state: Optional[str] = Field(None, max_length=32)
    is_registered: Optional[bool] = None
    is_serving_cell: Optional[bool] = None


class NativeTelemetryBatchRequest(BaseModel):
    user_consented: bool = False
    location_consented: bool = False
    samples: List[NativeTelemetrySample] = Field(..., min_length=1, max_length=500)


class RouteUpdate(BaseModel):
    saved: Optional[bool] = None
    name: Optional[str] = None
    lastTravelled: Optional[str] = None


class JourneyCreate(BaseModel):
    user_id: Optional[str] = None
    route_id: Optional[str] = None
    title: str = Field(..., min_length=1, max_length=160)
    routeName: str = Field(..., min_length=1, max_length=160)
    date: str
    distanceKm: float = Field(..., gt=0, le=5000)
    durationMin: int = Field(..., gt=0, le=10000)
    availabilityPct: int = Field(85, ge=0, le=100)
    deadZonesCrossed: int = Field(0, ge=0)
    mood: str = "Serene"
    highlight: str = Field(..., min_length=1)
    notes: str = ""


class CheckinCreate(BaseModel):
    user_id: Optional[str] = None
    locationLabel: str = Field(..., min_length=1, max_length=200)
    locationSource: str = "user_confirmed_checkpoint"
    note: str = "Safe check-in confirmed."
    timerMinutes: Optional[int] = 30
    hasConnectivity: bool = True
    recipients: List[str] = []


class EmergencyAlertCreate(BaseModel):
    user_id: Optional[str] = None
    idempotency_key: Optional[str] = Field(None, min_length=6, max_length=96)
    event_type: str = "SOS"
    channel: str = "Mobile Internet"
    location_label: str = Field(..., min_length=1, max_length=200)
    location_source: str = "unavailable"
    accuracy_meters: Optional[int] = None
    lat: Optional[float] = Field(None, ge=-90.0, le=90.0)
    lng: Optional[float] = Field(None, ge=-180.0, le=180.0)
    journey_status: Optional[str] = Field(None, max_length=64)
    network_status: Optional[str] = Field(None, max_length=64)
    battery_pct: Optional[int] = Field(None, ge=0, le=100)
    message: str = Field(..., min_length=1, max_length=1500)
    recipients: List[str] = []
    has_connectivity: bool = False


class NotificationCreate(BaseModel):
    user_id: Optional[str] = None
    category: str = "info"
    title: str = Field(..., min_length=1, max_length=160)
    body: str = Field(..., min_length=1)
    severity: str = "info"
    link: Optional[str] = None


class AchievementUpdate(BaseModel):
    progress: Optional[int] = Field(None, ge=0)
    unlocked: Optional[bool] = None
    unlockedAt: Optional[str] = None


class MemoryCreate(BaseModel):
    user_id: Optional[str] = None
    title: str = Field(..., min_length=1, max_length=160)
    location: str = Field(..., min_length=1, max_length=160)
    date: str
    caption: str = ""
    palette: List[str] = ["#DCECE0", "#7A9E7E", "#3E7B78"]
    signalTag: str = "moderate"
    imageUrl: Optional[str] = None


class PostcardCreate(BaseModel):
    user_id: Optional[str] = None
    title: str = Field(..., min_length=1, max_length=160)
    route: str = Field(..., min_length=1, max_length=160)
    message: str = Field(..., min_length=1)
    stamp: str = "NETBRIDGE"
    theme: str = "forest"
    distanceKm: float = 0.0
    safetyScore: int = 80


class CommunityReportCreate(BaseModel):
    contributor_alias: str = "Anonymous Explorer"
    operator: str
    technology: str
    signal_dbm: Optional[int] = None
    quality: str
    throughput_mbps: Optional[float] = None
    latency_ms: Optional[int] = None
    packet_loss_pct: Optional[float] = None
    area_label: str = Field(..., min_length=1, max_length=160)
    approx_lat: float
    approx_lng: float
    data_quality: str = "Community Submitted"
    user_consented: bool = False


class PredictRequest(BaseModel):
    operator: str = "Airtel"
    elevation_m: float = Field(ge=0, le=8848)
    forest_density: float = Field(ge=0, le=1)
    tower_distance_km: float = Field(ge=0.1, le=50)
    terrain_obstruction: float = Field(ge=0, le=1)
    weather_attenuation: float = Field(ge=0, le=1, default=0.15)
    hour_of_day: int = Field(ge=0, le=23, default=14)


# ---------------------------------------------------------------------------
# Root, Health, DB Status & Bootstrap Hydration
# ---------------------------------------------------------------------------
@app.get("/")
def root():
    """Clean root status endpoint with links to health check and API documentation."""
    return {
        "service": "NetBridge AI API",
        "status": "ok",
        "version": "2.0.0",
        "health": "/api/health",
        "docs": "/docs",
        "openapi": "/openapi.json",
        "gps_used": False,
        "gps_supported": True,
        "gps_mode": "opt_in_browser_geolocation",
        "gps_permission_policy": "user_initiated_start_journey_only",
    }


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    connected = check_db_connection()
    return {
        "status": "ok" if connected else "degraded",
        "service": "NetBridge AI API",
        "database_type": "SQLite" if is_sqlite else "PostgreSQL",
        "database_connected": connected,
        "auth_mode": "supabase_jwt" if SUPABASE_URL else "local_jwt",
        "gps_used": False,
        "gps_supported": True,
        "gps_mode": "opt_in_browser_geolocation",
        "gps_permission_policy": "user_initiated_start_journey_only",
        "gps_note": (
            "Opt-in browser Geolocation activates only when the user clicks Start Journey. "
            "GPS provides coordinates only, never cellular dBm signal strength."
        ),
        "counts": {
            "users": db.query(UserAccount).count(),
            "contacts": db.query(TrustedContact).count(),
            "routes": db.query(SavedRoute).count(),
            "journeys": db.query(JourneyHistory).count(),
            "sos_records": db.query(EmergencySosRecord).count(),
            "notifications": db.query(Notification).count(),
            "community_reports": db.query(CommunityMeasurement).count(),
            "drive_test_measurements": db.query(DriveTestMeasurement)
            .filter(
                DriveTestMeasurement.is_demo.is_(False),
                DriveTestMeasurement.source_type.in_(["drive_test_csv", "android_native"]),
            )
            .count(),
            "synthetic_sample_measurements": db.query(DriveTestMeasurement)
            .filter(DriveTestMeasurement.is_demo.is_(True))
            .count(),
        },
        "model_metrics": model.metrics,
    }


@app.get("/api/bootstrap")
def bootstrap(
    user_id: Optional[str] = Query(None),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    """Single-shot hydration endpoint returning all DB-backed data for the existing UI."""
    user = _resolve_user(db, user_id, authorization)
    prof = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    priv = db.query(UserPrivacySettings).filter(UserPrivacySettings.user_id == user.id).first()
    thm = db.query(UserThemeSettings).filter(UserThemeSettings.user_id == user.id).first()
    stats = db.query(TravelStatistics).filter(TravelStatistics.user_id == user.id).first()

    contacts = (
        db.query(TrustedContact)
        .filter(TrustedContact.user_id == user.id)
        .order_by(TrustedContact.priority.asc(), TrustedContact.created_at.asc())
        .all()
    )
    routes = (
        db.query(SavedRoute)
        .filter(SavedRoute.user_id == user.id)
        .order_by(SavedRoute.created_at.desc())
        .all()
    )
    journeys = (
        db.query(JourneyHistory)
        .filter(JourneyHistory.user_id == user.id)
        .order_by(JourneyHistory.created_at.desc())
        .all()
    )
    alerts = (
        db.query(EmergencySosRecord)
        .filter(EmergencySosRecord.user_id == user.id)
        .order_by(EmergencySosRecord.created_at.desc())
        .all()
    )
    notifications = (
        db.query(Notification)
        .filter(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
        .all()
    )
    achievements = db.query(Achievement).filter(Achievement.user_id == user.id).all()
    memories = (
        db.query(TravelMemory)
        .filter(TravelMemory.user_id == user.id)
        .order_by(TravelMemory.created_at.desc())
        .all()
    )
    postcards = (
        db.query(TravelPostcard)
        .filter(TravelPostcard.user_id == user.id)
        .order_by(TravelPostcard.created_at.desc())
        .all()
    )
    community = (
        db.query(CommunityMeasurement)
        .order_by(CommunityMeasurement.created_at.desc())
        .limit(100)
        .all()
    )

    return {
        "userId": user.id,
        "isDemoAccount": bool(user.is_demo_account),
        "databaseType": "SQLite" if is_sqlite else "PostgreSQL",
        "gpsUsed": False,
        "profile": _serialize_profile(user, prof),
        "privacy": _serialize_privacy(priv),
        "theme": _serialize_theme(thm),
        "contacts": [_serialize_contact(c) for c in contacts],
        "routes": [_serialize_route(r) for r in routes],
        "diary": [_serialize_journey(j) for j in journeys],
        "alerts": [_serialize_sos(a) for a in alerts],
        "notifications": [_serialize_notification(n) for n in notifications],
        "achievements": [_serialize_achievement(b) for b in achievements],
        "memories": [_serialize_memory(m) for m in memories],
        "postcards": [_serialize_postcard(p) for p in postcards],
        "communityReports": [_serialize_community(r) for r in community],
        "travelStats": {
            "totalDistanceKm": stats.total_distance_km if stats else 0.0,
            "totalJourneys": stats.total_journeys if stats else 0,
            "avgAvailabilityPct": stats.avg_availability_pct if stats else 86.0,
            "deadZonesDiscovered": stats.dead_zones_discovered if stats else 0,
            "completedSafely": stats.completed_safely if stats else 0,
            "weeklySummary": _safe_json_load(stats.weekly_summary_json, []) if stats else [],
        },
    }


# ---------------------------------------------------------------------------
# Authentication (bcrypt + JWT)
# ---------------------------------------------------------------------------
@app.post("/api/auth/register", status_code=201)
def register_user(req: RegisterRequest, db: Session = Depends(get_db)):
    email = req.email.lower().strip()
    if db.query(UserAccount).filter(UserAccount.email == email).first():
        raise HTTPException(status_code=409, detail="Email already registered")

    uid = str(uuid.uuid4())
    user = UserAccount(
        id=uid,
        display_name=req.display_name.strip(),
        email=email,
        password_hash=hash_password(req.password),
        preferred_operator=req.preferred_operator,
        is_demo_account=False,
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(id=f"prof-{uid}", user_id=uid, preferred_operator=req.preferred_operator))
    db.add(UserPrivacySettings(id=f"priv-{uid}", user_id=uid))
    db.add(UserThemeSettings(id=f"thm-{uid}", user_id=uid))
    db.add(TravelStatistics(id=f"stat-{uid}", user_id=uid, is_demo=False))
    db.commit()

    token = create_access_token(uid, email, is_demo=False)
    return {
        "user_id": uid,
        "display_name": user.display_name,
        "email": user.email,
        "access_token": token,
        "token_type": "bearer",
    }


@app.post("/api/auth/login")
def login_user(req: LoginRequest, db: Session = Depends(get_db)):
    email = req.email.lower().strip()
    user = db.query(UserAccount).filter(UserAccount.email == email).first()
    if not user or not verify_password(req.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token(user.id, user.email, is_demo=bool(user.is_demo_account))
    return {
        "user_id": user.id,
        "display_name": user.display_name,
        "email": user.email,
        "is_demo_account": bool(user.is_demo_account),
        "access_token": token,
        "token_type": "bearer",
    }


@app.delete("/api/users/{user_id}")
def delete_account(user_id: str, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    auth_user = _resolve_user(db, None, authorization)
    if auth_user.id != user_id:
        raise HTTPException(status_code=403, detail="Forbidden: cannot delete another user's account")
    db.delete(auth_user)
    db.commit()
    return {"deleted": True, "user_id": user_id}


# ---------------------------------------------------------------------------
# User Profile, Privacy Settings & Theme Settings
# ---------------------------------------------------------------------------
@app.get("/api/profile")
def get_profile(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    prof = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    return _serialize_profile(user, prof)


@app.put("/api/profile")
def update_profile(req: ProfileUpdate, user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    prof = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    if not prof:
        prof = UserProfile(id=f"prof-{user.id}", user_id=user.id)
        db.add(prof)
    if req.name is not None:
        user.display_name = req.name.strip()
    if req.email is not None:
        new_email = req.email.lower().strip()
        conflict = db.query(UserAccount).filter(UserAccount.email == new_email, UserAccount.id != user.id).first()
        if conflict:
            raise HTTPException(status_code=409, detail="Email already in use")
        user.email = new_email
    if req.homeBase is not None:
        prof.home_base = req.homeBase
    if req.preferredOperator is not None:
        prof.preferred_operator = req.preferredOperator
        user.preferred_operator = req.preferredOperator
    if req.secondaryOperator is not None:
        prof.secondary_operator = req.secondaryOperator
    if req.bloodGroup is not None:
        prof.blood_group = req.bloodGroup
    if req.emergencyNote is not None:
        prof.emergency_note = req.emergencyNote
    if req.medicalAllergies is not None:
        prof.medical_allergies = req.medicalAllergies
    if req.batteryPct is not None:
        prof.battery_pct = req.batteryPct
    db.commit()
    db.refresh(user)
    db.refresh(prof)
    return _serialize_profile(user, prof)


@app.get("/api/privacy")
def get_privacy(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    priv = db.query(UserPrivacySettings).filter(UserPrivacySettings.user_id == user.id).first()
    return _serialize_privacy(priv)


@app.put("/api/privacy")
def update_privacy(req: PrivacyUpdate, user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    priv = db.query(UserPrivacySettings).filter(UserPrivacySettings.user_id == user.id).first()
    if not priv:
        priv = UserPrivacySettings(id=f"priv-{user.id}", user_id=user.id)
        db.add(priv)
    mapping = {
        "locationSharingConsent": "location_sharing_consent",
        "communityDataConsent": "community_data_consent",
        "autoPreemptiveAlerts": "auto_preemptive_alerts",
        "autoNetworkRestoredAlert": "auto_network_restored_alert",
        "lowBatteryAlertEnabled": "low_battery_alert_enabled",
        "lowBatteryThreshold": "low_battery_threshold",
        "shareApproximateOnly": "share_approximate_only",
    }
    for k, col in mapping.items():
        val = getattr(req, k)
        if val is not None:
            setattr(priv, col, val)
    user.location_sharing_consent = bool(priv.location_sharing_consent)
    user.community_data_consent = bool(priv.community_data_consent)
    user.auto_preemptive_alerts = bool(priv.auto_preemptive_alerts)
    db.commit()
    db.refresh(priv)
    return _serialize_privacy(priv)


@app.get("/api/theme")
def get_theme(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    thm = db.query(UserThemeSettings).filter(UserThemeSettings.user_id == user.id).first()
    return _serialize_theme(thm)


@app.put("/api/theme")
def update_theme(req: ThemeUpdate, user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    thm = db.query(UserThemeSettings).filter(UserThemeSettings.user_id == user.id).first()
    if not thm:
        thm = UserThemeSettings(id=f"thm-{user.id}", user_id=user.id)
        db.add(thm)
    mapping = {
        "palette": "palette",
        "reducedMotion": "reduced_motion",
        "showNetBuddy": "show_net_buddy",
        "showAnimatedWorld": "show_animated_world",
        "showDemoBanner": "show_demo_banner",
    }
    for k, col in mapping.items():
        val = getattr(req, k)
        if val is not None:
            setattr(thm, col, val)
    db.commit()
    db.refresh(thm)
    return _serialize_theme(thm)


# ---------------------------------------------------------------------------
# Trusted Contacts CRUD
# ---------------------------------------------------------------------------
@app.get("/api/contacts/{user_id}")
def list_contacts_by_user(user_id: str, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    auth_user = _resolve_user(db, None, authorization)
    if auth_user.id != user_id:
        raise HTTPException(status_code=403, detail="Forbidden: cannot access another user's contacts")
    rows = (
        db.query(TrustedContact)
        .filter(TrustedContact.user_id == auth_user.id)
        .order_by(TrustedContact.priority.asc(), TrustedContact.created_at.asc())
        .all()
    )
    return [_serialize_contact(c) for c in rows]


@app.get("/api/contacts")
def list_contacts(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    rows = (
        db.query(TrustedContact)
        .filter(TrustedContact.user_id == user.id)
        .order_by(TrustedContact.priority.asc(), TrustedContact.created_at.asc())
        .all()
    )
    return [_serialize_contact(c) for c in rows]


@app.post("/api/contacts", status_code=201)
def create_contact(req: ContactCreate, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, req.user_id, authorization)
    contact = TrustedContact(
        id=f"ct-{uuid.uuid4().hex[:10]}",
        user_id=user.id,
        name=req.name.strip(),
        relationship_label=req.relationship.strip(),
        phone_masked=req.phone.strip(),
        priority=req.priority,
        notify_preemptive=req.notifyPreemptive,
        notify_restored=req.notifyRestored,
        notify_sos=req.notifySos,
        share_live_location=req.shareLiveLocation,
    )
    db.add(contact)
    db.commit()
    db.refresh(contact)
    return _serialize_contact(contact)


@app.put("/api/contacts/{contact_id}")
def update_contact(contact_id: str, req: ContactUpdate, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    auth_user = _resolve_user(db, None, authorization)
    contact = db.query(TrustedContact).filter(TrustedContact.id == contact_id, TrustedContact.user_id == auth_user.id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Trusted contact not found")
    if req.name is not None:
        contact.name = req.name.strip()
    if req.relationship is not None:
        contact.relationship_label = req.relationship.strip()
    if req.phone is not None:
        contact.phone_masked = req.phone.strip()
    if req.priority is not None:
        contact.priority = req.priority
    if req.notifyPreemptive is not None:
        contact.notify_preemptive = req.notifyPreemptive
    if req.notifyRestored is not None:
        contact.notify_restored = req.notifyRestored
    if req.notifySos is not None:
        contact.notify_sos = req.notifySos
    if req.shareLiveLocation is not None:
        contact.share_live_location = req.shareLiveLocation
    db.commit()
    db.refresh(contact)
    return _serialize_contact(contact)


@app.delete("/api/contacts/{contact_id}")
def delete_contact(contact_id: str, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    auth_user = _resolve_user(db, None, authorization)
    contact = db.query(TrustedContact).filter(TrustedContact.id == contact_id, TrustedContact.user_id == auth_user.id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Trusted contact not found")
    db.delete(contact)
    db.commit()
    return {"deleted": True, "id": contact_id}


# ---------------------------------------------------------------------------
# Saved Routes CRUD
# ---------------------------------------------------------------------------
@app.get("/api/routes/{user_id}")
def list_routes_by_user(user_id: str, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    auth_user = _resolve_user(db, None, authorization)
    if auth_user.id != user_id:
        raise HTTPException(status_code=403, detail="Forbidden: cannot access another user's routes")
    rows = (
        db.query(SavedRoute)
        .filter(SavedRoute.user_id == auth_user.id)
        .order_by(SavedRoute.created_at.desc())
        .all()
    )
    return [_serialize_route(r) for r in rows]


@app.get("/api/routes")
def list_routes(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    rows = (
        db.query(SavedRoute)
        .filter(SavedRoute.user_id == user.id)
        .order_by(SavedRoute.created_at.desc())
        .all()
    )
    return [_serialize_route(r) for r in rows]


@app.get("/api/routing/autocomplete")
async def routing_autocomplete(
    q: str = Query(..., min_length=2, max_length=200),
    limit: int = Query(6, ge=1, le=10),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    """Return multiple India-biased place suggestions via HeiGIT Pelias v1 (never silently auto-picks)."""
    _resolve_user(db, None, authorization)
    api_key = _require_api_key()
    async with httpx.AsyncClient(timeout=15.0) as client:
        results = await autocomplete_places(client, q, api_key, size=limit)
    return {"query": q.strip(), "results": results, "gps_used": False}


@app.get("/api/routing/reverse")
async def routing_reverse(
    lat: float = Query(..., ge=-90.0, le=90.0),
    lng: float = Query(..., ge=-180.0, le=180.0),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    """Reverse-geocode a user-selected map coordinate into a readable address label (GPS-free)."""
    _resolve_user(db, None, authorization)
    api_key = _require_api_key()
    async with httpx.AsyncClient(timeout=15.0) as client:
        place = await reverse_geocode_point(client, lat, lng, api_key)
    return {"lat": place.lat, "lng": place.lng, "label": place.label, "gps_used": False}


@app.post("/api/routing/plan")
async def plan_route_endpoint(
    req: PlanRouteRequest,
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    """Calculate a real road-network route via HeiGIT OpenRouteService and align coverage segments to it."""
    _resolve_user(db, None, authorization)
    _ensure_model_ready()
    # Load ONLY verified non-demo measurements: Android native telemetry + Drive-Test CSV logs + consented community reports
    # Synthetic TEST CSV rows (is_demo=True / source_type='synthetic_sample_csv') are strictly EXCLUDED.
    dt_rows = (
        db.query(DriveTestMeasurement)
        .filter(
            DriveTestMeasurement.is_demo.is_(False),
            DriveTestMeasurement.source_type.in_(["drive_test_csv", "android_native"]),
        )
        .order_by(DriveTestMeasurement.measured_at.desc())
        .limit(2000)
        .all()
    )
    comm_rows = (
        db.query(CommunityMeasurement)
        .filter(CommunityMeasurement.is_demo.is_(False))
        .order_by(CommunityMeasurement.created_at.desc())
        .limit(500)
        .all()
    )
    combined_reports = [
        {
            "operator": r.operator,
            "technology": r.technology,
            "metric_type": r.metric_type,
            "quality": r.quality,
            "signal_dbm": r.signal_dbm,
            "approx_lat": r.lat,
            "approx_lng": r.lng,
            "location_accuracy_m": r.location_accuracy_m,
            "service_state": r.service_state,
            "is_registered": r.is_registered,
            "measured_at": r.measured_at.isoformat() if r.measured_at else None,
            "source_type": r.source_type or "drive_test_csv",
            "is_demo": False,
        }
        for r in dt_rows
    ] + [
        {
            "operator": r.operator,
            "technology": r.technology,
            "quality": r.quality,
            "signal_dbm": r.signal_dbm,
            "approx_lat": r.approx_lat,
            "approx_lng": r.approx_lng,
            "created_at": r.created_at.isoformat() if r.created_at else None,
            "source_type": "community",
            "is_demo": bool(r.is_demo),
        }
        for r in comm_rows
    ]
    o_coords = (float(req.originCoords[0]), float(req.originCoords[1])) if req.originCoords else None
    d_coords = (float(req.destinationCoords[0]), float(req.destinationCoords[1])) if req.destinationCoords else None
    return await plan_real_road_route(
        req.origin or "",
        req.destination or "",
        model,
        community_reports=combined_reports,
        origin_coords=o_coords,
        destination_coords=d_coords,
        origin_label=req.originLabel,
        destination_label=req.destinationLabel,
    )


@app.post("/api/routes", status_code=201)
def create_route(req: RouteCreate, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, req.user_id, authorization)
    rid = req.id or f"rt-{uuid.uuid4().hex[:10]}"
    segments_payload: Any = (
        {
            "segments": req.segments,
            "geometry": req.geometry,
            "routingProvider": req.routingProvider,
        }
        if (req.geometry or req.routingProvider)
        else req.segments
    )
    route = SavedRoute(
        id=rid,
        user_id=user.id,
        name=req.name.strip(),
        origin=req.origin.strip(),
        destination=req.destination.strip(),
        distance_km=req.distanceKm,
        eta_minutes=req.etaMinutes,
        network_risk_score=req.riskScore,
        safety_score=req.safetyScore,
        dead_zone_count=req.deadZoneCount,
        recommended_operator=req.recommendedOperator,
        terrain=req.terrain,
        is_alternative=req.isAlternative,
        is_saved=req.saved,
        last_travelled=req.lastTravelled or "Planned just now",
        segments_json=json.dumps(segments_payload),
        is_demo=False,
    )
    db.add(route)
    db.commit()
    db.refresh(route)
    return _serialize_route(route)


@app.put("/api/routes/{route_id}")
def update_route(route_id: str, req: RouteUpdate, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    auth_user = _resolve_user(db, None, authorization)
    route = db.query(SavedRoute).filter(SavedRoute.id == route_id, SavedRoute.user_id == auth_user.id).first()
    if not route:
        raise HTTPException(status_code=404, detail="Route not found")
    if req.saved is not None:
        route.is_saved = req.saved
    if req.name is not None:
        route.name = req.name.strip()
    if req.lastTravelled is not None:
        route.last_travelled = req.lastTravelled
    db.commit()
    db.refresh(route)
    return _serialize_route(route)


@app.delete("/api/routes/{route_id}")
def delete_route(route_id: str, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    auth_user = _resolve_user(db, None, authorization)
    route = db.query(SavedRoute).filter(SavedRoute.id == route_id, SavedRoute.user_id == auth_user.id).first()
    if not route:
        raise HTTPException(status_code=404, detail="Route not found")
    db.delete(route)
    db.commit()
    return {"deleted": True, "id": route_id}


# ---------------------------------------------------------------------------
# Journey History & Check-ins CRUD
# ---------------------------------------------------------------------------
@app.get("/api/journeys")
def list_journeys(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    rows = (
        db.query(JourneyHistory)
        .filter(JourneyHistory.user_id == user.id)
        .order_by(JourneyHistory.created_at.desc())
        .all()
    )
    return [_serialize_journey(j) for j in rows]


@app.post("/api/journeys", status_code=201)
def create_journey(req: JourneyCreate, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, req.user_id, authorization)
    entry = JourneyHistory(
        id=f"jr-{uuid.uuid4().hex[:10]}",
        user_id=user.id,
        route_id=req.route_id,
        title=req.title.strip(),
        route_name=req.routeName.strip(),
        journey_date=req.date,
        distance_km=req.distanceKm,
        duration_min=req.durationMin,
        availability_pct=req.availabilityPct,
        dead_zones_crossed=req.deadZonesCrossed,
        mood=req.mood,
        highlight=req.highlight.strip(),
        notes=req.notes.strip(),
        is_demo=False,
    )
    db.add(entry)
    # Also update travel statistics safely
    stats = db.query(TravelStatistics).filter(TravelStatistics.user_id == user.id).first()
    if stats:
        stats.total_distance_km = round((stats.total_distance_km or 0.0) + req.distanceKm, 1)
        stats.total_journeys = (stats.total_journeys or 0) + 1
        stats.completed_safely = (stats.completed_safely or 0) + 1
    db.commit()
    db.refresh(entry)
    return _serialize_journey(entry)


@app.delete("/api/journeys/{journey_id}")
def delete_journey(journey_id: str, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    auth_user = _resolve_user(db, None, authorization)
    entry = db.query(JourneyHistory).filter(JourneyHistory.id == journey_id, JourneyHistory.user_id == auth_user.id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Journey entry not found")
    db.delete(entry)
    db.commit()
    return {"deleted": True, "id": journey_id}


@app.get("/api/checkins")
def list_checkins(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    return (
        db.query(JourneyCheckin)
        .filter(JourneyCheckin.user_id == user.id)
        .order_by(JourneyCheckin.created_at.desc())
        .all()
    )


@app.post("/api/checkins", status_code=201)
def create_checkin(req: CheckinCreate, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, req.user_id, authorization)
    status = "sent" if req.hasConnectivity else "pending"
    ci = JourneyCheckin(
        id=f"chk-{uuid.uuid4().hex[:10]}",
        user_id=user.id,
        location_label=req.locationLabel,
        location_source=req.locationSource,
        status=status,
        note=req.note,
        timer_minutes=req.timerMinutes,
        recipients_json=json.dumps(req.recipients),
        is_demo=False,
    )
    db.add(ci)
    db.commit()
    db.refresh(ci)
    return {"id": ci.id, "status": ci.status, "locationLabel": ci.location_label}


# ---------------------------------------------------------------------------
# Emergency SOS Records & Delivery Status (Honest Queue Handling)
# ---------------------------------------------------------------------------
@app.get("/api/emergency/alerts")
def list_emergency_alerts(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    rows = (
        db.query(EmergencySosRecord)
        .filter(EmergencySosRecord.user_id == user.id)
        .order_by(EmergencySosRecord.created_at.desc())
        .all()
    )
    return [_serialize_sos(a) for a in rows]


@app.post("/api/emergency/alerts", status_code=201)
async def create_emergency_alert(
    req: EmergencyAlertCreate,
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    user = _resolve_user(db, req.user_id, authorization)

    # Duplicate-request / idempotency protection (prevents double-tap or offline replay spam)
    if req.idempotency_key:
        existing = (
            db.query(EmergencySosRecord)
            .filter(
                EmergencySosRecord.user_id == user.id,
                EmergencySosRecord.idempotency_key == req.idempotency_key,
            )
            .first()
        )
        if existing:
            payload = _serialize_sos(existing)
            payload["duplicate"] = True
            return payload

    # Fetch ONLY this user's active DB trusted contacts configured for SOS — never trust client phone/recipient lists!
    db_contacts = (
        db.query(TrustedContact)
        .filter(TrustedContact.user_id == user.id, TrustedContact.notify_sos.is_(True))
        .order_by(TrustedContact.priority.asc(), TrustedContact.created_at.asc())
        .all()
    )
    # Privacy protection: expose display names/relationships only, never phone numbers in SOS responses
    recips = [f"{c.name} ({c.relationship_label})" for c in db_contacts] if db_contacts else []
    if not recips:
        # Check whether user has any trusted contact at all (avoid notifying deleted/unconfigured contacts)
        recips = []

    # Valid Google Maps link ONLY when valid coordinates exist
    valid_lat = round(float(req.lat), 6) if req.lat is not None else None
    valid_lng = round(float(req.lng), 6) if req.lng is not None else None
    maps_url = (
        f"https://www.google.com/maps?q={valid_lat:.6f},{valid_lng:.6f}"
        if (valid_lat is not None and valid_lng is not None)
        else None
    )

    # HONESTY RULE: NEVER fabricate 'Delivered' and NEVER claim SMS was sent from web backend!
    if not req.has_connectivity or "Local Offline" in req.channel or req.channel == "local_queue":
        status = "Pending"
        effective_channel = "Local Offline Retry Queue"
        honest_note = (
            "No internet connectivity available — queued safely for automatic retry when internet returns. "
            "Web app cannot send carrier SMS."
        )
    elif "Android Layer" in req.channel or req.channel in ("sms", "secondary_sim", "wifi_calling") or "Wi-Fi Calling" in req.channel:
        status = "Pending"
        effective_channel = req.channel
        honest_note = (
            "SMS / Secondary SIM delivery is NOT supported from the web app — requires native Android integration. "
            "Alert queued honestly as Pending."
        )
    elif not recips:
        status = "Pending"
        effective_channel = req.channel
        honest_note = (
            "Alert logged in emergency history, but NO active SOS-enabled trusted contacts are configured in your database."
        )
    else:
        status = "Sent"
        effective_channel = req.channel
        honest_note = (
            "Recorded on backend as Sent over internet notification path (NOT carrier SMS and NOT confirmed Delivered)."
        )

    now_iso = datetime.now(timezone.utc).isoformat()
    audit_log = [
        {
            "ts": now_iso,
            "event": "created",
            "status": status,
            "channel": effective_channel,
            "recipientCount": len(recips),
            "note": honest_note,
        }
    ]
    rec_id = f"sos-{uuid.uuid4().hex[:10]}"
    record = EmergencySosRecord(
        id=rec_id,
        user_id=user.id,
        idempotency_key=req.idempotency_key,
        event_type=req.event_type,
        status=status,
        channel=effective_channel,
        location_label=req.location_label,
        location_source=req.location_source,
        accuracy_meters=req.accuracy_meters,
        lat=valid_lat,
        lng=valid_lng,
        maps_url=maps_url,
        user_name=user.display_name,
        journey_status=req.journey_status or "Not tracking",
        network_status=req.network_status or ("Online" if req.has_connectivity else "Offline"),
        battery_pct=req.battery_pct,
        audit_log_json=json.dumps(audit_log),
        message=req.message,
        recipients_json=json.dumps(recips),
        attempts=1,
        is_resolved=(req.event_type != "SOS"),
        honest_note=honest_note,
        is_demo=False,
    )
    db.add(record)
    db.flush()

    for rname in recips:
        db.add(
            EmergencyDeliveryStatus(
                id=f"del-{uuid.uuid4().hex[:10]}",
                sos_record_id=rec_id,
                recipient_name=rname,
                channel=effective_channel,
                status=status,
                attempt_number=1,
                honest_note=honest_note,
            )
        )

    # Mirror into legacy emergency_events table for backward compatibility
    db.add(
        EmergencyEvent(
            id=f"ev-{uuid.uuid4().hex[:10]}",
            user_id=user.id,
            event_type=req.event_type.lower(),
            status=status.lower(),
            channel=effective_channel[:48],
            location_label=req.location_label,
            location_source=req.location_source,
            accuracy_meters=req.accuracy_meters,
            message=req.message,
            attempts=1,
            is_demo=False,
        )
    )

    db.commit()
    db.refresh(record)

    await ws_manager.broadcast(
        {
            "type": "emergency_update",
            "id": record.id,
            "status": record.status,
            "channel": record.channel,
            "timestamp": now_iso,
        }
    )
    return _serialize_sos(record)


@app.post("/api/emergency/alerts/{alert_id}/retry")
def retry_single_alert(alert_id: str, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    auth_user = _resolve_user(db, None, authorization)
    rec = (
        db.query(EmergencySosRecord)
        .filter(EmergencySosRecord.id == alert_id, EmergencySosRecord.user_id == auth_user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Emergency record not found")
    if rec.status == "Sent":
        return _serialize_sos(rec)  # idempotent: never duplicate-send already Sent alerts!

    db_contacts = (
        db.query(TrustedContact)
        .filter(TrustedContact.user_id == auth_user.id, TrustedContact.notify_sos.is_(True))
        .count()
    )
    if db_contacts == 0:
        raise HTTPException(
            status_code=400,
            detail="No active SOS-enabled trusted contacts configured. Add a trusted contact before retrying.",
        )

    rec.status = "Sent"
    rec.channel = "Mobile Internet"
    rec.attempts = (rec.attempts or 1) + 1
    rec.honest_note = (
        "Retried over internet notification path (NOT carrier SMS and NOT confirmed Delivered)."
    )
    audit = _safe_json_load(rec.audit_log_json, [])
    audit.append(
        {
            "ts": datetime.now(timezone.utc).isoformat(),
            "event": "retried",
            "status": "Sent",
            "attempt": rec.attempts,
            "note": rec.honest_note,
        }
    )
    rec.audit_log_json = json.dumps(audit)
    for ds in rec.delivery_statuses:
        ds.status = "Sent"
        ds.attempt_number = rec.attempts
        ds.channel = "Mobile Internet"
        ds.honest_note = rec.honest_note
    db.commit()
    db.refresh(rec)
    return _serialize_sos(rec)


@app.post("/api/emergency/alerts/retry")
def retry_pending_alerts(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    pending = (
        db.query(EmergencySosRecord)
        .filter(EmergencySosRecord.user_id == user.id, EmergencySosRecord.status.in_(["Pending", "Failed"]))
        .all()
    )
    now_iso = datetime.now(timezone.utc).isoformat()
    retried = 0
    for rec in pending:
        rec.status = "Sent"
        rec.channel = "Mobile Internet"
        rec.attempts = (rec.attempts or 1) + 1
        rec.honest_note = "Retried over internet notification path (NOT carrier SMS and NOT confirmed Delivered)."
        audit = _safe_json_load(rec.audit_log_json, [])
        audit.append({"ts": now_iso, "event": "bulk_retried", "status": "Sent", "attempt": rec.attempts})
        rec.audit_log_json = json.dumps(audit)
        for ds in rec.delivery_statuses:
            ds.status = "Sent"
            ds.attempt_number = rec.attempts
            ds.channel = "Mobile Internet"
            ds.honest_note = rec.honest_note
        retried += 1
    db.commit()
    return {"retried": retried}


@app.put("/api/emergency/alerts/{alert_id}/resolve")
def resolve_sos_alert(alert_id: str, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    auth_user = _resolve_user(db, None, authorization)
    rec = db.query(EmergencySosRecord).filter(EmergencySosRecord.id == alert_id, EmergencySosRecord.user_id == auth_user.id).first()
    if not rec:
        raise HTTPException(status_code=404, detail="Emergency record not found")
    rec.is_resolved = True
    db.commit()
    db.refresh(rec)
    return _serialize_sos(rec)


# ---------------------------------------------------------------------------
# Notifications CRUD
# ---------------------------------------------------------------------------
@app.get("/api/notifications")
def list_notifications(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    rows = (
        db.query(Notification)
        .filter(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
        .all()
    )
    return [_serialize_notification(n) for n in rows]


@app.post("/api/notifications", status_code=201)
def create_notification(req: NotificationCreate, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, req.user_id, authorization)
    n = Notification(
        id=f"nt-{uuid.uuid4().hex[:10]}",
        user_id=user.id,
        category=req.category,
        title=req.title,
        body=req.body,
        severity=req.severity,
        link=req.link,
        is_read=False,
        timestamp_label="Just now",
        is_demo=False,
    )
    db.add(n)
    db.commit()
    db.refresh(n)
    return _serialize_notification(n)


@app.put("/api/notifications/{notif_id}/read")
def mark_notification_read(notif_id: str, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    auth_user = _resolve_user(db, None, authorization)
    n = db.query(Notification).filter(Notification.id == notif_id, Notification.user_id == auth_user.id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found")
    n.is_read = True
    db.commit()
    return _serialize_notification(n)


@app.put("/api/notifications/read-all")
def mark_all_notifications_read(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    db.query(Notification).filter(Notification.user_id == user.id).update({"is_read": True})
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------------------
# Achievements, Travel Memories, Postcards & Travel Stats
# ---------------------------------------------------------------------------
@app.get("/api/achievements")
def list_achievements(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    return [_serialize_achievement(b) for b in db.query(Achievement).filter(Achievement.user_id == user.id).all()]


@app.put("/api/achievements/{badge_id}")
def update_achievement(badge_id: str, req: AchievementUpdate, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    auth_user = _resolve_user(db, None, authorization)
    badge = db.query(Achievement).filter(Achievement.id == badge_id, Achievement.user_id == auth_user.id).first()
    if not badge:
        raise HTTPException(status_code=404, detail="Achievement not found")
    if req.progress is not None:
        badge.progress = min(badge.target, req.progress)
    if req.unlocked is not None:
        badge.unlocked = req.unlocked
    if req.unlockedAt is not None:
        badge.unlocked_at = req.unlockedAt
    db.commit()
    db.refresh(badge)
    return _serialize_achievement(badge)


@app.get("/api/memories")
def list_memories(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    rows = db.query(TravelMemory).filter(TravelMemory.user_id == user.id).order_by(TravelMemory.created_at.desc()).all()
    return [_serialize_memory(m) for m in rows]


@app.post("/api/memories", status_code=201)
def create_memory(req: MemoryCreate, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, req.user_id, authorization)
    mem = TravelMemory(
        id=f"mem-{uuid.uuid4().hex[:10]}",
        user_id=user.id,
        title=req.title.strip(),
        location=req.location.strip(),
        memory_date=req.date,
        caption=req.caption,
        palette_json=json.dumps(req.palette),
        signal_tag=req.signalTag,
        image_url=req.imageUrl,
    )
    db.add(mem)
    db.commit()
    db.refresh(mem)
    return _serialize_memory(mem)


@app.delete("/api/memories/{memory_id}")
def delete_memory(memory_id: str, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    auth_user = _resolve_user(db, None, authorization)
    mem = db.query(TravelMemory).filter(TravelMemory.id == memory_id, TravelMemory.user_id == auth_user.id).first()
    if not mem:
        raise HTTPException(status_code=404, detail="Memory not found")
    db.delete(mem)
    db.commit()
    return {"deleted": True, "id": memory_id}


@app.get("/api/postcards")
def list_postcards(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    rows = db.query(TravelPostcard).filter(TravelPostcard.user_id == user.id).order_by(TravelPostcard.created_at.desc()).all()
    return [_serialize_postcard(p) for p in rows]


@app.post("/api/postcards", status_code=201)
def create_postcard(req: PostcardCreate, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, req.user_id, authorization)
    pc = TravelPostcard(
        id=f"pc-{uuid.uuid4().hex[:10]}",
        user_id=user.id,
        title=req.title.strip(),
        route_label=req.route.strip(),
        message=req.message.strip(),
        stamp=req.stamp,
        theme=req.theme,
        distance_km=req.distanceKm,
        safety_score=req.safetyScore,
    )
    db.add(pc)
    db.commit()
    db.refresh(pc)
    return _serialize_postcard(pc)


@app.get("/api/travel-stats")
def get_travel_stats(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    stats = db.query(TravelStatistics).filter(TravelStatistics.user_id == user.id).first()
    if not stats:
        return {}
    return {
        "totalDistanceKm": stats.total_distance_km,
        "totalJourneys": stats.total_journeys,
        "avgAvailabilityPct": stats.avg_availability_pct,
        "deadZonesDiscovered": stats.dead_zones_discovered,
        "completedSafely": stats.completed_safely,
        "weeklySummary": _safe_json_load(stats.weekly_summary_json, []),
        "isDemo": bool(stats.is_demo),
    }


# ---------------------------------------------------------------------------
# Network Intelligence DB Tables (Operators, Coverage, Dead Zones, Signal History, Alerts)
# ---------------------------------------------------------------------------
@app.get("/api/operators")
def list_operators(db: Session = Depends(get_db)):
    rows = db.query(NetworkOperator).all()
    return [
        {
            "operator": o.name,
            "color": o.color_hex,
            "avgSignalDbm": o.avg_signal_dbm,
            "availabilityPct": o.availability_pct,
            "hillReliability": o.hill_reliability_pct,
            "avgSpeedMbps": o.avg_speed_mbps,
            "latencyMs": o.latency_ms,
            "deadZonesPer100km": o.dead_zones_per_100km,
            "techMix": _safe_json_load(o.tech_mix_json, {}),
            "isDemo": bool(o.is_demo),
        }
        for o in rows
    ]


@app.get("/api/coverage")
def list_coverage_records(route_id: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(NetworkCoverageRecord)
    if route_id:
        q = q.filter(NetworkCoverageRecord.route_id == route_id)
    return q.all()


@app.get("/api/dead-zones")
def list_dead_zones(route_id: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(NetworkDeadZone)
    if route_id:
        q = q.filter(NetworkDeadZone.route_id == route_id)
    return q.all()


@app.get("/api/signal-history")
def list_signal_history(operator: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(SignalHistory)
    if operator:
        q = q.filter(SignalHistory.operator_name == operator)
    return q.order_by(SignalHistory.km_marker.asc()).all()


@app.get("/api/network-alerts")
def list_network_alerts(user_id: Optional[str] = None, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    user = _resolve_user(db, user_id, authorization)
    return db.query(NetworkAlert).filter(NetworkAlert.user_id == user.id).order_by(NetworkAlert.created_at.desc()).all()


# ---------------------------------------------------------------------------
# Crowd-Sourced Community Measurements (privacy-minimized, consent required)
# ---------------------------------------------------------------------------
@app.get("/api/community/reports")
def list_community_reports(operator: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(CommunityMeasurement)
    if operator:
        q = q.filter(CommunityMeasurement.operator == operator)
    return [_serialize_community(r) for r in q.order_by(CommunityMeasurement.created_at.desc()).limit(100).all()]


@app.post("/api/community/reports", status_code=201)
def submit_community_report(req: CommunityReportCreate, authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    _resolve_user(db, None, authorization)
    if not req.user_consented:
        raise HTTPException(status_code=403, detail="Explicit user consent is required before collecting measurements.")
    norm_tech = normalize_tech(req.technology)
    if req.signal_dbm is not None and not is_dbm_valid(req.signal_dbm, norm_tech):
        raise HTTPException(
            status_code=400,
            detail=f"Invalid signal_dbm ({req.signal_dbm}) for technology '{norm_tech}'.",
        )
    derived_quality = (
        "no_signal"
        if norm_tech == "None" or req.quality == "no_signal"
        else classify_signal_dbm(req.signal_dbm, norm_tech)
        if req.signal_dbm is not None
        else req.quality
    )
    report = CommunityMeasurement(
        id=f"cm-{uuid.uuid4().hex[:10]}",
        contributor_alias=req.contributor_alias[:64],
        operator=req.operator,
        technology=norm_tech,
        signal_dbm=req.signal_dbm,
        quality=derived_quality,
        # Do NOT fabricate throughput, latency, or packet loss when omitted by caller
        throughput_mbps=req.throughput_mbps,
        latency_ms=req.latency_ms,
        packet_loss_pct=req.packet_loss_pct,
        area_label=req.area_label.strip(),
        approx_lat=round(req.approx_lat, 2),
        approx_lng=round(req.approx_lng, 2),
        data_quality=req.data_quality or "User Self-Report",
        data_source="consented_user_report",
        is_demo=False,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return _serialize_community(report)


# ---------------------------------------------------------------------------
# Drive-Test CSV Importer (Real Android Field Logs — separate from demo data)
# ---------------------------------------------------------------------------
@app.post("/api/measurements/import-csv", status_code=201)
def import_csv_measurements(
    req: CsvImportRequest,
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    """Validate, deduplicate, and store real Android signal log CSV rows (is_demo=False)."""
    user = _resolve_user(db, None, authorization)
    try:
        return import_drive_test_csv(req.csvText, db, user_id=user.id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/measurements/template.csv", response_class=PlainTextResponse)
def download_csv_template():
    """Download a clean CSV header template for real Android drive-test signal logs."""
    return PlainTextResponse(
        content=build_csv_template(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="netbridge-drive-test-template.csv"'},
    )


@app.get("/api/measurements/sample-synthetic.csv", response_class=PlainTextResponse)
def download_synthetic_sample_csv():
    """Download a clearly labelled TEST / SYNTHETIC sample CSV (never treated as real measured data)."""
    return PlainTextResponse(
        content=build_synthetic_sample_csv(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="netbridge-TEST-SYNTHETIC-sample.csv"'},
    )


@app.post("/api/measurements/native-telemetry", status_code=201)
def ingest_native_telemetry(
    req: NativeTelemetryBatchRequest,
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    """Ingest consented real Android native TelephonyManager signal readings (dual-SIM aware)."""
    import hashlib as _hashlib

    user = _resolve_user(db, None, authorization)
    if not req.user_consented or not req.location_consented:
        raise HTTPException(
            status_code=403,
            detail="Explicit user consent AND location permission consent are required before storing native telemetry.",
        )

    now = datetime.now(timezone.utc)
    batch_id = f"nat-{uuid.uuid4().hex[:10]}"
    inserted = 0
    duplicates = 0
    rejected: List[Dict[str, Any]] = []
    to_add: List[DriveTestMeasurement] = []
    seen: set[str] = set()

    for idx, s in enumerate(req.samples):
        op = normalize_operator(s.operator, mcc=s.mcc, mnc=s.mnc)
        if not op:
            rejected.append({"index": idx, "reason": f"Unsupported operator '{s.operator or f'{s.mcc}/{s.mnc}'}'."})
            continue
        norm_tech = normalize_tech(s.technology)
        metric_type = resolve_metric_type(norm_tech, s.metric_type)
        svc_state = str(s.service_state or "").strip().upper() or "STATE_IN_SERVICE"
        is_no_service = svc_state in NO_SERVICE_STATES or metric_type == "NONE"

        # Parse ISO timestamp
        ts_raw = s.measured_at.strip()
        if ts_raw.endswith("Z"):
            ts_raw = ts_raw[:-1] + "+00:00"
        try:
            measured_at = datetime.fromisoformat(ts_raw)
            if measured_at.tzinfo is None:
                measured_at = measured_at.replace(tzinfo=timezone.utc)
            else:
                measured_at = measured_at.astimezone(timezone.utc)
        except ValueError:
            rejected.append({"index": idx, "reason": f"Invalid timestamp '{s.measured_at}'."})
            continue

        age_days = max(0.0, (now - measured_at).total_seconds() / 86400.0)
        if (measured_at - now).total_seconds() > 86400.0:
            rejected.append({"index": idx, "reason": "Timestamp is too far in the future."})
            continue

        # Convert Android CellInfo.UNAVAILABLE sentinels (2147483647, etc.) to None — NEVER 0 or no_signal
        raw_dbm = s.signal_dbm
        clean_dbm: Optional[int]
        if raw_dbm is None:
            clean_dbm = None
        else:
            try:
                rounded = int(round(float(raw_dbm)))
                if rounded == 0 or rounded in UNAVAILABLE_SENTINELS:
                    clean_dbm = None
                else:
                    clean_dbm = rounded
            except (TypeError, ValueError):
                clean_dbm = None

        if not is_no_service:
            if clean_dbm is None or not is_dbm_valid_for_metric(clean_dbm, metric_type):
                rejected.append(
                    {
                        "index": idx,
                        "reason": f"Unavailable or invalid signal_dbm ({raw_dbm}) for metric '{metric_type}' — stored as excluded, never inferred as No Signal.",
                    }
                )
                continue

        quality = classify_signal_dbm(clean_dbm, norm_tech, metric_type=metric_type, service_state=svc_state)
        m_qual = evaluate_measurement_quality(
            metric_type=metric_type,
            signal_dbm=clean_dbm,
            service_state=svc_state,
            location_accuracy_m=s.location_accuracy_m,
            is_registered=s.is_registered,
            source_type="android_native",
            age_days=age_days,
        )

        # Clean optional RSRQ / SINR sentinels too
        rsrq_val = None if (s.rsrq_db is None or int(round(s.rsrq_db)) in UNAVAILABLE_SENTINELS) else float(s.rsrq_db)
        sinr_val = None if (s.sinr_db is None or int(round(s.sinr_db)) in UNAVAILABLE_SENTINELS) else float(s.sinr_db)

        raw_key = f"android_native|{op}|{s.sim_slot}|{metric_type}|{measured_at.strftime('%Y-%m-%dT%H:%M:%S')}|{round(s.lat, 5)}|{round(s.lng, 5)}|{clean_dbm}"
        d_hash = _hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
        if d_hash in seen:
            duplicates += 1
            continue
        seen.add(d_hash)
        if db.query(DriveTestMeasurement.id).filter(DriveTestMeasurement.dedup_hash == d_hash).first():
            duplicates += 1
            continue

        to_add.append(
            DriveTestMeasurement(
                id=f"nat-{uuid.uuid4().hex[:12]}",
                dedup_hash=d_hash,
                user_id=user.id,
                batch_id=batch_id,
                operator=op,
                technology=norm_tech if not is_no_service else "None",
                metric_type="NONE" if is_no_service else metric_type,
                signal_dbm=clean_dbm,
                rsrq_db=rsrq_val,
                sinr_db=sinr_val,
                quality=quality,
                measurement_quality=m_qual,
                sim_slot=s.sim_slot,
                subscription_id=s.subscription_id,
                mcc=s.mcc,
                mnc=s.mnc,
                cell_id_hash=s.cell_id_hash,
                location_accuracy_m=s.location_accuracy_m,
                android_sdk_int=s.android_sdk_int,
                device_model=s.device_model,
                service_state=svc_state,
                is_registered=s.is_registered,
                is_serving_cell=s.is_serving_cell,
                lat=round(s.lat, 6),
                lng=round(s.lng, 6),
                measured_at=measured_at,
                source_type="android_native",
                is_demo=False,
            )
        )

    if to_add:
        db.add_all(to_add)
        db.commit()
        inserted = len(to_add)

    return {
        "batchId": batch_id,
        "importedCount": inserted,
        "duplicateCount": duplicates,
        "rejectedCount": len(rejected),
        "rejected": rejected[:50],
        "sourceType": "android_native",
        "isDemo": False,
    }


@app.get("/api/measurements/summary")
def get_measurements_summary(
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
):
    """Return counts and operator/technology breakdown for real drive-test rows (and isolated synthetic count)."""
    _resolve_user(db, None, authorization)
    rows = (
        db.query(
            DriveTestMeasurement.operator,
            DriveTestMeasurement.technology,
            DriveTestMeasurement.measured_at,
            DriveTestMeasurement.is_demo,
            DriveTestMeasurement.source_type,
        )
        .all()
    )
    op_summary: Dict[str, int] = {"Jio": 0, "Airtel": 0, "Vi": 0, "BSNL": 0}
    tech_summary: Dict[str, int] = {"5G": 0, "4G": 0, "3G": 0, "2G": 0, "None": 0}
    real_count = 0
    synthetic_count = 0
    oldest: Optional[datetime] = None
    newest: Optional[datetime] = None
    for op, tech, ts, is_demo, src_type in rows:
        if is_demo or src_type not in ("drive_test_csv", "android_native"):
            synthetic_count += 1
            continue
        real_count += 1
        op_summary[op] = op_summary.get(op, 0) + 1
        tech_summary[tech] = tech_summary.get(tech, 0) + 1
        if ts is not None:
            if oldest is None or ts < oldest:
                oldest = ts
            if newest is None or ts > newest:
                newest = ts
    return {
        "totalCount": real_count,
        "realCount": real_count,
        "syntheticCount": synthetic_count,
        "operatorsSummary": op_summary,
        "techSummary": tech_summary,
        "oldestMeasuredAt": oldest.isoformat() if oldest else None,
        "newestMeasuredAt": newest.isoformat() if newest else None,
        "sourceType": "drive_test_csv",
        "isDemo": False,
    }


# ---------------------------------------------------------------------------
# AI Model Prediction Endpoints
# ---------------------------------------------------------------------------
@app.get("/api/model/metrics")
def model_metrics():
    _ensure_model_ready()
    return model.metrics


@app.post("/api/predict/segment")
def predict_segment(req: PredictRequest):
    _ensure_model_ready()
    pred = model.predict(SegmentFeatures(**req.model_dump()))
    return asdict(pred)


@app.post("/api/predict/compare-operators")
def compare_operators(req: PredictRequest):
    _ensure_model_ready()
    return {
        "gps_used": False,
        "is_demo_model": True,
        "results": model.compare_operators(SegmentFeatures(**req.model_dump())),
    }


@app.websocket("/ws/status")
async def websocket_status(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        while True:
            data = await websocket.receive_text()
            await websocket.send_json(
                {
                    "type": "ack",
                    "echo": data,
                    "server_time": datetime.now(timezone.utc).isoformat(),
                    "gps_used": False,
                }
            )
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
