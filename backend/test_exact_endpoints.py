"""Unit & integration tests for Exact Start/Destination Picker (GPS-free)."""

from __future__ import annotations

import asyncio
import os
import sys
import tempfile
import unittest
from unittest.mock import AsyncMock, patch

import httpx

_TMP = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(_TMP.name, 'test_endpoints.db')}"
os.environ["JWT_SECRET"] = "test-secret-only-not-prod-0123456789abcdef"
os.environ["SEED_DEMO_DATA"] = "false"
os.environ["SUPABASE_URL"] = ""
os.environ["OPENROUTESERVICE_API_KEY"] = "test-key-never-real"

sys.path.insert(0, os.path.dirname(__file__))

import database  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402
from migrations import run_migrations  # noqa: E402
from ml.pipeline import NetworkCoverageModel  # noqa: E402
from routing import (  # noqa: E402
    GeocodedPlace,
    autocomplete_places,
    parse_lat_lng_text,
    plan_real_road_route,
    reverse_geocode_point,
)


class TestExactEndpoints(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        run_migrations()
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls) -> None:
        database.engine.dispose()
        _TMP.cleanup()

    def test_parse_lat_lng_text(self) -> None:
        self.assertEqual(parse_lat_lng_text("11.3410, 77.7172"), (11.341, 77.7172))
        self.assertEqual(parse_lat_lng_text("11.0168 76.9558"), (11.0168, 76.9558))
        self.assertIsNone(parse_lat_lng_text("95.0, 77.7"))
        self.assertIsNone(parse_lat_lng_text("Gandhipuram"))

    def test_autocomplete_returns_multiple_india_biased_suggestions(self) -> None:
        seen_params = {}

        def handler(request: httpx.Request) -> httpx.Response:
            seen_params.update(dict(request.url.params))
            return httpx.Response(
                200,
                json={
                    "features": [
                        {
                            "geometry": {"coordinates": [77.7172, 11.3410]},
                            "properties": {"name": "Erode Junction", "locality": "Erode", "region": "Tamil Nadu", "country": "India", "label": "Erode Junction, Erode, Tamil Nadu, India"},
                        },
                        {
                            "geometry": {"coordinates": [77.7280, 11.3428]},
                            "properties": {"name": "Erode Bus Stand", "locality": "Erode", "region": "Tamil Nadu", "country": "India", "label": "Erode Bus Stand, Erode, Tamil Nadu, India"},
                        },
                        {
                            "geometry": {"coordinates": [77.6900, 11.3300]},
                            "properties": {"name": "Erode Solar", "locality": "Erode", "region": "Tamil Nadu", "country": "India", "label": "Erode Solar, Erode, Tamil Nadu, India"},
                        },
                    ]
                },
            )

        async def run():
            async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
                return await autocomplete_places(c, "Erode", "test-key", size=5)

        res = asyncio.run(run())
        self.assertEqual(seen_params.get("boundary.country"), "IND")
        self.assertEqual(len(res), 3)
        self.assertEqual(res[0]["name"], "Erode Junction")
        self.assertEqual((res[0]["lat"], res[0]["lng"]), (11.341, 77.7172))

    def test_autocomplete_accepts_raw_coordinates(self) -> None:
        async def run():
            async with httpx.AsyncClient() as c:
                return await autocomplete_places(c, "11.3410, 77.7172", "test-key")

        res = asyncio.run(run())
        self.assertEqual(len(res), 1)
        self.assertEqual((res[0]["lat"], res[0]["lng"]), (11.341, 77.7172))

    def test_reverse_geocode_returns_label_and_fallback(self) -> None:
        def ok_handler(_req: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json={"features": [{"properties": {"label": "Gandhipuram, Coimbatore, TN"}}]})

        def empty_handler(_req: httpx.Request) -> httpx.Response:
            return httpx.Response(200, json={"features": []})

        async def run():
            async with httpx.AsyncClient(transport=httpx.MockTransport(ok_handler)) as c1:
                p1 = await reverse_geocode_point(c1, 11.0168, 76.9558, "test-key")
            async with httpx.AsyncClient(transport=httpx.MockTransport(empty_handler)) as c2:
                p2 = await reverse_geocode_point(c2, 11.0168, 76.9558, "test-key")
            return p1, p2

        p1, p2 = asyncio.run(run())
        self.assertEqual(p1.label, "Gandhipuram, Coimbatore, TN")
        self.assertIn("11.01680", p2.label)

    def test_plan_with_explicit_coords_bypasses_geocode_and_returns_endpoints(self) -> None:
        fake_feature = {
            "geometry": {
                "type": "LineString",
                "coordinates": [
                    [77.7172, 11.3410, 170.0],
                    [77.5000, 11.2200, 240.0],
                    [77.2000, 11.1000, 320.0],
                    [76.9558, 11.0168, 411.0],
                ],
            },
            "properties": {"summary": {"distance": 100200.0, "duration": 4600.0}},
        }
        m = NetworkCoverageModel()
        m.train()

        with (
            patch("routing.geocode_place", new=AsyncMock(side_effect=AssertionError("Should NOT call geocode_place!"))),
            patch("routing.fetch_ors_driving_route", new=AsyncMock(return_value=fake_feature)),
            patch(
                "routing.reverse_geocode_point",
                new=AsyncMock(side_effect=[
                    GeocodedPlace("Erode Junction, TN", 11.3410, 77.7172),
                    GeocodedPlace("Gandhipuram, Coimbatore, TN", 11.0168, 76.9558),
                ]),
            ),
        ):
            route = asyncio.run(
                plan_real_road_route(
                    "",
                    "",
                    m,
                    origin_coords=(11.3410, 77.7172),
                    destination_coords=(11.0168, 76.9558),
                )
            )
        self.assertEqual(route["originCoords"], [11.341, 77.7172])
        self.assertEqual(route["destinationCoords"], [11.0168, 76.9558])
        self.assertEqual(route["origin"], "Erode Junction, TN")
        self.assertEqual(route["destination"], "Gandhipuram, Coimbatore, TN")
        self.assertGreaterEqual(len(route["segments"]), 2)

    def test_new_endpoints_require_auth(self) -> None:
        self.assertEqual(self.client.get("/api/routing/autocomplete?q=Erode").status_code, 401)
        self.assertEqual(self.client.get("/api/routing/reverse?lat=11.34&lng=77.72").status_code, 401)


if __name__ == "__main__":
    unittest.main(verbosity=2)
