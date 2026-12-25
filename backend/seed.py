"""
Idempotent demo data seeder for NetBridge AI.

Seeds the existing SQLite database ONLY when records are missing, keeping
all existing user data untouched. Every seeded record is clearly tagged
`is_demo=True` so demo vs actual data is always transparent.
"""

from __future__ import annotations

import json
import uuid

from config import DEMO_USER_EMAIL, DEMO_USER_PASSWORD, SEED_DEMO_DATA
from database import (
    Achievement,
    CommunityMeasurement,
    EmergencyDeliveryStatus,
    EmergencySosRecord,
    JourneyCheckin,
    JourneyHistory,
    NetworkAlert,
    NetworkCoverageRecord,
    NetworkDeadZone,
    NetworkOperator,
    Notification,
    SavedRoute,
    SessionLocal,
    SignalHistory,
    TravelMemory,
    TravelPostcard,
    TravelStatistics,
    TrustedContact,
    UserAccount,
    UserPrivacySettings,
    UserProfile,
    UserThemeSettings,
)
from security import hash_password

DEMO_USER_ID = "usr-demo-kaviya"

OPERATORS_SEED = [
    {
        "id": "airtel",
        "name": "Airtel",
        "color_hex": "#3E7B78",
        "avg_signal_dbm": -86,
        "availability_pct": 84,
        "hill_reliability_pct": 82,
        "avg_speed_mbps": 36.4,
        "latency_ms": 34,
        "dead_zones_per_100km": 2.1,
        "tech_mix": {"5G": 28, "4G": 50, "3G": 10, "2G": 4, "None": 8},
    },
    {
        "id": "jio",
        "name": "Jio",
        "color_hex": "#5D8463",
        "avg_signal_dbm": -88,
        "availability_pct": 82,
        "hill_reliability_pct": 77,
        "avg_speed_mbps": 41.2,
        "latency_ms": 31,
        "dead_zones_per_100km": 2.4,
        "tech_mix": {"5G": 34, "4G": 46, "3G": 4, "2G": 4, "None": 12},
    },
    {
        "id": "bsnl",
        "name": "BSNL",
        "color_hex": "#B88948",
        "avg_signal_dbm": -96,
        "availability_pct": 76,
        "hill_reliability_pct": 85,
        "avg_speed_mbps": 7.8,
        "latency_ms": 88,
        "dead_zones_per_100km": 1.8,
        "tech_mix": {"5G": 0, "4G": 34, "3G": 28, "2G": 24, "None": 14},
    },
    {
        "id": "vi",
        "name": "Vi",
        "color_hex": "#C77A66",
        "avg_signal_dbm": -98,
        "availability_pct": 68,
        "hill_reliability_pct": 61,
        "avg_speed_mbps": 16.5,
        "latency_ms": 56,
        "dead_zones_per_100km": 3.7,
        "tech_mix": {"5G": 8, "4G": 42, "3G": 18, "2G": 12, "None": 20},
    },
]

ROUTES_SEED = [
    {
        "id": "rt-valparai",
        "name": "Coimbatore → Valparai Hills",
        "origin": "Coimbatore Junction",
        "destination": "Valparai Town",
        "distance_km": 102.4,
        "eta_minutes": 175,
        "network_risk_score": 46,
        "safety_score": 84,
        "dead_zone_count": 2,
        "recommended_operator": "Airtel",
        "terrain": "Western Ghats · Hairpin Forests",
        "is_alternative": False,
        "is_saved": True,
        "last_travelled": "2 days ago",
        "segments": [
            {
                "id": "vp-1",
                "name": "Pollachi Foothills",
                "startKm": 0,
                "endKm": 28,
                "quality": "excellent",
                "tech": "5G",
                "signalDbm": -74,
                "confidence": 0.92,
                "source": "Measured (Demo)",
                "lat": 10.658,
                "lng": 77.008,
                "elevationM": 295,
                "operatorScores": {
                    "Jio": {"quality": "excellent", "dbm": -76, "tech": "5G"},
                    "Airtel": {"quality": "excellent", "dbm": -74, "tech": "5G"},
                    "Vi": {"quality": "moderate", "dbm": -88, "tech": "4G"},
                    "BSNL": {"quality": "moderate", "dbm": -92, "tech": "4G"},
                },
                "note": "Dense highway tower coverage along Pollachi corridor.",
            },
            {
                "id": "vp-2",
                "name": "Aliyar Checkpost Approach",
                "startKm": 28,
                "endKm": 44,
                "quality": "moderate",
                "tech": "4G",
                "signalDbm": -91,
                "confidence": 0.86,
                "source": "Measured (Demo)",
                "lat": 10.481,
                "lng": 76.968,
                "elevationM": 420,
                "operatorScores": {
                    "Jio": {"quality": "moderate", "dbm": -93, "tech": "4G"},
                    "Airtel": {"quality": "moderate", "dbm": -91, "tech": "4G"},
                    "Vi": {"quality": "weak", "dbm": -103, "tech": "3G"},
                    "BSNL": {"quality": "moderate", "dbm": -95, "tech": "3G"},
                },
                "note": "Signal fluctuates near reservoir bend; last reliable check-in point.",
            },
            {
                "id": "vp-3",
                "name": "Hairpin 9–18 Canopy",
                "startKm": 44,
                "endKm": 51,
                "quality": "weak",
                "tech": "2G",
                "signalDbm": -107,
                "confidence": 0.74,
                "source": "Predicted (AI Demo Model)",
                "lat": 10.445,
                "lng": 76.962,
                "elevationM": 860,
                "operatorScores": {
                    "Jio": {"quality": "weak", "dbm": -108, "tech": "2G"},
                    "Airtel": {"quality": "weak", "dbm": -105, "tech": "3G"},
                    "Vi": {"quality": "no_signal", "dbm": -118, "tech": "None"},
                    "BSNL": {"quality": "weak", "dbm": -104, "tech": "2G"},
                },
                "note": "Pre-emptive alert triggers ~300 m before entering the shadow canyon.",
            },
            {
                "id": "vp-4",
                "name": "Monkey Falls Shadow Canyon",
                "startKm": 51,
                "endKm": 63,
                "quality": "no_signal",
                "tech": "None",
                "signalDbm": -122,
                "confidence": 0.81,
                "source": "Community Report (Demo)",
                "lat": 10.402,
                "lng": 76.948,
                "elevationM": 1120,
                "operatorScores": {
                    "Jio": {"quality": "no_signal", "dbm": -120, "tech": "None"},
                    "Airtel": {"quality": "no_signal", "dbm": -119, "tech": "None"},
                    "Vi": {"quality": "no_signal", "dbm": -124, "tech": "None"},
                    "BSNL": {"quality": "weak", "dbm": -110, "tech": "2G"},
                },
                "note": "Primary dead zone. Estimated ~18 min crossing. Alerts queue locally.",
            },
            {
                "id": "vp-5",
                "name": "Attakatti Ridge Recovery",
                "startKm": 63,
                "endKm": 78,
                "quality": "moderate",
                "tech": "4G",
                "signalDbm": -93,
                "confidence": 0.83,
                "source": "Predicted (AI Demo Model)",
                "lat": 10.371,
                "lng": 76.941,
                "elevationM": 1290,
                "operatorScores": {
                    "Jio": {"quality": "moderate", "dbm": -94, "tech": "4G"},
                    "Airtel": {"quality": "moderate", "dbm": -90, "tech": "4G"},
                    "Vi": {"quality": "weak", "dbm": -106, "tech": "2G"},
                    "BSNL": {"quality": "moderate", "dbm": -92, "tech": "3G"},
                },
                "note": "Signal typically recovers near Attakatti tea estate bend.",
            },
            {
                "id": "vp-6",
                "name": "Sholayar Forest Dip",
                "startKm": 78,
                "endKm": 85,
                "quality": "no_signal",
                "tech": "None",
                "signalDbm": -119,
                "confidence": 0.72,
                "source": "Predicted (AI Demo Model)",
                "lat": 10.341,
                "lng": 76.935,
                "elevationM": 1180,
                "operatorScores": {
                    "Jio": {"quality": "no_signal", "dbm": -118, "tech": "None"},
                    "Airtel": {"quality": "weak", "dbm": -111, "tech": "2G"},
                    "Vi": {"quality": "no_signal", "dbm": -122, "tech": "None"},
                    "BSNL": {"quality": "weak", "dbm": -109, "tech": "2G"},
                },
                "note": "Brief hollow with high tree canopy before town ascent.",
            },
            {
                "id": "vp-7",
                "name": "Valparai Town Center",
                "startKm": 85,
                "endKm": 102.4,
                "quality": "excellent",
                "tech": "4G",
                "signalDbm": -79,
                "confidence": 0.94,
                "source": "Measured (Demo)",
                "lat": 10.326,
                "lng": 76.955,
                "elevationM": 1190,
                "operatorScores": {
                    "Jio": {"quality": "excellent", "dbm": -78, "tech": "4G"},
                    "Airtel": {"quality": "excellent", "dbm": -76, "tech": "5G"},
                    "Vi": {"quality": "moderate", "dbm": -90, "tech": "4G"},
                    "BSNL": {"quality": "excellent", "dbm": -81, "tech": "4G"},
                },
                "note": "Strong town coverage; auto network-restored alert dispatches here.",
            },
        ],
    },
    {
        "id": "rt-ooty-alt",
        "name": "Mettupalayam → Ooty (Coonoor Road)",
        "origin": "Mettupalayam",
        "destination": "Ooty Charing Cross",
        "distance_km": 52.8,
        "eta_minutes": 108,
        "network_risk_score": 24,
        "safety_score": 93,
        "dead_zone_count": 1,
        "recommended_operator": "Jio",
        "terrain": "Hill Highway · Tea Estates",
        "is_alternative": True,
        "is_saved": True,
        "last_travelled": "1 week ago",
        "segments": [
            {
                "id": "oo-1",
                "name": "Kallar Foothills",
                "startKm": 0,
                "endKm": 14,
                "quality": "excellent",
                "tech": "5G",
                "signalDbm": -72,
                "confidence": 0.95,
                "source": "Measured (Demo)",
                "lat": 11.337,
                "lng": 76.875,
                "elevationM": 360,
                "operatorScores": {
                    "Jio": {"quality": "excellent", "dbm": -72, "tech": "5G"},
                    "Airtel": {"quality": "excellent", "dbm": -75, "tech": "5G"},
                    "Vi": {"quality": "moderate", "dbm": -89, "tech": "4G"},
                    "BSNL": {"quality": "moderate", "dbm": -94, "tech": "3G"},
                },
            },
            {
                "id": "oo-2",
                "name": "Burliar Hairpin Belt",
                "startKm": 14,
                "endKm": 23,
                "quality": "weak",
                "tech": "3G",
                "signalDbm": -102,
                "confidence": 0.8,
                "source": "Predicted (AI Demo Model)",
                "lat": 11.345,
                "lng": 76.835,
                "elevationM": 940,
                "operatorScores": {
                    "Jio": {"quality": "moderate", "dbm": -95, "tech": "4G"},
                    "Airtel": {"quality": "weak", "dbm": -102, "tech": "3G"},
                    "Vi": {"quality": "no_signal", "dbm": -116, "tech": "None"},
                    "BSNL": {"quality": "weak", "dbm": -104, "tech": "2G"},
                },
            },
            {
                "id": "oo-3",
                "name": "Coonoor Ridgeway",
                "startKm": 23,
                "endKm": 36,
                "quality": "excellent",
                "tech": "4G",
                "signalDbm": -79,
                "confidence": 0.91,
                "source": "Measured (Demo)",
                "lat": 11.353,
                "lng": 76.795,
                "elevationM": 1850,
                "operatorScores": {
                    "Jio": {"quality": "excellent", "dbm": -77, "tech": "5G"},
                    "Airtel": {"quality": "excellent", "dbm": -79, "tech": "4G"},
                    "Vi": {"quality": "moderate", "dbm": -88, "tech": "4G"},
                    "BSNL": {"quality": "moderate", "dbm": -89, "tech": "4G"},
                },
            },
            {
                "id": "oo-4",
                "name": "Wellington to Ooty",
                "startKm": 36,
                "endKm": 52.8,
                "quality": "excellent",
                "tech": "5G",
                "signalDbm": -73,
                "confidence": 0.94,
                "source": "Measured (Demo)",
                "lat": 11.41,
                "lng": 76.704,
                "elevationM": 2240,
                "operatorScores": {
                    "Jio": {"quality": "excellent", "dbm": -73, "tech": "5G"},
                    "Airtel": {"quality": "excellent", "dbm": -74, "tech": "5G"},
                    "Vi": {"quality": "excellent", "dbm": -82, "tech": "4G"},
                    "BSNL": {"quality": "moderate", "dbm": -87, "tech": "4G"},
                },
            },
        ],
    },
    {
        "id": "rt-kodai",
        "name": "Dindigul → Kodaikanal Ghat",
        "origin": "Dindigul Bypass",
        "destination": "Kodaikanal Lake",
        "distance_km": 96.2,
        "eta_minutes": 162,
        "network_risk_score": 54,
        "safety_score": 76,
        "dead_zone_count": 3,
        "recommended_operator": "BSNL",
        "terrain": "Dense Mist · Pine Ridges",
        "is_alternative": False,
        "is_saved": True,
        "last_travelled": "3 weeks ago",
        "segments": [
            {
                "id": "kd-1",
                "name": "Batlagundu Plains",
                "startKm": 0,
                "endKm": 32,
                "quality": "excellent",
                "tech": "5G",
                "signalDbm": -71,
                "confidence": 0.94,
                "source": "Measured (Demo)",
                "lat": 10.163,
                "lng": 77.756,
                "elevationM": 320,
                "operatorScores": {
                    "Jio": {"quality": "excellent", "dbm": -71, "tech": "5G"},
                    "Airtel": {"quality": "excellent", "dbm": -73, "tech": "5G"},
                    "Vi": {"quality": "moderate", "dbm": -86, "tech": "4G"},
                    "BSNL": {"quality": "moderate", "dbm": -90, "tech": "4G"},
                },
            },
            {
                "id": "kd-2",
                "name": "Dum Dum Rock Bend",
                "startKm": 32,
                "endKm": 48,
                "quality": "no_signal",
                "tech": "None",
                "signalDbm": -121,
                "confidence": 0.79,
                "source": "Community Report (Demo)",
                "lat": 10.195,
                "lng": 77.61,
                "elevationM": 1210,
                "operatorScores": {
                    "Jio": {"quality": "no_signal", "dbm": -121, "tech": "None"},
                    "Airtel": {"quality": "no_signal", "dbm": -119, "tech": "None"},
                    "Vi": {"quality": "no_signal", "dbm": -125, "tech": "None"},
                    "BSNL": {"quality": "weak", "dbm": -107, "tech": "2G"},
                },
            },
            {
                "id": "kd-3",
                "name": "Perumal Malai Approach",
                "startKm": 48,
                "endKm": 70,
                "quality": "moderate",
                "tech": "4G",
                "signalDbm": -92,
                "confidence": 0.82,
                "source": "Predicted (AI Demo Model)",
                "lat": 10.228,
                "lng": 77.542,
                "elevationM": 1790,
                "operatorScores": {
                    "Jio": {"quality": "weak", "dbm": -101, "tech": "3G"},
                    "Airtel": {"quality": "moderate", "dbm": -92, "tech": "4G"},
                    "Vi": {"quality": "weak", "dbm": -105, "tech": "2G"},
                    "BSNL": {"quality": "moderate", "dbm": -88, "tech": "4G"},
                },
            },
            {
                "id": "kd-4",
                "name": "Kodaikanal Lake Road",
                "startKm": 70,
                "endKm": 96.2,
                "quality": "excellent",
                "tech": "4G",
                "signalDbm": -78,
                "confidence": 0.91,
                "source": "Measured (Demo)",
                "lat": 10.238,
                "lng": 77.489,
                "elevationM": 2133,
                "operatorScores": {
                    "Jio": {"quality": "excellent", "dbm": -78, "tech": "4G"},
                    "Airtel": {"quality": "excellent", "dbm": -77, "tech": "5G"},
                    "Vi": {"quality": "moderate", "dbm": -89, "tech": "4G"},
                    "BSNL": {"quality": "excellent", "dbm": -80, "tech": "4G"},
                },
            },
        ],
    },
]

SIGNAL_SERIES = [
    ("0 km", 0, {"Airtel": -74, "Jio": -76, "BSNL": -92, "Vi": -88}),
    ("14 km", 14, {"Airtel": -79, "Jio": -78, "BSNL": -94, "Vi": -92}),
    ("28 km", 28, {"Airtel": -91, "Jio": -93, "BSNL": -95, "Vi": -103}),
    ("44 km", 44, {"Airtel": -105, "Jio": -108, "BSNL": -104, "Vi": -118}),
    ("56 km", 56, {"Airtel": -119, "Jio": -120, "BSNL": -110, "Vi": -124}),
    ("68 km", 68, {"Airtel": -90, "Jio": -94, "BSNL": -92, "Vi": -106}),
    ("82 km", 82, {"Airtel": -111, "Jio": -118, "BSNL": -109, "Vi": -122}),
    ("102 km", 102, {"Airtel": -76, "Jio": -78, "BSNL": -81, "Vi": -90}),
]


def _signal_quality_from_dbm(dbm: int) -> str:
    if dbm < -112:
        return "no_signal"
    if dbm < -98:
        return "weak"
    if dbm < -84:
        return "moderate"
    return "excellent"


def seed_database() -> dict:
    if not SEED_DEMO_DATA:
        return {"seeded": False, "reason": "SEED_DEMO_DATA is false"}

    db = SessionLocal()
    seeded_counts: dict[str, int] = {}
    try:
        # 1. Network Operators
        if db.query(NetworkOperator).count() == 0:
            for op in OPERATORS_SEED:
                db.add(
                    NetworkOperator(
                        id=op["id"],
                        name=op["name"],
                        color_hex=op["color_hex"],
                        avg_signal_dbm=op["avg_signal_dbm"],
                        availability_pct=op["availability_pct"],
                        hill_reliability_pct=op["hill_reliability_pct"],
                        avg_speed_mbps=op["avg_speed_mbps"],
                        latency_ms=op["latency_ms"],
                        dead_zones_per_100km=op["dead_zones_per_100km"],
                        tech_mix_json=json.dumps(op["tech_mix"]),
                        is_demo=True,
                    )
                )
            seeded_counts["network_operators"] = len(OPERATORS_SEED)

        # 2. Demo User + Profile + Privacy + Theme + Stats
        # Lookup order: first by DEMO_USER_ID, then by DEMO_USER_EMAIL; create only if neither exists.
        user = db.query(UserAccount).filter(UserAccount.id == DEMO_USER_ID).first()
        if not user:
            user = db.query(UserAccount).filter(UserAccount.email == DEMO_USER_EMAIL).first()
        if not user:
            user = UserAccount(
                id=DEMO_USER_ID,
                display_name="Kaviya",
                email=DEMO_USER_EMAIL,
                password_hash=hash_password(DEMO_USER_PASSWORD),
                preferred_operator="Airtel",
                location_sharing_consent=True,
                community_data_consent=False,
                auto_preemptive_alerts=True,
                is_demo_account=True,
            )
            db.add(user)
            db.flush()
            seeded_counts["users"] = 1

        if not db.query(UserProfile).filter(UserProfile.user_id == user.id).first():
            db.add(
                UserProfile(
                    id=f"prof-{user.id}",
                    user_id=user.id,
                    home_base="Coimbatore, Tamil Nadu",
                    preferred_operator="Airtel",
                    secondary_operator="BSNL",
                    blood_group="O+",
                    emergency_note="Prefers family notified before crossing Western Ghats dead zones.",
                    medical_allergies="None reported",
                    battery_pct=78,
                )
            )
            seeded_counts["user_profiles"] = 1

        if not db.query(UserPrivacySettings).filter(UserPrivacySettings.user_id == user.id).first():
            db.add(
                UserPrivacySettings(
                    id=f"priv-{user.id}",
                    user_id=user.id,
                    location_sharing_consent=True,
                    community_data_consent=False,
                    auto_preemptive_alerts=True,
                    auto_network_restored_alert=True,
                    low_battery_alert_enabled=True,
                    low_battery_threshold=25,
                    share_approximate_only=True,
                )
            )
            seeded_counts["user_privacy_settings"] = 1

        if not db.query(UserThemeSettings).filter(UserThemeSettings.user_id == user.id).first():
            db.add(
                UserThemeSettings(
                    id=f"thm-{user.id}",
                    user_id=user.id,
                    palette="cream",
                    reduced_motion=False,
                    show_net_buddy=True,
                    show_animated_world=True,
                    show_demo_banner=True,
                )
            )
            seeded_counts["user_theme_settings"] = 1

        if not db.query(TravelStatistics).filter(TravelStatistics.user_id == user.id).first():
            weekly = [
                {"day": "Mon", "km": 24, "availability": 94, "safetyScore": 95},
                {"day": "Tue", "km": 18, "availability": 91, "safetyScore": 92},
                {"day": "Wed", "km": 42, "availability": 83, "safetyScore": 88},
                {"day": "Thu", "km": 12, "availability": 96, "safetyScore": 97},
                {"day": "Fri", "km": 64, "availability": 78, "safetyScore": 84},
                {"day": "Sat", "km": 102, "availability": 79, "safetyScore": 86},
                {"day": "Sun", "km": 35, "availability": 89, "safetyScore": 91},
            ]
            db.add(
                TravelStatistics(
                    id=f"stat-{user.id}",
                    user_id=user.id,
                    total_distance_km=384.0,
                    total_journeys=12,
                    avg_availability_pct=86.0,
                    dead_zones_discovered=9,
                    completed_safely=12,
                    weekly_summary_json=json.dumps(weekly),
                    is_demo=True,
                )
            )
            seeded_counts["travel_statistics"] = 1

        # 3. Trusted Contacts
        if db.query(TrustedContact).filter(TrustedContact.user_id == user.id).count() == 0:
            contacts = [
                ("ct-1", "Meenakshi Sundaram", "Mother", "+91 ••••• 84210", 1, True, True, True, True, "Demo contact · Awaiting live SMS/FCM gateway"),
                ("ct-2", "Arjun Sundaram", "Father", "+91 ••••• 91044", 2, True, True, True, True, None),
                ("ct-3", "Karthik Raman", "Brother", "+91 ••••• 66302", 3, True, False, True, False, None),
                ("ct-4", "Divya Krishnan", "Travel Buddy", "+91 ••••• 52719", 4, False, True, True, True, None),
            ]
            for cid, name, rel, phone, pri, np_, nr, ns, sl, ack in contacts:
                db.add(
                    TrustedContact(
                        id=cid,
                        user_id=user.id,
                        name=name,
                        relationship_label=rel,
                        phone_masked=phone,
                        priority=pri,
                        notify_preemptive=np_,
                        notify_restored=nr,
                        notify_sos=ns,
                        share_live_location=sl,
                        last_ack=ack,
                    )
                )
            seeded_counts["trusted_contacts"] = len(contacts)

        # 4. Saved Routes + Coverage Records + Dead Zones
        if db.query(SavedRoute).filter(SavedRoute.user_id == user.id).count() == 0:
            cov_count = 0
            dz_count = 0
            for rt in ROUTES_SEED:
                db.add(
                    SavedRoute(
                        id=rt["id"],
                        user_id=user.id,
                        name=rt["name"],
                        origin=rt["origin"],
                        destination=rt["destination"],
                        distance_km=rt["distance_km"],
                        eta_minutes=rt["eta_minutes"],
                        network_risk_score=rt["network_risk_score"],
                        safety_score=rt["safety_score"],
                        dead_zone_count=rt["dead_zone_count"],
                        recommended_operator=rt["recommended_operator"],
                        terrain=rt["terrain"],
                        is_alternative=rt["is_alternative"],
                        is_saved=rt["is_saved"],
                        last_travelled=rt["last_travelled"],
                        segments_json=json.dumps(rt["segments"]),
                        is_demo=True,
                    )
                )
                for seg in rt["segments"]:
                    db.add(
                        NetworkCoverageRecord(
                            id=f"cov-{seg['id']}",
                            route_id=rt["id"],
                            operator_id=rt["recommended_operator"].lower(),
                            segment_name=seg["name"],
                            start_km=seg["startKm"],
                            end_km=seg["endKm"],
                            technology=seg["tech"],
                            quality=seg["quality"],
                            signal_dbm=seg["signalDbm"],
                            confidence=seg["confidence"],
                            elevation_m=seg["elevationM"],
                            approx_lat=round(seg["lat"], 2),
                            approx_lng=round(seg["lng"], 2),
                            data_source=seg["source"],
                            note=seg.get("note"),
                        )
                    )
                    cov_count += 1
                    if seg["quality"] == "no_signal":
                        db.add(
                            NetworkDeadZone(
                                id=f"dz-{seg['id']}",
                                route_id=rt["id"],
                                name=seg["name"],
                                route_label=rt["name"],
                                start_km=seg["startKm"],
                                end_km=seg["endKm"],
                                est_duration_min=max(8, int((seg["endKm"] - seg["startKm"]) * 1.9)),
                                avg_signal_dbm=seg["signalDbm"],
                                report_count=32 if seg["id"] == "vp-4" else 18,
                                confidence=seg["confidence"],
                                risk_level="Critical",
                                recovery_point="Next connected checkpoint",
                                approx_lat=round(seg["lat"], 2),
                                approx_lng=round(seg["lng"], 2),
                                data_source=seg["source"],
                            )
                        )
                        dz_count += 1
            seeded_counts["saved_routes"] = len(ROUTES_SEED)
            seeded_counts["network_coverage_records"] = cov_count
            seeded_counts["network_dead_zones"] = dz_count

        # 5. Signal History
        if db.query(SignalHistory).count() == 0:
            cnt = 0
            for label, km, vals in SIGNAL_SERIES:
                for op_name, dbm in vals.items():
                    db.add(
                        SignalHistory(
                            id=f"sig-{op_name.lower()}-{int(km)}",
                            operator_id=op_name.lower(),
                            operator_name=op_name,
                            route_id="rt-valparai",
                            sample_label=label,
                            km_marker=float(km),
                            signal_dbm=dbm,
                            technology="5G" if dbm > -80 else "4G" if dbm > -96 else "2G" if dbm > -112 else "None",
                            quality=_signal_quality_from_dbm(dbm),
                            data_source="Demo Corridor Sample",
                        )
                    )
                    cnt += 1
            seeded_counts["signal_history"] = cnt

        # 6. Journey History
        if db.query(JourneyHistory).filter(JourneyHistory.user_id == user.id).count() == 0:
            journeys = [
                ("jr-1", "rt-valparai", "Misty Morning Climb to Valparai", "Coimbatore → Valparai Hills", "2026-12-18", 102.4, 178, 79, 2, "Serene", "Spotted Nilgiri tahr near Hairpin 14 after pre-emptive family alert went out.", "Switched to Airtel before Monkey Falls. Family stayed calm because recovery was expected near Attakatti."),
                ("jr-2", "rt-ooty-alt", "Golden Hour Along Coonoor Ridge", "Mettupalayam → Ooty (Coonoor Road)", "2026-12-11", 52.8, 112, 91, 1, "Triumphant", "Zero dropped check-ins; strongest 5G coverage along the whole plateau.", "Coonoor alternative road added 12 minutes compared to Kotagiri shortcut but gave steadier signal."),
                ("jr-3", "rt-kodai", "Pine Forest Crossing to Kodaikanal", "Dindigul → Kodaikanal Ghat", "2026-11-29", 96.2, 171, 68, 3, "Cautious", "BSNL fallback held 2G voice bar through Perumal Malai mist belt.", "Cached offline route map saved us at Dum Dum Rock bend. Definitely keeping emergency offline queue enabled."),
            ]
            for jid, rid, title, rname, jdate, dist, dur, avail, dzc, mood, hl, notes in journeys:
                db.add(
                    JourneyHistory(
                        id=jid,
                        user_id=user.id,
                        route_id=rid,
                        title=title,
                        route_name=rname,
                        journey_date=jdate,
                        distance_km=dist,
                        duration_min=dur,
                        availability_pct=avail,
                        dead_zones_crossed=dzc,
                        mood=mood,
                        highlight=hl,
                        notes=notes,
                        is_demo=True,
                    )
                )
            seeded_counts["journey_history"] = len(journeys)

        # 7. Emergency SOS Records & Delivery Status
        if db.query(EmergencySosRecord).filter(EmergencySosRecord.user_id == user.id).count() == 0:
            alerts = [
                ("al-101", "Pre-emptive Alert", "Sent", "Mobile Internet", "Aliyar Checkpost Approach (Cell ID ~404-45-219)", "Cell-Tower Estimate (Demo)", 420, "Network Alert: Approaching weak connectivity near Hairpin 9–18. Last reported cell area: Aliyar Checkpost Approach. Expected recovery near Attakatti Ridge.", ["Meenakshi Sundaram", "Arjun Sundaram"], "Demo simulation record. Real push/SMS delivery requires FCM or native Android carrier bridge."),
                ("al-102", "Network Restored", "Sent", "Mobile Internet", "Attakatti Ridge Recovery (Cell ID ~404-45-308)", "Network-Based Estimate (Demo)", 310, "Network Restored! The traveller is reachable again near Attakatti Ridge. Estimated signal: 4G Moderate (-93 dBm).", ["Meenakshi Sundaram", "Arjun Sundaram", "Divya Krishnan"], "Dispatched automatically in demo mode once route simulation exited dead zone."),
                ("al-103", "Check-in", "Sent", "Wi-Fi Internet", "Coonoor Ridgeway Checkpoint", "User-Confirmed Checkpoint", None, "Safe check-in confirmed at Coonoor Ridgeway tea stop.", ["Meenakshi Sundaram"], "User-confirmed manual checkpoint — no GPS used."),
            ]
            for aid, etype, status, chan, loc, lsrc, acc, msg, recips, note in alerts:
                db.add(
                    EmergencySosRecord(
                        id=aid,
                        user_id=user.id,
                        event_type=etype,
                        status=status,
                        channel=chan,
                        location_label=loc,
                        location_source=lsrc,
                        accuracy_meters=acc,
                        message=msg,
                        recipients_json=json.dumps(recips),
                        attempts=1,
                        is_resolved=True,
                        honest_note=note,
                        is_demo=True,
                    )
                )
                for rname in recips:
                    db.add(
                        EmergencyDeliveryStatus(
                            id=f"del-{aid}-{uuid.uuid4().hex[:6]}",
                            sos_record_id=aid,
                            recipient_name=rname,
                            channel=chan,
                            status=status,
                            attempt_number=1,
                            honest_note=note,
                        )
                    )
            seeded_counts["emergency_sos_records"] = len(alerts)

        # 8. Journey Check-ins
        if db.query(JourneyCheckin).filter(JourneyCheckin.user_id == user.id).count() == 0:
            db.add(
                JourneyCheckin(
                    id="chk-seed-1",
                    user_id=user.id,
                    location_label="Coonoor Ridgeway Checkpoint",
                    location_source="user_confirmed_checkpoint",
                    status="sent",
                    note="Safe check-in confirmed at Coonoor Ridgeway tea stop.",
                    timer_minutes=30,
                    recipients_json=json.dumps(["Meenakshi Sundaram", "Arjun Sundaram"]),
                    is_demo=True,
                )
            )
            seeded_counts["journey_checkins"] = 1

        # 9. Network Alerts
        if db.query(NetworkAlert).filter(NetworkAlert.user_id == user.id).count() == 0:
            db.add(
                NetworkAlert(
                    id="na-1",
                    user_id=user.id,
                    alert_type="dead_zone_warning",
                    severity="warning",
                    title="Dead Zone Forecast: Monkey Falls Shadow Canyon",
                    body="Estimated ~12 km no-signal corridor predicted along Hairpin 9–18 (AI Demo Model, 81% confidence).",
                    route_name="Coimbatore → Valparai Hills",
                    location_label="Hairpin 9–18 Canopy",
                    is_demo=True,
                )
            )
            seeded_counts["network_alerts"] = 1

        # 10. Achievements
        if db.query(Achievement).filter(Achievement.user_id == user.id).count() == 0:
            badges = [
                ("bd-1", "first_journey", "First Journey", "Completed your very first mapped safe journey with NetBridge AI.", "Milestones", 1, 1, True, "Nov 2026", "compass"),
                ("bd-2", "safe_traveller", "Safe Traveller", "Configured 3+ trusted contacts and finished 5 check-in journeys.", "Safety", 5, 5, True, "Dec 2026", "shield"),
                ("bd-3", "route_explorer", "Route Explorer", "Compared alternative hill routes to minimize dead-zone risk.", "Navigation", 3, 5, False, None, "route"),
                ("bd-4", "network_explorer", "Network Explorer", "Contributed 5 privacy-safe approximate network measurements.", "Community", 4, 5, False, None, "radio"),
                ("bd-5", "travel_master", "Travel Master", "Logged 500 km of mindful, safety-aware travel with NetBuddy.", "Mastery", 384, 500, False, None, "crown"),
            ]
            for bid, key, title, desc, cat, prog, target, unl, unl_at, icon in badges:
                db.add(
                    Achievement(
                        id=bid,
                        user_id=user.id,
                        badge_key=key,
                        title=title,
                        description=desc,
                        category=cat,
                        progress=prog,
                        target=target,
                        unlocked=unl,
                        unlocked_at=unl_at,
                        icon=icon,
                    )
                )
            seeded_counts["achievements"] = len(badges)

        # 11. Travel Memories & Postcards
        if db.query(TravelMemory).filter(TravelMemory.user_id == user.id).count() == 0:
            mems = [
                ("mem-1", "Mist Over Aliyar Valley", "Aliyar Checkpost, TN", "Dec 18, 2026", "Calm skies right before the hairpin climb. Last 4G check-in sent to Mom!", ["#DCECE0", "#7A9E7E", "#3E7B78"], "moderate"),
                ("mem-2", "Emerald Tea Slopes", "Coonoor Ridge, Nilgiris", "Dec 11, 2026", "Crisp mountain air and uninterrupted 5G coverage along the whole ridge.", ["#E8F3E6", "#6D9B6E", "#35503A"], "excellent"),
                ("mem-3", "Quiet Pine Silence", "Dum Dum Rock Bend", "Nov 29, 2026", "Complete digital hush in the forest — grateful our family had the pre-alert.", ["#F3E9D8", "#A89476", "#536642"], "no_signal"),
            ]
            for mid, title, loc, mdate, cap, pal, stag in mems:
                db.add(
                    TravelMemory(
                        id=mid,
                        user_id=user.id,
                        title=title,
                        location=loc,
                        memory_date=mdate,
                        caption=cap,
                        palette_json=json.dumps(pal),
                        signal_tag=stag,
                    )
                )
            seeded_counts["travel_memories"] = len(mems)

        if db.query(TravelPostcard).filter(TravelPostcard.user_id == user.id).count() == 0:
            pcs = [
                ("pc-1", "Greetings from Valparai!", "Coimbatore → Valparai Hills", "Crossed 40 hairpins safely with NetBuddy guiding our coverage checkpoints.", "WESTERN GHATS · 1,190m", "forest", 102.4, 84),
                ("pc-2", "Blue Mist in the Nilgiris", "Mettupalayam → Ooty", "Smooth 91% network availability along the Coonoor scenic ridgeway.", "NILGIRIS · 2,240m", "mist", 52.8, 93),
            ]
            for pid, title, rlabel, msg, stamp, thm, dist, sscore in pcs:
                db.add(
                    TravelPostcard(
                        id=pid,
                        user_id=user.id,
                        title=title,
                        route_label=rlabel,
                        message=msg,
                        stamp=stamp,
                        theme=thm,
                        distance_km=dist,
                        safety_score=sscore,
                    )
                )
            seeded_counts["travel_postcards"] = len(pcs)

        # 12. Notifications
        if db.query(Notification).filter(Notification.user_id == user.id).count() == 0:
            notifs = [
                ("nt-1", "alert", "Upcoming Dead Zone Predicted Ahead", "Hairpin 9–18 Canopy shows weak 2G transitioning to a ~12 km no-signal canyon (AI Demo Model, 81% confidence).", "warning", "/dead-zones", False, "8 min ago"),
                ("nt-2", "safety", "Pre-emptive Notice Ready for 3 Contacts", "Meenakshi, Arjun and Karthik are configured to receive an automatic alert before coverage drops.", "info", "/trusted-contacts", False, "22 min ago"),
                ("nt-3", "restored", "Recovery Forecast: Attakatti Ridge", "Airtel & BSNL show strongest recovery odds near km 63 (~4G/3G moderate).", "success", "/signal-recovery", True, "1 hr ago"),
                ("nt-4", "battery", "Low Battery Travel Tip", "Weak signal drains radios faster. Enable Battery Saver below 30% during mountain crossings.", "info", "/safety", True, "3 hrs ago"),
                ("nt-5", "achievement", "Badge Progress: Network Explorer (4/5)", "Log one more consented approximate signal report to unlock Network Explorer!", "success", "/achievements", True, "Yesterday"),
            ]
            for nid, cat, title, body, sev, link, read, ts in notifs:
                db.add(
                    Notification(
                        id=nid,
                        user_id=user.id,
                        category=cat,
                        title=title,
                        body=body,
                        severity=sev,
                        link=link,
                        is_read=read,
                        timestamp_label=ts,
                        is_demo=True,
                    )
                )
            seeded_counts["notifications"] = len(notifs)

        # 13. Community Measurements
        if db.query(CommunityMeasurement).count() == 0:
            reports = [
                ("cm-1", "Priya N.", "Airtel", "4G", -88, "moderate", 14.2, 42, 0.8, "Attakatti Ridge Viewpoint", 10.37, 76.94, "Verified Field (Demo)"),
                ("cm-2", "Surya K.", "Jio", "None", -121, "no_signal", 0.0, None, 100.0, "Monkey Falls Shadow Canyon", 10.40, 76.95, "Community Submitted"),
                ("cm-3", "Nithya R.", "BSNL", "2G", -108, "weak", 0.2, 310, 12.4, "Sholayar Forest Dip", 10.34, 76.93, "Community Submitted"),
                ("cm-4", "Harish V.", "Vi", "4G", -90, "moderate", 9.8, 65, 1.9, "Valparai Town Bazaar", 10.33, 76.96, "Verified Field (Demo)"),
                ("cm-5", "Ananya M.", "Jio", "5G", -74, "excellent", 118.5, 18, 0.1, "Coonoor Ridgeway", 11.35, 76.80, "Verified Field (Demo)"),
            ]
            for rid, contrib, op, tech, dbm, q, thr, lat_ms, loss, area, alat, alng, dq in reports:
                db.add(
                    CommunityMeasurement(
                        id=rid,
                        contributor_alias=contrib,
                        operator=op,
                        technology=tech,
                        signal_dbm=dbm,
                        quality=q,
                        throughput_mbps=thr,
                        latency_ms=lat_ms,
                        packet_loss_pct=loss,
                        area_label=area,
                        approx_lat=round(alat, 2),
                        approx_lng=round(alng, 2),
                        data_quality=dq,
                        data_source="demo_seed_report",
                        is_demo=True,
                    )
                )
            seeded_counts["community_measurements"] = len(reports)

        db.commit()
        return {"seeded": True, "inserted": seeded_counts, "demo_user_id": user.id}
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
