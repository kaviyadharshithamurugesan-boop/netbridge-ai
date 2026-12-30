"""Unit & integration tests for the Reliable Emergency SOS Safety System."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest

from sqlalchemy import inspect

_TMP = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(_TMP.name, 'test_sos.db')}"
os.environ["JWT_SECRET"] = "test-secret-only-not-prod-0123456789abcdef"
os.environ["SEED_DEMO_DATA"] = "false"
os.environ["SUPABASE_URL"] = ""
os.environ["OPENROUTESERVICE_API_KEY"] = "test-key-never-real"

sys.path.insert(0, os.path.dirname(__file__))

import database  # noqa: E402
from database import EmergencySosRecord, SessionLocal, TrustedContact, UserAccount  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402
from migrations import run_migrations  # noqa: E402
from security import create_access_token, hash_password  # noqa: E402


class TestSosSafety(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        run_migrations()
        cls.client = TestClient(app)
        db = SessionLocal()
        try:
            u = UserAccount(
                id="usr-sos-tester",
                display_name="Ananya Test",
                email="ananya.sos@example.com",
                password_hash=hash_password("TestPass123!"),
                preferred_operator="Airtel",
                is_demo_account=False,
            )
            u_empty = UserAccount(
                id="usr-sos-nocontacts",
                display_name="NoContacts User",
                email="nocontacts@example.com",
                password_hash=hash_password("TestPass123!"),
                preferred_operator="Jio",
                is_demo_account=False,
            )
            db.add_all([u, u_empty])
            db.flush()
            # One SOS-enabled contact and one disabled contact
            db.add_all([
                TrustedContact(
                    id="ct-sos-1", user_id=u.id, name="Priya", relationship_label="Mother",
                    phone_masked="+91-98XXXX1234", priority=1, notify_sos=True,
                ),
                TrustedContact(
                    id="ct-sos-off", user_id=u.id, name="OldFriend", relationship_label="Friend",
                    phone_masked="+91-99XXXX0000", priority=2, notify_sos=False,
                ),
            ])
            db.commit()
            cls.token = create_access_token(u.id, u.email)
            cls.token_empty = create_access_token(u_empty.id, u_empty.email)
        finally:
            db.close()

    @classmethod
    def tearDownClass(cls) -> None:
        database.engine.dispose()
        _TMP.cleanup()

    def setUp(self) -> None:
        db = SessionLocal()
        try:
            db.query(EmergencySosRecord).delete()
            db.commit()
        finally:
            db.close()

    def test_additive_sos_migration_columns_present(self) -> None:
        run_migrations()
        cols = {c["name"] for c in inspect(database.engine).get_columns("emergency_sos_records")}
        for expected in (
            "idempotency_key", "lat", "lng", "maps_url", "user_name",
            "journey_status", "network_status", "battery_pct", "audit_log_json",
        ):
            self.assertIn(expected, cols)

    def test_requires_authentication(self) -> None:
        resp = self.client.post(
            "/api/emergency/alerts",
            json={"location_label": "Erode", "message": "Help", "has_connectivity": True},
        )
        self.assertEqual(resp.status_code, 401)
        self.assertEqual(self.client.post("/api/emergency/alerts/sos-123/retry").status_code, 401)

    def test_online_sos_uses_db_contacts_hides_phone_and_deduplicates(self) -> None:
        headers = {"Authorization": f"Bearer {self.token}"}
        payload = {
            "idempotency_key": "sos-idem-test-0001",
            "event_type": "SOS",
            "channel": "Mobile Internet",
            "location_label": "Live GPS (11.34100, 77.71720)",
            "location_source": "browser_gps_live",
            "accuracy_meters": 14,
            "lat": 11.341,
            "lng": 77.7172,
            "journey_status": "On route: Erode → Coimbatore",
            "network_status": "Online",
            "battery_pct": 64,
            "message": "Emergency assistance needed",
            # Client attempts to spoof a deleted/arbitrary contact — backend MUST ignore this!
            "recipients": ["Spoofed Stranger (+91-1111111111)"],
            "has_connectivity": True,
        }
        r1 = self.client.post("/api/emergency/alerts", json=payload, headers=headers)
        self.assertEqual(r1.status_code, 201)
        data = r1.json()
        self.assertEqual(data["status"], "Sent")
        self.assertNotEqual(data["status"], "Delivered")
        self.assertEqual(data["mapsUrl"], "https://www.google.com/maps?q=11.341000,77.717200")
        self.assertEqual(data["userName"], "Ananya Test")
        self.assertEqual(data["batteryPct"], 64)
        self.assertEqual(data["recipients"], ["Priya (Mother)"])
        self.assertNotIn("98XXXX1234", str(data))  # Phone number NEVER exposed
        self.assertNotIn("OldFriend", str(data))   # Disabled contact excluded
        self.assertNotIn("Spoofed", str(data))     # Spoofed recipient ignored
        self.assertEqual(len(data["auditLog"]), 1)

        # Duplicate request with same idempotency_key MUST return existing record without creating a 2nd row
        r2 = self.client.post("/api/emergency/alerts", json=payload, headers=headers)
        self.assertTrue(r2.json().get("duplicate"))
        self.assertEqual(r2.json()["id"], data["id"])

        db = SessionLocal()
        try:
            self.assertEqual(db.query(EmergencySosRecord).count(), 1)
        finally:
            db.close()

    def test_offline_and_sms_honesty_and_safe_retry(self) -> None:
        headers = {"Authorization": f"Bearer {self.token}"}
        # Offline SOS -> MUST be Pending, never Sent, no fake battery, no fake mapsUrl
        r_off = self.client.post(
            "/api/emergency/alerts",
            json={
                "idempotency_key": "sos-idem-off-0002",
                "event_type": "SOS",
                "channel": "Mobile Internet",
                "location_label": "Last cached near Aliyar",
                "location_source": "cached_route_checkpoint",
                "message": "Offline SOS test",
                "has_connectivity": False,
            },
            headers=headers,
        )
        self.assertEqual(r_off.status_code, 201)
        off_rec = r_off.json()
        self.assertEqual(off_rec["status"], "Pending")
        self.assertIsNone(off_rec["mapsUrl"])
        self.assertIsNone(off_rec["batteryPct"])
        self.assertIn("cannot send carrier sms", off_rec["honestNote"].lower())

        # SMS channel requested from web -> MUST stay Pending honestly
        r_sms = self.client.post(
            "/api/emergency/alerts",
            json={
                "idempotency_key": "sos-idem-sms-0003",
                "event_type": "SOS",
                "channel": "SMS (Carrier / Android Layer)",
                "location_label": "Erode",
                "location_source": "cached_route_checkpoint",
                "message": "SMS fallback test",
                "has_connectivity": True,
            },
            headers=headers,
        )
        self.assertEqual(r_sms.json()["status"], "Pending")
        self.assertIn("not supported from the web app", r_sms.json()["honestNote"].lower())

        # Safe per-alert retry -> Pending becomes Sent (attempts=2), second retry is idempotent (attempts stays 2!)
        r_ret = self.client.post(f"/api/emergency/alerts/{off_rec['id']}/retry", headers=headers)
        self.assertEqual(r_ret.status_code, 200)
        self.assertEqual(r_ret.json()["status"], "Sent")
        self.assertEqual(r_ret.json()["attempts"], 2)
        self.assertEqual(len(r_ret.json()["auditLog"]), 2)

        r_ret2 = self.client.post(f"/api/emergency/alerts/{off_rec['id']}/retry", headers=headers)
        self.assertEqual(r_ret2.json()["attempts"], 2)

    def test_no_trusted_contacts_stays_pending(self) -> None:
        headers = {"Authorization": f"Bearer {self.token_empty}"}
        resp = self.client.post(
            "/api/emergency/alerts",
            json={
                "idempotency_key": "sos-idem-nocontacts-0004",
                "event_type": "SOS",
                "channel": "Mobile Internet",
                "location_label": "Erode",
                "location_source": "browser_gps_live",
                "message": "No contacts configured",
                "has_connectivity": True,
            },
            headers=headers,
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.json()["status"], "Pending")
        self.assertEqual(resp.json()["recipients"], [])
        self.assertIn("no active sos-enabled trusted contacts", resp.json()["honestNote"].lower())


if __name__ == "__main__":
    unittest.main(verbosity=2)
