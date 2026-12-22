"""Comprehensive real database & API integration tests for NetBridge AI."""

from __future__ import annotations

import json
import uuid
from fastapi.testclient import TestClient

from main import app


def run_all_tests() -> dict:
    results: dict = {"tests": []}
    def record(name: str, ok: bool, detail: str = ""):
        results["tests"].append({"name": name, "passed": ok, "detail": detail})
        assert ok, f"FAILED: {name} — {detail}"

    with TestClient(app) as client:
        # 1. Health & DB connection
        r = client.get("/api/health")
        assert r.status_code == 200
        h = r.json()
        record("health_db_connected", h["database_connected"] is True and h["database_type"] == "SQLite", str(h["counts"]))
        record("gps_disabled_flag", h["gps_used"] is False)

        # 2. Bootstrap hydration
        r = client.get("/api/bootstrap")
        assert r.status_code == 200
        boot = r.json()
        record(
            "bootstrap_hydration",
            len(boot["contacts"]) >= 4 and len(boot["routes"]) >= 3 and len(boot["diary"]) >= 3,
            f"contacts={len(boot['contacts'])}, routes={len(boot['routes'])}, diary={len(boot['diary'])}",
        )

        # 3. Auth Register + Bcrypt Login + Wrong Password Rejection + JWT access
        email = f"dbtest-{uuid.uuid4().hex[:8]}@netbridge.test"
        pw = "SafePass@2026!"
        r = client.post("/api/auth/register", json={"display_name": "DB Tester", "email": email, "password": pw, "preferred_operator": "BSNL"})
        record("auth_register", r.status_code == 201, str(r.status_code))
        reg = r.json()
        test_uid = reg["user_id"]

        r_bad = client.post("/api/auth/login", json={"email": email, "password": "wrong"})
        record("auth_reject_bad_password", r_bad.status_code == 401)

        r_login = client.post("/api/auth/login", json={"email": email, "password": pw})
        record("auth_login_bcrypt_jwt", r_login.status_code == 200 and "access_token" in r_login.json())
        auth_headers = {"Authorization": f"Bearer {r_login.json()['access_token']}"}

        # Verify plaintext password is NOT stored in DB
        from database import SessionLocal, UserAccount
        db = SessionLocal()
        u = db.query(UserAccount).filter(UserAccount.id == test_uid).first()
        db.close()
        record("password_hashed_bcrypt", u is not None and u.password_hash.startswith("$2") and pw not in u.password_hash)

        # 4. Trusted Contacts CRUD
        r = client.post("/api/contacts", json={"name": "Test Parent", "relationship": "Mother", "phone": "+91 90000 00001", "priority": 1}, headers=auth_headers)
        record("contact_create", r.status_code == 201)
        cid = r.json()["id"]

        r = client.get("/api/contacts", headers=auth_headers)
        record("contact_read", any(c["id"] == cid for c in r.json()))

        r = client.put(f"/api/contacts/{cid}", json={"priority": 2, "notifyRestored": False})
        record("contact_update", r.status_code == 200 and r.json()["priority"] == 2 and r.json()["notifyRestored"] is False)

        r = client.delete(f"/api/contacts/{cid}")
        record("contact_delete", r.status_code == 200 and r.json()["deleted"] is True)

        # 5. Saved Routes CRUD
        r = client.post(
            "/api/routes",
            json={
                "name": "Test Hill Pass",
                "origin": "Base Camp",
                "destination": "Ridge Top",
                "distanceKm": 42.5,
                "etaMinutes": 75,
                "riskScore": 30,
                "safetyScore": 88,
                "deadZoneCount": 1,
                "segments": [],
            },
            headers=auth_headers,
        )
        record("route_create", r.status_code == 201)
        rid = r.json()["id"]
        r = client.put(f"/api/routes/{rid}", json={"saved": False})
        record("route_update", r.status_code == 200 and r.json()["saved"] is False)
        r = client.delete(f"/api/routes/{rid}")
        record("route_delete", r.status_code == 200)

        # 6. Journey History CRUD
        r = client.post(
            "/api/journeys",
            json={
                "title": "Test Ridge Run",
                "routeName": "Base → Ridge",
                "date": "2026-12-20",
                "distanceKm": 25.0,
                "durationMin": 40,
                "availabilityPct": 90,
                "deadZonesCrossed": 0,
                "mood": "Serene",
                "highlight": "Clear sky",
            },
            headers=auth_headers,
        )
        record("journey_create", r.status_code == 201)
        jid = r.json()["id"]
        r = client.delete(f"/api/journeys/{jid}")
        record("journey_delete", r.status_code == 200)

        # 7. Honest Emergency SOS Blackout Queue & Retry
        r_sos = client.post(
            "/api/emergency/alerts",
            json={
                "event_type": "SOS",
                "channel": "Mobile Internet",
                "location_label": "Shadow Canyon",
                "location_source": "cached_route_checkpoint",
                "message": "Test blackout SOS",
                "recipients": ["Test Parent"],
                "has_connectivity": False,
            },
            headers=auth_headers,
        )
        record(
            "sos_blackout_honest_pending",
            r_sos.status_code == 201 and r_sos.json()["status"] == "Pending" and len(r_sos.json()["deliveryStatuses"]) == 1,
            f"status={r_sos.json()['status']}, channel={r_sos.json()['channel']}",
        )
        r_retry = client.post("/api/emergency/alerts/retry", headers=auth_headers)
        record("sos_retry_queue", r_retry.status_code == 200 and r_retry.json()["retried"] == 1)

        # 8. Privacy, Theme & Profile Update
        r = client.put("/api/profile", json={"homeBase": "Ooty, Nilgiris", "bloodGroup": "AB+"}, headers=auth_headers)
        record("profile_update", r.status_code == 200 and r.json()["bloodGroup"] == "AB+")
        r = client.put("/api/privacy", json={"lowBatteryThreshold": 30}, headers=auth_headers)
        record("privacy_update", r.status_code == 200 and r.json()["lowBatteryThreshold"] == 30)
        r = client.put("/api/theme", json={"palette": "mist"}, headers=auth_headers)
        record("theme_update", r.status_code == 200 and r.json()["palette"] == "mist")

        # 9. Community Consent Enforcement (403 without consent, 201 with consent + coord rounding)
        r_deny = client.post(
            "/api/community/reports",
            json={"operator": "Airtel", "technology": "4G", "quality": "moderate", "area_label": "Test Bend", "approx_lat": 10.12345, "approx_lng": 76.98765, "user_consented": False},
        )
        record("community_consent_gate_403", r_deny.status_code == 403)
        r_ok = client.post(
            "/api/community/reports",
            json={"operator": "Airtel", "technology": "4G", "quality": "moderate", "area_label": "Test Bend", "approx_lat": 10.12345, "approx_lng": 76.98765, "user_consented": True},
        )
        record("community_coord_privacy_rounding", r_ok.status_code == 201 and r_ok.json()["approxLat"] == 10.12 and r_ok.json()["approxLng"] == 76.99)
        cm_id = r_ok.json()["id"]

        # Clean up test community report + test user (cascade deletes all child rows)
        from database import CommunityMeasurement
        db = SessionLocal()
        row = db.query(CommunityMeasurement).filter(CommunityMeasurement.id == cm_id).first()
        if row:
            db.delete(row)
            db.commit()
        db.close()

        r_del = client.delete(f"/api/users/{test_uid}")
        record("user_cascade_delete_cleanup", r_del.status_code == 200 and r_del.json()["deleted"] is True)

        # 10. Read-only Network Intelligence DB endpoints
        record("operators_endpoint", len(client.get("/api/operators").json()) == 4)
        record("coverage_endpoint", len(client.get("/api/coverage").json()) >= 15)
        record("dead_zones_endpoint", len(client.get("/api/dead-zones").json()) >= 3)
        record("signal_history_endpoint", len(client.get("/api/signal-history").json()) >= 32)
        record("notifications_endpoint", len(client.get("/api/notifications").json()) >= 5)
        record("achievements_endpoint", len(client.get("/api/achievements").json()) >= 5)
        record("memories_endpoint", len(client.get("/api/memories").json()) >= 3)
        record("postcards_endpoint", len(client.get("/api/postcards").json()) >= 2)

    results["total_passed"] = sum(1 for t in results["tests"] if t["passed"])
    results["total_tests"] = len(results["tests"])
    return results


if __name__ == "__main__":
    print(json.dumps(run_all_tests(), indent=2))
