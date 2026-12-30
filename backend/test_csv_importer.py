"""Unit & integration tests for Phase B CSV Drive-Test Importer.

Runs strictly against an isolated temporary SQLite database (never touches
Production PostgreSQL or local project DB files).
"""

from __future__ import annotations

import asyncio
import os
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

_TMP = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(_TMP.name, 'test_csv.db')}"
os.environ["JWT_SECRET"] = "test-secret-only-not-prod-0123456789abcdef"
os.environ["SEED_DEMO_DATA"] = "false"
os.environ["SUPABASE_URL"] = ""
os.environ["OPENROUTESERVICE_API_KEY"] = "test-key-never-real"

sys.path.insert(0, os.path.dirname(__file__))

import database  # noqa: E402
from csv_importer import import_drive_test_csv  # noqa: E402
from database import DriveTestMeasurement, SessionLocal, UserAccount  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402
from migrations import run_migrations  # noqa: E402
from ml.pipeline import NetworkCoverageModel  # noqa: E402
from routing import GeocodedPlace, plan_real_road_route  # noqa: E402
from security import create_access_token, hash_password  # noqa: E402


class TestCsvDriveTestImporter(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        run_migrations()
        cls.client = TestClient(app)
        db = SessionLocal()
        try:
            u = UserAccount(
                id="usr-csv-tester",
                display_name="CSV Tester",
                email="csvtester@example.com",
                password_hash=hash_password("TestPass123!"),
                preferred_operator="Airtel",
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

    def _recent_ts(self, minutes_ago: int = 10) -> str:
        return (datetime.now(timezone.utc) - timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")

    def test_imports_all_operators_and_technologies_with_aliases(self) -> None:
        ts = self._recent_ts(15)
        csv_text = (
            "carrier,tech,measured_at,lat,lng,rsrp\n"
            f"Reliance Jio,5G,{ts},11.3410,77.7172,-82\n"
            f"Bharti Airtel,4G,{ts},11.3415,77.7175,-95\n"
            f"Vodafone Idea,3G,{ts},11.3420,77.7180,-99\n"
            f"BSNL Mobile,2G,{ts},11.3425,77.7185,-90\n"
            f"BSNL,None,{ts},11.3430,77.7190,\n"
        )
        db = SessionLocal()
        try:
            res = import_drive_test_csv(csv_text, db, user_id="usr-csv-tester")
            self.assertEqual(res["totalRows"], 5)
            self.assertEqual(res["importedCount"], 5)
            self.assertEqual(res["duplicateCount"], 0)
            self.assertEqual(res["rejectedCount"], 0)
            self.assertFalse(res["isDemo"])
            self.assertEqual(res["sourceType"], "drive_test_csv")
            self.assertEqual(res["operatorsSummary"], {"Jio": 1, "Airtel": 1, "Vi": 1, "BSNL": 2})
            self.assertEqual(res["techSummary"], {"5G": 1, "4G": 1, "3G": 1, "2G": 1, "None": 1})
        finally:
            db.close()

    def test_rejects_invalid_and_incomplete_rows_with_reasons(self) -> None:
        ts = self._recent_ts(10)
        future_ts = (datetime.now(timezone.utc) + timedelta(days=5)).strftime("%Y-%m-%dT%H:%M:%SZ")
        csv_text = (
            "operator,technology,timestamp,latitude,longitude,signal_dbm\n"
            f"UnknownTel,4G,{ts},11.34,77.71,-90\n"
            f"Airtel,6G,{ts},11.34,77.71,-90\n"
            f"Jio,4G,{ts},11.34,77.71,-20\n"
            f"Vi,4G,{ts},95.00,77.71,-90\n"
            f"BSNL,4G,{ts},11.34,77.71,\n"
            f"Airtel,4G,not-a-date,11.34,77.71,-90\n"
            f"Airtel,4G,{future_ts},11.34,77.71,-90\n"
            f"Airtel,4G,{ts},11.34,77.71,-88\n"
        )
        db = SessionLocal()
        try:
            res = import_drive_test_csv(csv_text, db, user_id="usr-csv-tester")
            self.assertEqual(res["totalRows"], 8)
            self.assertEqual(res["importedCount"], 1)
            self.assertEqual(res["rejectedCount"], 7)
            self.assertEqual(len(res["rejectedRows"]), 7)
            reasons = " | ".join(r["reason"] for r in res["rejectedRows"])
            self.assertIn("operator", reasons.lower())
            self.assertIn("technology", reasons.lower())
            self.assertIn("range", reasons.lower())
            self.assertIn("coordinates", reasons.lower())
            self.assertIn("missing signal_dbm", reasons.lower())
            self.assertIn("timestamp", reasons.lower())
        finally:
            db.close()

    def test_deduplicates_within_batch_and_on_reupload(self) -> None:
        ts = self._recent_ts(5)
        csv_text = (
            "operator,technology,timestamp,latitude,longitude,signal_dbm\n"
            f"Airtel,4G,{ts},11.3410,77.7172,-92\n"
            f"Airtel,4G,{ts},11.3410,77.7172,-92\n"
            f"Jio,5G,{ts},11.3420,77.7182,-80\n"
        )
        db = SessionLocal()
        try:
            first = import_drive_test_csv(csv_text, db, user_id="usr-csv-tester")
            self.assertEqual(first["importedCount"], 2)
            self.assertEqual(first["duplicateCount"], 1)

            second = import_drive_test_csv(csv_text, db, user_id="usr-csv-tester")
            self.assertEqual(second["importedCount"], 0)
            self.assertEqual(second["duplicateCount"], 3)
        finally:
            db.close()

    def test_api_auth_and_summary_endpoint(self) -> None:
        ts = self._recent_ts(5)
        csv_text = (
            "operator,technology,timestamp,latitude,longitude,signal_dbm\n"
            f"Jio,4G,{ts},11.3410,77.7172,-84\n"
        )
        # Unauthenticated must be rejected with 401
        r_unauth = self.client.post("/api/measurements/import-csv", json={"csvText": csv_text})
        self.assertEqual(r_unauth.status_code, 401)
        r_sum_unauth = self.client.get("/api/measurements/summary")
        self.assertEqual(r_sum_unauth.status_code, 401)

        headers = {"Authorization": f"Bearer {self.token}"}
        r_imp = self.client.post("/api/measurements/import-csv", json={"csvText": csv_text}, headers=headers)
        self.assertEqual(r_imp.status_code, 201)
        self.assertEqual(r_imp.json()["importedCount"], 1)

        r_bad = self.client.post("/api/measurements/import-csv", json={"csvText": "foo,bar\n1,2"}, headers=headers)
        self.assertEqual(r_bad.status_code, 400)

        r_sum = self.client.get("/api/measurements/summary", headers=headers)
        self.assertEqual(r_sum.status_code, 200)
        summary = r_sum.json()
        self.assertEqual(summary["totalCount"], 1)
        self.assertEqual(summary["operatorsSummary"]["Jio"], 1)
        self.assertFalse(summary["isDemo"])
        self.assertEqual(summary["sourceType"], "drive_test_csv")

    def test_missing_header_raises_value_error(self) -> None:
        db = SessionLocal()
        try:
            with self.assertRaises(ValueError):
                import_drive_test_csv("operator,technology\nAirtel,4G\n", db)
            with self.assertRaises(ValueError):
                import_drive_test_csv("operator,technology,timestamp,latitude,longitude\nAirtel,4G,2026-01-01T00:00:00Z,11,77\n", db)
        finally:
            db.close()

    def test_end_to_end_drive_test_powers_verified_measured_route_segment(self) -> None:
        # Insert 3 fresh Airtel 4G rows at the Erode start point
        ts1 = self._recent_ts(5)
        ts2 = self._recent_ts(10)
        ts3 = self._recent_ts(15)
        csv_text = (
            "operator,technology,timestamp,latitude,longitude,signal_dbm\n"
            f"Airtel,4G,{ts1},11.3410,77.7172,-88\n"
            f"Airtel,4G,{ts2},11.3414,77.7176,-90\n"
            f"Airtel,4G,{ts3},11.3418,77.7180,-92\n"
        )
        db = SessionLocal()
        try:
            res = import_drive_test_csv(csv_text, db, user_id="usr-csv-tester")
            self.assertEqual(res["importedCount"], 3)

            dt_rows = db.query(DriveTestMeasurement).filter(DriveTestMeasurement.is_demo.is_(False)).all()
            combined = [
                {
                    "operator": r.operator,
                    "technology": r.technology,
                    "quality": r.quality,
                    "signal_dbm": r.signal_dbm,
                    "approx_lat": r.lat,
                    "approx_lng": r.lng,
                    "measured_at": r.measured_at.isoformat(),
                    "source_type": "drive_test_csv",
                    "is_demo": False,
                }
                for r in dt_rows
            ]

            fake_coords = [
                [77.7172, 11.3410, 170.0],
                [77.6500, 11.2900, 210.0],
                [77.5000, 11.2000, 260.0],
                [77.3000, 11.1000, 310.0],
                [77.1000, 11.0500, 360.0],
                [76.9558, 11.0168, 411.0],
            ]
            fake_ors_feature = {
                "geometry": {"type": "LineString", "coordinates": fake_coords},
                "properties": {"summary": {"distance": 100300.0, "duration": 4680.0}},
            }

            m = NetworkCoverageModel()
            m.train()

            with (
                patch("routing.geocode_place", new=AsyncMock(side_effect=[
                    GeocodedPlace("Erode, TN", 11.3410, 77.7172),
                    GeocodedPlace("Coimbatore, TN", 11.0168, 76.9558),
                ])),
                patch("routing.fetch_ors_driving_route", new=AsyncMock(return_value=fake_ors_feature)),
            ):
                route = asyncio.run(plan_real_road_route("Erode", "Coimbatore", m, community_reports=combined))

            first_seg = route["segments"][0]
            airtel_score = first_seg["operatorScores"]["Airtel"]
            self.assertEqual(airtel_score["source"], "Verified Measured (Drive Test)")
            self.assertEqual(airtel_score["sampleCount"], 3)
            self.assertEqual(airtel_score["tech"], "4G")
            self.assertEqual(airtel_score["quality"], "high")  # -89 dBm LTE_RSRP -> 6-tier 'high' (-90..-81)

            # Other operators MUST stay Insufficient Data with AI modelEstimate hints (never converted to measured)
            for other_op in ("Jio", "Vi", "BSNL"):
                sc = first_seg["operatorScores"][other_op]
                self.assertEqual(sc["quality"], "insufficient_data")
                self.assertEqual(sc["sampleCount"], 0)
                self.assertIsNone(sc["dbm"])
                self.assertEqual(sc["confidence"], 0.0)
                self.assertIsNotNone(sc["modelEstimate"])

            # Confirm DB never received any AI estimate rows
            total_in_db = db.query(DriveTestMeasurement).count()
            self.assertEqual(total_in_db, 3)
        finally:
            db.close()

    def test_root_route_and_csv_downloads(self) -> None:
        r_root = self.client.get("/")
        self.assertEqual(r_root.status_code, 200)
        body = r_root.json()
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["health"], "/api/health")
        self.assertEqual(body["docs"], "/docs")
        self.assertFalse(body["gps_used"])
        self.assertTrue(body["gps_supported"])
        self.assertEqual(body["gps_mode"], "opt_in_browser_geolocation")
        self.assertNotIn("secret", str(body).lower())
        self.assertNotIn("password", str(body).lower())

        r_health = self.client.get("/api/health")
        self.assertEqual(r_health.status_code, 200)
        hb = r_health.json()
        self.assertFalse(hb["gps_used"])
        self.assertTrue(hb["gps_supported"])
        self.assertEqual(hb["gps_mode"], "opt_in_browser_geolocation")
        self.assertEqual(hb["gps_permission_policy"], "user_initiated_start_journey_only")

        r_tpl = self.client.get("/api/measurements/template.csv")
        self.assertEqual(r_tpl.status_code, 200)
        self.assertIn("operator,technology,timestamp,latitude,longitude,signal_dbm", r_tpl.text)

        r_syn = self.client.get("/api/measurements/sample-synthetic.csv")
        self.assertEqual(r_syn.status_code, 200)
        self.assertIn("TEST_SYNTHETIC", r_syn.text)

    def test_netmonster_semicolon_and_mcc_mnc_epoch_ms(self) -> None:
        now_ms = int((datetime.now(timezone.utc) - timedelta(minutes=8)).timestamp() * 1000)
        csv_text = (
            "mcc;mnc;rat;time;lat;lon;rsrp\n"
            f"405;869;NR_NSA;{now_ms};11.3410;77.7172;-80\n"
            f"404;45;LTE_CA;{now_ms};11.3420;77.7182;-93\n"
            f"404;43;HSPA+;{now_ms};11.3430;77.7192;-98\n"
            f"404;72;EDGE;{now_ms};11.3440;77.7202;-91\n"
            f"404;45;LTE;{now_ms};11.3450;77.7212;2147483647\n"
        )
        db = SessionLocal()
        try:
            res = import_drive_test_csv(csv_text, db, user_id="usr-csv-tester")
            self.assertEqual(res["detectedFormat"], "netmonster")
            self.assertEqual(res["detectedDelimiter"], ";")
            self.assertEqual(res["importedCount"], 4)
            self.assertEqual(res["realCount"], 4)
            self.assertEqual(res["syntheticCount"], 0)
            self.assertEqual(res["rejectedCount"], 1)
            self.assertIn("sentinel", res["rejectedRows"][0]["reason"].lower())
            self.assertEqual(res["operatorsSummary"], {"Jio": 1, "Airtel": 1, "Vi": 1, "BSNL": 1})
            self.assertEqual(res["techSummary"], {"5G": 1, "4G": 1, "3G": 1, "2G": 1, "None": 0})
        finally:
            db.close()

    def test_network_cell_info_lite_format_auto_detect(self) -> None:
        ts = self._recent_ts(12)
        csv_text = (
            "Radio,Operator,Time,Lat,Lon,Signal\n"
            f"LTE,Airtel,{ts},11.3410,77.7172,-89\n"
            f"5G NR,Jio,{ts},11.3420,77.7182,-82\n"
            f"LTE,Vi,{ts},11.3430,77.7192,n/a\n"
        )
        db = SessionLocal()
        try:
            res = import_drive_test_csv(csv_text, db, user_id="usr-csv-tester")
            self.assertEqual(res["detectedFormat"], "network_cell_info_lite")
            self.assertEqual(res["importedCount"], 2)
            self.assertEqual(res["rejectedCount"], 1)
        finally:
            db.close()

    def test_synthetic_sample_csv_strictly_isolated_from_real_measurements(self) -> None:
        headers = {"Authorization": f"Bearer {self.token}"}
        sample_csv = self.client.get("/api/measurements/sample-synthetic.csv").text
        r_imp = self.client.post("/api/measurements/import-csv", json={"csvText": sample_csv}, headers=headers)
        self.assertEqual(r_imp.status_code, 201)
        res = r_imp.json()
        self.assertEqual(res["realCount"], 0)
        self.assertGreater(res["syntheticCount"], 0)
        self.assertTrue(res["isDemo"])
        self.assertEqual(res["sourceType"], "synthetic_sample_csv")

        # Re-upload must deduplicate cleanly
        r_dup = self.client.post("/api/measurements/import-csv", json={"csvText": sample_csv}, headers=headers)
        self.assertEqual(r_dup.json()["importedCount"], 0)
        self.assertEqual(r_dup.json()["duplicateCount"], res["syntheticCount"])

        # Summary must report 0 real rows and >0 isolated synthetic rows
        summary = self.client.get("/api/measurements/summary", headers=headers).json()
        self.assertEqual(summary["totalCount"], 0)
        self.assertEqual(summary["realCount"], 0)
        self.assertEqual(summary["syntheticCount"], res["syntheticCount"])

        # Route evaluation using real-only query MUST NOT pick up synthetic rows!
        db = SessionLocal()
        try:
            real_rows = (
                db.query(DriveTestMeasurement)
                .filter(
                    DriveTestMeasurement.is_demo.is_(False),
                    DriveTestMeasurement.source_type == "drive_test_csv",
                )
                .all()
            )
            self.assertEqual(len(real_rows), 0)
        finally:
            db.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
