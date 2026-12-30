"""Unit & integration tests for Phase 2 native Android telemetry ingestion & permissions."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

from sqlalchemy import inspect

_TMP = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(_TMP.name, 'test_native.db')}"
os.environ["JWT_SECRET"] = "test-secret-only-not-prod-0123456789abcdef"
os.environ["SEED_DEMO_DATA"] = "false"
os.environ["SUPABASE_URL"] = ""
os.environ["OPENROUTESERVICE_API_KEY"] = "test-key-never-real"

sys.path.insert(0, os.path.dirname(__file__))

import database  # noqa: E402
from database import DriveTestMeasurement, SessionLocal, UserAccount  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402
from migrations import run_migrations  # noqa: E402
from security import create_access_token, hash_password  # noqa: E402


class TestNativeTelemetry(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        run_migrations()
        cls.client = TestClient(app)
        db = SessionLocal()
        try:
            u = UserAccount(
                id="usr-native-tester",
                display_name="Native Tester",
                email="nativetester@example.com",
                password_hash=hash_password("TestPass123!"),
                preferred_operator="Jio",
                is_demo_account=False,
            )
            db.add(u)
            db.commit()
            cls.token = create_access_token(u.id, u.email)
        finally:
            db.close()

    @classmethod
    def tearDownClass(cls) -> None:
        database.engine.dispose()
        _TMP.cleanup()

    def setUp(self) -> None:
        db = SessionLocal()
        try:
            db.query(DriveTestMeasurement).delete()
            db.commit()
        finally:
            db.close()

    def _ts(self, mins_ago: int = 2) -> str:
        return (datetime.now(timezone.utc) - timedelta(minutes=mins_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")

    def test_additive_migration_columns_present_and_idempotent(self) -> None:
        res = run_migrations()
        self.assertIn("drive_test_measurements", res["tables"])
        cols = {c["name"] for c in inspect(database.engine).get_columns("drive_test_measurements")}
        for expected in (
            "metric_type", "rsrq_db", "sinr_db", "measurement_quality",
            "sim_slot", "subscription_id", "mcc", "mnc", "cell_id_hash",
            "location_accuracy_m", "android_sdk_int", "device_model",
            "service_state", "is_registered", "is_serving_cell",
        ):
            self.assertIn(expected, cols)

    def test_auth_and_consent_enforcement(self) -> None:
        sample = {
            "operator": "Jio", "technology": "5G", "metric_type": "NR_SSRSRP",
            "signal_dbm": -84, "lat": 11.341, "lng": 77.717, "measured_at": self._ts(),
        }
        r_unauth = self.client.post("/api/measurements/native-telemetry", json={"user_consented": True, "location_consented": True, "samples": [sample]})
        self.assertEqual(r_unauth.status_code, 401)

        headers = {"Authorization": f"Bearer {self.token}"}
        r_no_consent = self.client.post("/api/measurements/native-telemetry", json={"user_consented": False, "location_consented": True, "samples": [sample]}, headers=headers)
        self.assertEqual(r_no_consent.status_code, 403)
        r_no_loc = self.client.post("/api/measurements/native-telemetry", json={"user_consented": True, "location_consented": False, "samples": [sample]}, headers=headers)
        self.assertEqual(r_no_loc.status_code, 403)

    def test_dual_sim_unavailable_and_airplane_mode(self) -> None:
        headers = {"Authorization": f"Bearer {self.token}"}
        ts = self._ts()
        samples = [
            # SIM 0: Jio 5G NR SS-RSRP (high quality)
            {
                "mcc": "405", "mnc": "869", "technology": "5G", "metric_type": "NR_SSRSRP",
                "signal_dbm": -78, "rsrq_db": -11, "sinr_db": 18, "sim_slot": 0, "subscription_id": 1,
                "lat": 11.3410, "lng": 77.7172, "location_accuracy_m": 10.5, "measured_at": ts,
                "android_sdk_int": 34, "device_model": "Google Pixel 8", "service_state": "STATE_IN_SERVICE",
                "is_registered": True, "is_serving_cell": True,
            },
            # SIM 1: Airtel 4G LTE RSRP (very weak radio, high quality native measurement)
            {
                "operator": "Airtel", "technology": "4G", "metric_type": "LTE_RSRP",
                "signal_dbm": -116, "rsrq_db": -15, "sinr_db": -2, "sim_slot": 1, "subscription_id": 2,
                "lat": 11.3410, "lng": 77.7172, "location_accuracy_m": 12.0, "measured_at": ts,
                "android_sdk_int": 34, "device_model": "Google Pixel 8", "service_state": "STATE_IN_SERVICE",
                "is_registered": True, "is_serving_cell": True,
            },
            # UNAVAILABLE sentinel (2147483647) -> MUST be rejected, never inferred as no_signal!
            {
                "operator": "Vi", "technology": "4G", "metric_type": "LTE_RSRP",
                "signal_dbm": 2147483647, "lat": 11.3410, "lng": 77.7172, "measured_at": ts,
                "service_state": "STATE_IN_SERVICE",
            },
            # Zero dBm -> MUST be rejected, never stored as valid!
            {
                "operator": "Vi", "technology": "4G", "metric_type": "LTE_RSRP",
                "signal_dbm": 0, "lat": 11.3410, "lng": 77.7172, "measured_at": ts,
                "service_state": "STATE_IN_SERVICE",
            },
            # Airplane mode -> STATE_POWER_OFF -> truthfully recorded as no_signal / NONE!
            {
                "operator": "BSNL", "technology": "None", "metric_type": "NONE",
                "signal_dbm": None, "sim_slot": 0, "lat": 11.3410, "lng": 77.7172,
                "location_accuracy_m": 15.0, "measured_at": ts,
                "service_state": "STATE_POWER_OFF", "is_registered": False, "is_serving_cell": False,
            },
        ]

        resp = self.client.post(
            "/api/measurements/native-telemetry",
            json={"user_consented": True, "location_consented": True, "samples": samples},
            headers=headers,
        )
        self.assertEqual(resp.status_code, 201)
        data = resp.json()
        self.assertEqual(data["importedCount"], 3)
        self.assertEqual(data["rejectedCount"], 2)
        self.assertFalse(data["isDemo"])
        self.assertEqual(data["sourceType"], "android_native")

        db = SessionLocal()
        try:
            rows = {r.operator: r for r in db.query(DriveTestMeasurement).all()}
            self.assertEqual(rows["Jio"].metric_type, "NR_SSRSRP")
            self.assertEqual(rows["Jio"].quality, "excellent")
            self.assertEqual(rows["Jio"].measurement_quality, "high")
            self.assertEqual(rows["Jio"].sim_slot, 0)

            self.assertEqual(rows["Airtel"].metric_type, "LTE_RSRP")
            self.assertEqual(rows["Airtel"].quality, "very_weak")
            self.assertEqual(rows["Airtel"].measurement_quality, "high")
            self.assertEqual(rows["Airtel"].sim_slot, 1)

            self.assertEqual(rows["BSNL"].metric_type, "NONE")
            self.assertEqual(rows["BSNL"].quality, "no_signal")
            self.assertIsNone(rows["BSNL"].signal_dbm)
            self.assertEqual(rows["BSNL"].service_state, "STATE_POWER_OFF")
        finally:
            db.close()

    def test_android_manifest_requests_no_sms_call_log_or_contacts(self) -> None:
        manifest_path = os.path.join(os.path.dirname(__file__), "..", "android-bridge", "AndroidManifest.permissions.xml")
        with open(manifest_path, "r", encoding="utf-8") as fh:
            raw = fh.read()
        active_lines = "\n".join(
            ln for ln in raw.splitlines() if "uses-permission" in ln and not ln.strip().startswith("<!--")
        ).upper()
        for forbidden in ("READ_SMS", "SEND_SMS", "RECEIVE_SMS", "READ_CALL_LOG", "READ_CONTACTS"):
            self.assertNotIn(forbidden, active_lines)


if __name__ == "__main__":
    unittest.main(verbosity=2)
