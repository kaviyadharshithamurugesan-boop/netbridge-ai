"""Comprehensive database, auth, ownership isolation & API integration tests for NetBridge AI."""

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
        # 1. Health & DB connection (public)
        r = client.get("/api/health")
        assert r.status_code == 200
        h = r.json()
        record("health_db_connected", h["database_connected"] is True, str(h["counts"]))
        record("gps_disabled_flag", h["gps_used"] is False)

        # 2. Verify unauthenticated access is BLOCKED (no automatic Demo User fallback!)
        record("bootstrap_requires_auth_401", client.get("/api/bootstrap").status_code == 401)
        record("contacts_requires_auth_401", client.get("/api/contacts").status_code == 401)
        record("routes_requires_auth_401", client.get("/api/routes").status_code == 401)
        record("profile_requires_auth_401", client.get("/api/profile").status_code == 401)
        record("sos_requires_auth_401", client.get("/api/emergency/alerts").status_code == 401)
        record("invalid_token_rejected_401", client.get("/api/bootstrap", headers={"Authorization": "Bearer invalid.jwt.token"}).status_code == 401)

        # 3. Register User A + Login + Bcrypt check
        email_a = f"usera-{uuid.uuid4().hex[:8]}@netbridge.test"
        pw = "SafePass@2026!"
        r = client.post("/api/auth/register", json={"display_name": "User A", "email": email_a, "password": pw, "preferred_operator": "BSNL"})
        record("auth_register_a", r.status_code == 201)
        uid_a = r.json()["user_id"]

        record("auth_reject_bad_password", client.post("/api/auth/login", json={"email": email_a, "password": "wrong"}).status_code == 401)

        r_login_a = client.post("/api/auth/login", json={"email": email_a, "password": pw})
        record("auth_login_a_jwt", r_login_a.status_code == 200 and "access_token" in r_login_a.json())
        hdr_a = {"Authorization": f"Bearer {r_login_a.json()['access_token']}"}

        # Verify password hashed with bcrypt
        from database import SessionLocal, UserAccount
        db = SessionLocal()
        ua = db.query(UserAccount).filter(UserAccount.id == uid_a).first()
        demo_row = db.query(UserAccount).filter(UserAccount.id == "usr-demo-kaviya").first()
        db.close()
        record("password_hashed_bcrypt", ua is not None and ua.password_hash.startswith("$2") and pw not in ua.password_hash)
        record("demo_user_preserved", demo_row is not None)

        # 4. Register User B to verify strict cross-user ownership isolation
        email_b = f"userb-{uuid.uuid4().hex[:8]}@netbridge.test"
        rb = client.post("/api/auth/register", json={"display_name": "User B", "email": email_b, "password": pw})
        uid_b = rb.json()["user_id"]
        hdr_b = {"Authorization": f"Bearer {rb.json()['access_token']}"}

        # 5. Authenticated Bootstrap returns isolated user data (no demo contacts leaked!)
        boot_a = client.get("/api/bootstrap", headers=hdr_a).json()
        record("bootstrap_isolated_new_user", boot_a["userId"] == uid_a and len(boot_a["contacts"]) == 0)

        # 6. Trusted Contacts CRUD + Cross-user isolation
        r = client.post("/api/contacts", json={"name": "A Parent", "relationship": "Mother", "phone": "+91 90000 00001", "priority": 1}, headers=hdr_a)
        record("contact_create", r.status_code == 201)
        cid = r.json()["id"]

        record("contact_read_owner", any(c["id"] == cid for c in client.get("/api/contacts", headers=hdr_a).json()))
        record("contact_read_cross_user_403", client.get(f"/api/contacts/{uid_a}", headers=hdr_b).status_code == 403)
        record("contact_update_cross_user_blocked", client.put(f"/api/contacts/{cid}", json={"priority": 5}, headers=hdr_b).status_code == 404)
        record("contact_delete_cross_user_blocked", client.delete(f"/api/contacts/{cid}", headers=hdr_b).status_code == 404)

        r = client.put(f"/api/contacts/{cid}", json={"priority": 2, "notifyRestored": False}, headers=hdr_a)
        record("contact_update_owner", r.status_code == 200 and r.json()["priority"] == 2 and r.json()["notifyRestored"] is False)
        record("contact_delete_owner", client.delete(f"/api/contacts/{cid}", headers=hdr_a).status_code == 200)

        # 7. Saved Routes CRUD + Cross-user isolation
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
            headers=hdr_a,
        )
        rid = r.json()["id"]
        record("route_cross_user_delete_blocked", client.delete(f"/api/routes/{rid}", headers=hdr_b).status_code == 404)
        record("route_update_owner", client.put(f"/api/routes/{rid}", json={"saved": False}, headers=hdr_a).status_code == 200)
        record("route_delete_owner", client.delete(f"/api/routes/{rid}", headers=hdr_a).status_code == 200)

        # 8. Journey History CRUD
        r = client.post(
            "/api/journeys",
            json={
                "title": "Test Ridge Run",
                "routeName": "Base → Ridge",
                "date": "2026-12-25",
                "distanceKm": 25.0,
                "durationMin": 40,
                "availabilityPct": 90,
                "deadZonesCrossed": 0,
                "mood": "Serene",
                "highlight": "Clear sky",
            },
            headers=hdr_a,
        )
        jid = r.json()["id"]
        record("journey_cross_user_delete_blocked", client.delete(f"/api/journeys/{jid}", headers=hdr_b).status_code == 404)
        record("journey_delete_owner", client.delete(f"/api/journeys/{jid}", headers=hdr_a).status_code == 200)

        # 9. Honest Emergency SOS Blackout Queue & Retry
        r_sos = client.post(
            "/api/emergency/alerts",
            json={
                "event_type": "SOS",
                "channel": "Mobile Internet",
                "location_label": "Shadow Canyon",
                "location_source": "cached_route_checkpoint",
                "message": "Test blackout SOS",
                "recipients": ["A Parent"],
                "has_connectivity": False,
            },
            headers=hdr_a,
        )
        record("sos_blackout_honest_pending", r_sos.status_code == 201 and r_sos.json()["status"] == "Pending")
        sos_id = r_sos.json()["id"]
        record("sos_cross_user_resolve_blocked", client.put(f"/api/emergency/alerts/{sos_id}/resolve", headers=hdr_b).status_code == 404)
        record("sos_retry_queue", client.post("/api/emergency/alerts/retry", headers=hdr_a).json()["retried"] == 1)

        # 10. Community Consent Gate + Auth Gate
        record(
            "community_requires_auth_401",
            client.post("/api/community/reports", json={"operator": "Airtel", "technology": "4G", "quality": "moderate", "area_label": "X", "approx_lat": 10.1, "approx_lng": 76.9, "user_consented": True}).status_code == 401,
        )
        record(
            "community_consent_gate_403",
            client.post("/api/community/reports", json={"operator": "Airtel", "technology": "4G", "quality": "moderate", "area_label": "X", "approx_lat": 10.1, "approx_lng": 76.9, "user_consented": False}, headers=hdr_a).status_code == 403,
        )
        r_ok = client.post(
            "/api/community/reports",
            json={"operator": "Airtel", "technology": "4G", "quality": "moderate", "area_label": "Test Bend", "approx_lat": 10.12345, "approx_lng": 76.98765, "user_consented": True},
            headers=hdr_a,
        )
        record("community_coord_privacy_rounding", r_ok.status_code == 201 and r_ok.json()["approxLat"] == 10.12 and r_ok.json()["approxLng"] == 76.99)

        # Clean up test community report & test users (never touching usr-demo-kaviya)
        from database import CommunityMeasurement
        db = SessionLocal()
        row = db.query(CommunityMeasurement).filter(CommunityMeasurement.id == r_ok.json()["id"]).first()
        if row:
            db.delete(row)
            db.commit()
        db.close()

        record("delete_cross_user_403", client.delete(f"/api/users/{uid_a}", headers=hdr_b).status_code == 403)
        record("delete_owner_a", client.delete(f"/api/users/{uid_a}", headers=hdr_a).status_code == 200)
        record("delete_owner_b", client.delete(f"/api/users/{uid_b}", headers=hdr_b).status_code == 200)

        # 11. Lazy ML model & reference endpoints
        record("operators_endpoint", len(client.get("/api/operators").json()) == 4)
        record("coverage_endpoint", len(client.get("/api/coverage").json()) >= 15)
        record("dead_zones_endpoint", len(client.get("/api/dead-zones").json()) >= 3)
        record("signal_history_endpoint", len(client.get("/api/signal-history").json()) >= 32)
        m = client.get("/api/model/metrics").json()
        record("lazy_ml_metrics", "accuracy" in m and "f1_score" in m)

    results["total_passed"] = sum(1 for t in results["tests"] if t["passed"])
    results["total_tests"] = len(results["tests"])
    return results


if __name__ == "__main__":
    print(json.dumps(run_all_tests(), indent=2))
