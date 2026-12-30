"""Isolated automated tests for OpenRouteService routing integration.

Verifies:
- Missing API key -> 503 (never returns fake/straight-line route)
- Invalid API key -> 502
- Rate limit (429) -> 429
- Invalid / unknown location -> 404
- No drivable road route -> 404
- Timeout -> 504
- Same origin & destination -> 400
- Exact GeoJSON [lng, lat] -> Leaflet [lat, lng] coordinate conversion
- Outgoing ORS POST body uses [lng, lat] order
- Distance (km) and ETA (minutes) come strictly from ORS summary (meters/seconds)
- Coverage segments sit directly on real road polyline vertices with seamless continuity
- FastAPI /api/routing/plan enforces 401 auth and saved routes preserve geometry + legacy demo routes
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile
from pathlib import Path

import httpx

# Ensure isolated temp SQLite DB if run directly
_BACKEND_DIR = Path(__file__).resolve().parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

_TMP_DIR = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ.setdefault("DATABASE_URL", f"sqlite:///{(Path(_TMP_DIR.name) / 'test_routing.db').as_posix()}")
os.environ.setdefault("JWT_SECRET", "isolated-routing-test-secret")
os.environ.setdefault("SEED_DEMO_DATA", "true")

from fastapi import HTTPException
from fastapi.testclient import TestClient

import config
import main
import routing
from ml.pipeline import NetworkCoverageModel


def _make_mock_ors_transport(captured_requests: list[httpx.Request] | None = None) -> httpx.MockTransport:
    """Realistic curved road route (Coimbatore -> Pollachi -> Valparai style, GeoJSON [lng, lat, elev])."""
    road_coords_lng_lat_elev = [
        [76.9558, 11.0168, 411.0],
        [76.9682, 10.9540, 390.0],
        [76.9825, 10.8920, 360.0],
        [77.0011, 10.8105, 340.0],
        [77.0150, 10.7420, 315.0],
        [77.0080, 10.6580, 295.0],
        [76.9850, 10.5800, 420.0],
        [76.9650, 10.4950, 680.0],
        [76.9520, 10.4320, 990.0],
        [76.9420, 10.3710, 1180.0],
        [76.9540, 10.3270, 1060.0],
    ]

    def handler(request: httpx.Request) -> httpx.Response:
        if captured_requests is not None:
            captured_requests.append(request)

        if request.url.path == "/pelias/v1/search":
            text = (request.url.params.get("text") or "").lower()
            if "unknown" in text:
                return httpx.Response(200, json={"type": "FeatureCollection", "features": []})
            if "erode" in text:
                return httpx.Response(
                    200,
                    json={
                        "type": "FeatureCollection",
                        "features": [
                            {
                                "geometry": {"type": "Point", "coordinates": [77.7172, 11.3410]},
                                "properties": {"label": "Erode, Tamil Nadu, India"},
                            }
                        ],
                    },
                )
            if "coimbatore" in text:
                return httpx.Response(
                    200,
                    json={
                        "type": "FeatureCollection",
                        "features": [
                            {
                                "geometry": {"type": "Point", "coordinates": [76.9558, 11.0168]},
                                "properties": {"label": "Coimbatore, Tamil Nadu, India"},
                            }
                        ],
                    },
                )
            if "valparai" in text:
                return httpx.Response(
                    200,
                    json={
                        "type": "FeatureCollection",
                        "features": [
                            {
                                "geometry": {"type": "Point", "coordinates": [76.9540, 10.3270]},
                                "properties": {"label": "Valparai, Tamil Nadu, India"},
                            }
                        ],
                    },
                )
            return httpx.Response(
                200,
                json={
                    "type": "FeatureCollection",
                    "features": [
                        {
                            "geometry": {"type": "Point", "coordinates": [76.9558, 11.0168]},
                            "properties": {"label": "Coimbatore, Tamil Nadu, India"},
                        }
                    ],
                },
            )

        if request.url.path == "/openrouteservice/v2/directions/driving-car/geojson":
            return httpx.Response(
                200,
                json={
                    "type": "FeatureCollection",
                    "features": [
                        {
                            "type": "Feature",
                            "geometry": {
                                "type": "LineString",
                                "coordinates": road_coords_lng_lat_elev,
                            },
                            "properties": {
                                "summary": {
                                    "distance": 108400.0,  # 108.4 km (NOT straight-line ~76.7 km!)
                                    "duration": 10200.0,   # 170 min
                                },
                                "segments": [
                                    {
                                        "steps": [
                                            {"distance": 42000.0, "name": "Pollachi Main Road"},
                                            {"distance": 38000.0, "name": "Aliyar Ghat Road"},
                                            {"distance": 28400.0, "name": "Valparai Hairpin Road"},
                                        ]
                                    }
                                ],
                            },
                        }
                    ],
                },
            )

        return httpx.Response(404, json={"error": "Not found"})

    return httpx.MockTransport(handler)


def run_routing_tests() -> dict:
    model = NetworkCoverageModel()
    model.train()
    results: list[dict] = []

    def rec(name: str, ok: bool, detail: str = "") -> None:
        results.append({"name": name, "passed": bool(ok), "detail": detail})
        assert ok, f"FAILED: {name} — {detail}"

    def expect_http_error(name: str, coro, expected_status: int) -> None:
        try:
            asyncio.run(coro)
            rec(name, False, f"expected HTTP {expected_status}, got success")
        except HTTPException as exc:
            rec(name, exc.status_code == expected_status, f"status={exc.status_code}, detail={exc.detail}")

    # 1. Missing API key -> 503
    prev_key = routing.OPENROUTESERVICE_API_KEY
    routing.OPENROUTESERVICE_API_KEY = ""
    expect_http_error(
        "missing_api_key_returns_503",
        routing.plan_real_road_route("Coimbatore", "Valparai", model, _make_mock_ors_transport()),
        503,
    )

    # Set fake test key for mocked ORS calls
    routing.OPENROUTESERVICE_API_KEY = "test-mock-ors-key-never-real"

    # 2. Successful road-network route + HeiGIT endpoint URLs + auth header + coordinate conversion
    captured: list[httpx.Request] = []
    route = asyncio.run(
        routing.plan_real_road_route("Coimbatore", "Valparai", model, _make_mock_ors_transport(captured))
    )
    geo_reqs = [r for r in captured if r.url.path == "/pelias/v1/search"]
    dir_req = next(r for r in captured if r.url.path == "/openrouteservice/v2/directions/driving-car/geojson")
    rec(
        "uses_heigit_pelias_v1_geocode_endpoint",
        len(geo_reqs) == 2
        and all(str(r.url).startswith("https://api.heigit.org/pelias/v1/search") for r in geo_reqs)
        and all("api_key" not in r.url.params for r in geo_reqs)
        and all(r.headers.get("authorization") == "test-mock-ors-key-never-real" for r in geo_reqs),
        str([str(r.url) for r in geo_reqs]),
    )
    rec(
        "uses_heigit_directions_endpoint_and_auth",
        str(dir_req.url) == "https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson"
        and dir_req.headers.get("authorization") == "test-mock-ors-key-never-real",
        str(dir_req.url),
    )

    # 2b. Verify Erode geocoding + routing Erode -> Coimbatore
    erode_captured: list[httpx.Request] = []
    erode_route = asyncio.run(
        routing.plan_real_road_route("erode", "Coimbatore", model, _make_mock_ors_transport(erode_captured))
    )
    erode_dir = next(r for r in erode_captured if r.url.path == "/openrouteservice/v2/directions/driving-car/geojson")
    erode_body = json.loads(erode_dir.content.decode())
    rec(
        "erode_geocode_and_route",
        "Erode" in erode_route["origin"]
        and "Coimbatore" in erode_route["destination"]
        and erode_body["coordinates"] == [[77.7172, 11.341], [76.9558, 11.0168]],
        f"origin={erode_route['origin']}, coords={erode_body['coordinates']}",
    )

    sent_body = json.loads(dir_req.content.decode())
    rec(
        "outgoing_ors_uses_lng_lat_order",
        sent_body["coordinates"] == [[76.9558, 11.0168], [76.9540, 10.3270]],
        str(sent_body["coordinates"]),
    )
    rec(
        "route_uses_ors_distance_and_duration",
        route["distanceKm"] == 108.4 and route["etaMinutes"] == 170,
        f"distanceKm={route['distanceKm']}, etaMinutes={route['etaMinutes']}",
    )
    rec(
        "geometry_converted_to_leaflet_lat_lng",
        route["geometry"][0] == [11.0168, 76.9558] and route["geometry"][-1] == [10.327, 76.954],
        f"first={route['geometry'][0]}, last={route['geometry'][-1]}",
    )

    # Confirm coverage anchors sit directly on real road polyline vertices and slices connect seamlessly
    geom_set = {(round(p[0], 6), round(p[1], 6)) for p in route["geometry"]}
    all_on_road = all((round(s["lat"], 6), round(s["lng"], 6)) in geom_set for s in route["segments"])
    rec("coverage_anchors_sit_on_real_road_polyline", all_on_road, f"segments={len(route['segments'])}")

    contiguous = all(
        route["segments"][i]["geometry"][-1] == route["segments"][i + 1]["geometry"][0]
        for i in range(len(route["segments"]) - 1)
    )
    rec("segment_polylines_are_contiguous", contiguous)
    rec(
        "no_real_data_honestly_insufficient_data",
        all(s["source"] == "Insufficient Data" and s["quality"] == "insufficient_data" and s["signalDbm"] is None and s["confidence"] == 0.0 for s in route["segments"])
        and route["hasInsufficientData"] is True
        and route["recommendedOperator"] == "Insufficient Data",
        str(route["segments"][0]["source"]),
    )

    # 2c. Verify real non-demo community field measurements stay isolated per operator & per tech
    from datetime import datetime, timezone
    fresh_iso = datetime.now(timezone.utc).isoformat()
    comm_sample = [
        {
            "operator": "Airtel",
            "technology": "4G",
            "quality": "no_signal",
            "signal_dbm": -118,
            "approx_lat": route["segments"][2]["lat"],
            "approx_lng": route["segments"][2]["lng"],
            "created_at": fresh_iso,
            "is_demo": False,
        }
    ]
    route_blended = asyncio.run(
        routing.plan_real_road_route(
            "Coimbatore",
            "Valparai",
            model,
            _make_mock_ors_transport(),
            community_reports=comm_sample,
        )
    )
    blended_seg = route_blended["segments"][2]
    rec(
        "community_measurement_per_operator_honest",
        blended_seg["source"] == "Sparse Measured (Community)"
        and blended_seg["operatorScores"]["Airtel"]["dbm"] == -118
        and blended_seg["operatorScores"]["Airtel"]["quality"] == "very_weak"  # -118 dBm LTE_RSRP -> 6-tier 'very_weak' (-120..-111)
        and blended_seg["operatorScores"]["Jio"]["quality"] == "insufficient_data"
        and blended_seg["operatorScores"]["Vi"]["quality"] == "insufficient_data"
        and blended_seg["operatorScores"]["BSNL"]["quality"] == "insufficient_data",
        f"source={blended_seg['source']}, airtel={blended_seg['operatorScores']['Airtel']['quality']}, jio={blended_seg['operatorScores']['Jio']['quality']}",
    )

    # 3. Error cases (never return fabricated routes!)
    expect_http_error(
        "unknown_location_returns_404",
        routing.plan_real_road_route("UnknownPlaceXYZ", "Valparai", model, _make_mock_ors_transport()),
        404,
    )
    expect_http_error(
        "same_origin_destination_returns_400",
        routing.plan_real_road_route("Coimbatore", "SamePlace", model, _make_mock_ors_transport()),
        400,
    )
    expect_http_error(
        "ors_401_key_rejected_returns_502",
        routing.plan_real_road_route(
            "Coimbatore",
            "Valparai",
            model,
            httpx.MockTransport(lambda _r: httpx.Response(401, json={"error": "Unauthorized"})),
        ),
        502,
    )
    expect_http_error(
        "ors_429_rate_limit_returns_429",
        routing.plan_real_road_route(
            "Coimbatore",
            "Valparai",
            model,
            httpx.MockTransport(lambda _r: httpx.Response(429, json={"error": "Rate limit exceeded"})),
        ),
        429,
    )
    def timeout_handler(_r: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("timeout")

    expect_http_error(
        "ors_timeout_returns_504",
        routing.plan_real_road_route("Coimbatore", "Valparai", model, httpx.MockTransport(timeout_handler)),
        504,
    )
    def no_route_handler(r: httpx.Request) -> httpx.Response:
        if r.url.path == "/pelias/v1/search":
            return _make_mock_ors_transport().handle_request(r)
        return httpx.Response(404, json={"error": {"message": "Could not find routable point"}})

    expect_http_error(
        "no_drivable_route_returns_404",
        routing.plan_real_road_route("Coimbatore", "Valparai", model, httpx.MockTransport(no_route_handler)),
        404,
    )

    # 4. Invalid out-of-range coordinates rejected
    try:
        routing.ors_coords_to_latlng_elev([[200.0, 95.0]])
        rec("invalid_coords_rejected_502", False, "expected 502")
    except HTTPException as exc:
        rec("invalid_coords_rejected_502", exc.status_code == 502, f"status={exc.status_code}")

    # 5. FastAPI endpoint auth + save/reload geometry persistence + legacy routes intact
    with TestClient(main.app) as client:
        r_unauth = client.post("/api/routing/plan", json={"origin": "Coimbatore", "destination": "Valparai"})
        rec("routing_plan_requires_auth_401", r_unauth.status_code == 401, f"status={r_unauth.status_code}")

        reg = client.post(
            "/api/auth/register",
            json={"display_name": "Route Tester", "email": "rt.tester@example.com", "password": "SafePassword@2026"},
        )
        hdr = {"Authorization": f"Bearer {reg.json()['access_token']}"}
        r_save = client.post("/api/routes", json=route, headers=hdr)
        rec("save_ors_route_with_geometry", r_save.status_code == 201, f"status={r_save.status_code}")
        saved = r_save.json()
        rec(
            "reload_preserves_geometry_and_provider",
            saved.get("routingProvider") == "OpenRouteService"
            and saved.get("geometry") == route["geometry"]
            and len(saved["segments"][0].get("geometry", [])) >= 2,
        )
        # Verify POST /api/community/reports rejects invalid dBm and never fabricates throughput/latency
        r_bad_dbm = client.post(
            "/api/community/reports",
            json={
                "operator": "Airtel",
                "technology": "4G",
                "signal_dbm": -10,
                "quality": "excellent",
                "area_label": "Bad Test",
                "approx_lat": 11.34,
                "approx_lng": 77.72,
                "user_consented": True,
            },
            headers=hdr,
        )
        rec("community_rejects_out_of_range_dbm_400", r_bad_dbm.status_code == 400, f"status={r_bad_dbm.status_code}")

        r_real_rep = client.post(
            "/api/community/reports",
            json={
                "operator": "Jio",
                "technology": "5G",
                "signal_dbm": -88,
                "quality": "excellent",  # backend must re-classify -88 dBm 5G NR_SSRSRP as 'high' (-90..-81)
                "area_label": "Erode Junction",
                "approx_lat": 11.34,
                "approx_lng": 77.72,
                "user_consented": True,
            },
            headers=hdr,
        )
        rep_json = r_real_rep.json()
        rec(
            "community_no_fabricated_metrics_and_unified_class",
            r_real_rep.status_code == 201
            and rep_json["quality"] == "high"
            and rep_json["throughputMbps"] is None
            and rep_json["latencyMs"] is None
            and rep_json["packetLossPct"] is None,
            str(rep_json),
        )

        # Verify legacy seeded demo routes still serialize cleanly
        import database
        db = database.SessionLocal()
        legacy = db.query(database.SavedRoute).filter(database.SavedRoute.user_id == "usr-demo-kaviya").all()
        legacy_ok = len(legacy) == 3 and all(len(main._serialize_route(lr)["segments"]) > 0 for lr in legacy)
        db.close()
        rec("legacy_demo_routes_intact", legacy_ok, f"count={len(legacy)}")

    routing.OPENROUTESERVICE_API_KEY = prev_key
    database.engine.dispose()
    return {"all_passed": all(r["passed"] for r in results), "count": len(results), "tests": results}


if __name__ == "__main__":
    print(json.dumps(run_routing_tests(), indent=2))
