"""OpenRouteService (ORS) geocoding and road-network routing client for NetBridge AI.

IMPORTANT SAFETY & HONESTY RULES:
- API key is read exclusively from environment variables (never hardcoded or exposed to frontend).
- Converts ORS/GeoJSON `[lng, lat]` (or `[lng, lat, elevation]`) coordinates cleanly to Leaflet `[lat, lng]`.
- Uses real road-network geometry, distance (meters -> km), and duration (seconds -> minutes) from ORS.
- NEVER falls back to straight-line routes, cloned demo coordinates, or fabricated distance/ETA values.
- Clearly labels coverage predictions along the returned road polyline as `Predicted (AI Demo Model)`.
"""

from __future__ import annotations

import math
import re
import uuid
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

import httpx
from fastapi import HTTPException

from config import (
    OPENROUTESERVICE_API_KEY,
    OPENROUTESERVICE_BASE_URL,
    OPENROUTESERVICE_GEOCODE_BASE_URL,
)
from ml.pipeline import OPERATORS, NetworkCoverageModel, SegmentFeatures
from signal_policy import (
    MATCH_RADIUS_KM,
    MAX_MEASUREMENT_AGE_DAYS,
    POLICY_VERSION,
    QUALITY_RANK,
    evaluate_segment_operators,
)

TIMEOUT_SECONDS = 20.0
MAX_POLYLINE_POINTS_TOTAL = 1800


@dataclass
class GeocodedPlace:
    label: str
    lat: float
    lng: float
    country: str = ""
    country_code: str = ""


def _require_api_key() -> str:
    key = OPENROUTESERVICE_API_KEY
    if not key:
        raise HTTPException(
            status_code=503,
            detail=(
                "Live road routing is not configured yet: OPENROUTESERVICE_API_KEY is missing on the backend. "
                "Add a free API key from https://account.heigit.org to your backend environment."
            ),
        )
    return key


def _validate_lat_lng(lat: float, lng: float) -> Tuple[float, float]:
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        raise HTTPException(
            status_code=502,
            detail=f"Routing provider returned invalid coordinates (lat={lat}, lng={lng}).",
        )
    return (round(float(lat), 6), round(float(lng), 6))


def ors_coords_to_latlng_elev(coords: List[List[float]]) -> List[Tuple[float, float, Optional[float]]]:
    """Convert ORS GeoJSON `[lng, lat]` or `[lng, lat, elev]` array into `(lat, lng, elev)`."""
    converted: List[Tuple[float, float, Optional[float]]] = []
    for item in coords:
        if not isinstance(item, (list, tuple)) or len(item) < 2:
            continue
        lng = float(item[0])
        lat = float(item[1])
        elev = float(item[2]) if len(item) >= 3 and item[2] is not None else None
        lat, lng = _validate_lat_lng(lat, lng)
        converted.append((lat, lng, elev))
    return converted


def _step_distance_km(a: Tuple[float, float, Optional[float]], b: Tuple[float, float, Optional[float]]) -> float:
    """Internal helper to distribute segment checkpoints along actual consecutive road vertices."""
    r = 6371.0
    lat1, lon1 = math.radians(a[0]), math.radians(a[1])
    lat2, lon2 = math.radians(b[0]), math.radians(b[1])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2.0 * r * math.asin(min(1.0, math.sqrt(h)))


def _downsample_slice(pts: List[List[float]], max_points: int) -> List[List[float]]:
    """Keep exact endpoints while capping point count for crisp rendering and compact storage."""
    if len(pts) <= max_points or max_points < 2:
        return pts
    step = (len(pts) - 1) / (max_points - 1)
    idxs = [round(i * step) for i in range(max_points - 1)] + [len(pts) - 1]
    seen: set[int] = set()
    out: List[List[float]] = []
    for idx in idxs:
        if idx not in seen:
            seen.add(idx)
            out.append(pts[idx])
    return out


def _map_ors_error(resp: httpx.Response, context: str) -> HTTPException:
    code = resp.status_code
    msg = ""
    try:
        data = resp.json()
        err = data.get("error")
        if isinstance(err, dict):
            msg = str(err.get("message") or "")
        elif isinstance(err, str):
            msg = err
        elif data.get("message"):
            msg = str(data["message"])
    except Exception:
        msg = ""

    if code in (401, 403):
        return HTTPException(
            status_code=502,
            detail="OpenRouteService rejected the API key. Check OPENROUTESERVICE_API_KEY configuration.",
        )
    if code == 429:
        return HTTPException(
            status_code=429,
            detail="OpenRouteService rate limit reached. Please wait a moment and try again.",
        )
    if code == 404 or "could not find routable point" in msg.lower() or "route could not be found" in msg.lower():
        return HTTPException(
            status_code=404,
            detail=f"No drivable road route found ({context}). {msg}".strip(),
        )
    if code == 400:
        return HTTPException(
            status_code=400,
            detail=f"Invalid routing request ({context}). {msg}".strip(),
        )
    return HTTPException(
        status_code=502,
        detail=f"OpenRouteService failed during {context} (HTTP {code}). {msg}".strip(),
    )


_COORD_TEXT_RE = re.compile(r"^\s*([+-]?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*([+-]?\d{1,3}(?:\.\d+)?)\s*$")


def parse_lat_lng_text(raw: Optional[str]) -> Optional[Tuple[float, float]]:
    """Parse exact 'lat, lng' or 'lat lng' coordinate text into validated (lat, lng)."""
    if not raw:
        return None
    m = _COORD_TEXT_RE.match(str(raw))
    if not m:
        return None
    lat = float(m.group(1))
    lng = float(m.group(2))
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        return None
    return (round(lat, 6), round(lng, 6))


def _looks_like_sri_lanka(lat: float, lng: float) -> bool:
    return 5.8 <= lat <= 9.9 and 79.5 <= lng <= 82.0


def _looks_like_india(lat: float, lng: float) -> bool:
    return 8.0 <= lat <= 37.5 and 68.0 <= lng <= 97.5 and not _looks_like_sri_lanka(lat, lng)


def _place_region_hint(place: GeocodedPlace) -> str:
    if place.country:
        return place.country
    if _looks_like_sri_lanka(place.lat, place.lng):
        return "Sri Lanka"
    if _looks_like_india(place.lat, place.lng):
        return "India"
    return "another region"


def _build_no_route_detail(origin: GeocodedPlace, destination: GeocodedPlace, raw_msg: str) -> str:
    o_region = _place_region_hint(origin)
    d_region = _place_region_hint(destination)
    o_coord = f"{origin.lat:.5f}, {origin.lng:.5f}"
    d_coord = f"{destination.lat:.5f}, {destination.lng:.5f}"
    cross_sea = (
        (o_region.lower() == "india" and d_region.lower() == "sri lanka")
        or (o_region.lower() == "sri lanka" and d_region.lower() == "india")
        or (
            origin.country_code
            and destination.country_code
            and origin.country_code != destination.country_code
        )
    )
    if cross_sea:
        return (
            f"No drivable road exists between '{origin.label}' ({o_coord}, {o_region}) and "
            f"'{destination.label}' ({d_coord}, {d_region}) — these points are separated by sea "
            "or a disconnected road network. Please choose a Destination (B) connected by road."
        )
    if "could not find routable point" in raw_msg.lower():
        return (
            f"One of the selected points is too far from any drivable road (Start A: '{origin.label}' "
            f"[{o_coord}], Dest B: '{destination.label}' [{d_coord}]). Move the pin onto a nearby road and try again."
        )
    return (
        f"No drivable road route found between '{origin.label}' ({o_coord}) and "
        f"'{destination.label}' ({d_coord}). One point may be across water or outside the supported road network."
    )


def _feature_to_suggestion(feat: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    geom = feat.get("geometry") or {}
    coords = geom.get("coordinates") or []
    if len(coords) < 2:
        return None
    lat, lng = _validate_lat_lng(float(coords[1]), float(coords[0]))
    props = feat.get("properties") or {}
    label = str(props.get("label") or props.get("name") or f"{lat:.5f}, {lng:.5f}")
    country = str(props.get("country") or "")
    country_code = str(props.get("country_a") or props.get("country_code") or "").upper()
    in_india = (
        country_code in ("IND", "IN")
        or country.strip().lower() == "india"
        or (not country and _looks_like_india(lat, lng))
    )
    return {
        "label": label,
        "name": str(props.get("name") or label.split(",")[0].strip()),
        "locality": str(props.get("locality") or props.get("county") or ""),
        "region": str(props.get("region") or ""),
        "country": country,
        "countryCode": country_code,
        "inIndia": in_india,
        "lat": lat,
        "lng": lng,
    }


async def autocomplete_places(
    client: httpx.AsyncClient,
    query: str,
    api_key: str,
    size: int = 6,
) -> List[Dict[str, Any]]:
    """Return multiple India-biased place suggestions from HeiGIT Pelias v1 autocomplete/search."""
    q = query.strip()
    if len(q) < 2:
        return []
    limit = max(1, min(10, int(size)))

    # If user typed raw coordinates, return them immediately as an exact option
    parsed = parse_lat_lng_text(q)
    if parsed is not None:
        plat, plng = parsed
        return [
            {
                "label": f"Exact Coordinates ({plat:.5f}, {plng:.5f})",
                "name": f"{plat:.5f}, {plng:.5f}",
                "locality": "Manual coordinate entry",
                "region": "",
                "country": "India" if _looks_like_india(plat, plng) else ("Sri Lanka" if _looks_like_sri_lanka(plat, plng) else ""),
                "countryCode": "IND" if _looks_like_india(plat, plng) else ("LKA" if _looks_like_sri_lanka(plat, plng) else ""),
                "inIndia": _looks_like_india(plat, plng),
                "lat": plat,
                "lng": plng,
            }
        ]

    headers = {"Authorization": api_key, "Accept": "application/json"}
    results: List[Dict[str, Any]] = []

    async def _query_pelias(endpoint: str, with_india_boundary: bool) -> List[Dict[str, Any]]:
        params: Dict[str, Any] = {
            "text": q,
            "size": limit,
            "focus.point.lat": 11.0168,
            "focus.point.lon": 76.9558,
        }
        if with_india_boundary:
            params["boundary.country"] = "IND"
        try:
            resp = await client.get(f"{OPENROUTESERVICE_GEOCODE_BASE_URL}/{endpoint}", params=params, headers=headers)
        except httpx.TimeoutException:
            raise HTTPException(status_code=504, detail=f"Location search timed out for '{q}'.")
        except httpx.RequestError as exc:
            raise HTTPException(status_code=502, detail=f"Could not reach geocoding API: {type(exc).__name__}.")
        if resp.status_code != 200:
            raise _map_ors_error(resp, f"searching '{q}'")
        feats = (resp.json().get("features") or []) if resp.content else []
        out: List[Dict[str, Any]] = []
        seen: set[Tuple[float, float]] = set()
        for feat in feats:
            sug = _feature_to_suggestion(feat)
            if not sug:
                continue
            key = (round(sug["lat"], 4), round(sug["lng"], 4))
            if key not in seen:
                seen.add(key)
                out.append(sug)
        return out

    # Always prioritize India results first; never mix Sri Lanka silently ahead of Indian towns
    results = await _query_pelias("autocomplete", with_india_boundary=True)
    if not results:
        results = await _query_pelias("search", with_india_boundary=True)
    if not results:
        global_results = await _query_pelias("search", with_india_boundary=False)
        results = sorted(global_results, key=lambda item: (0 if item.get("inIndia") else 1))
    return results[:limit]


async def reverse_geocode_point(
    client: httpx.AsyncClient,
    lat: float,
    lng: float,
    api_key: str,
) -> GeocodedPlace:
    """Resolve exact [lat, lng] to a readable label via HeiGIT Pelias v1 reverse geocoding."""
    vlat, vlng = _validate_lat_lng(lat, lng)
    fallback_label = f"{vlat:.5f}, {vlng:.5f}"
    try:
        resp = await client.get(
            f"{OPENROUTESERVICE_GEOCODE_BASE_URL}/reverse",
            params={"point.lat": vlat, "point.lon": vlng, "size": 1},
            headers={"Authorization": api_key, "Accept": "application/json"},
        )
    except (httpx.TimeoutException, httpx.RequestError):
        return GeocodedPlace(label=fallback_label, lat=vlat, lng=vlng)

    if resp.status_code != 200:
        return GeocodedPlace(label=fallback_label, lat=vlat, lng=vlng)
    feats = resp.json().get("features") or []
    if not feats:
        return GeocodedPlace(label=fallback_label, lat=vlat, lng=vlng)
    props = feats[0].get("properties") or {}
    label = str(props.get("label") or props.get("name") or fallback_label)
    country = str(props.get("country") or "")
    country_code = str(props.get("country_a") or props.get("country_code") or "").upper()
    return GeocodedPlace(label=label, lat=vlat, lng=vlng, country=country, country_code=country_code)


async def geocode_place(client: httpx.AsyncClient, query: str, api_key: str) -> GeocodedPlace:
    """Resolve a free-text place name to verified `[lat, lng]` coordinates via HeiGIT Pelias v1 geocoding."""
    parsed = parse_lat_lng_text(query)
    if parsed is not None:
        return await reverse_geocode_point(client, parsed[0], parsed[1], api_key)

    url = f"{OPENROUTESERVICE_GEOCODE_BASE_URL}/search"
    headers = {"Authorization": api_key, "Accept": "application/json"}

    async def _search(with_india_boundary: bool) -> List[Dict[str, Any]]:
        params: Dict[str, Any] = {
            "text": query.strip(),
            "size": 3,
            "focus.point.lat": 11.0168,
            "focus.point.lon": 76.9558,
        }
        if with_india_boundary:
            params["boundary.country"] = "IND"
        try:
            resp = await client.get(url, params=params, headers=headers)
        except httpx.TimeoutException:
            raise HTTPException(
                status_code=504,
                detail=f"Geocoding timed out while searching for '{query}'. Please try again.",
            )
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Could not reach OpenRouteService geocoding API: {type(exc).__name__}.",
            )
        if resp.status_code != 200:
            raise _map_ors_error(resp, f"geocoding '{query}'")
        return (resp.json().get("features") or []) if resp.content else []

    features = await _search(with_india_boundary=True)
    if not features:
        features = await _search(with_india_boundary=False)
    if not features:
        raise HTTPException(
            status_code=404,
            detail=f"Could not find location '{query}'. Please enter a more specific city, town, or address.",
        )

    top = features[0]
    geom = top.get("geometry") or {}
    coords = geom.get("coordinates") or []
    if len(coords) < 2:
        raise HTTPException(
            status_code=502,
            detail=f"Geocoding response for '{query}' did not include valid coordinates.",
        )
    # GeoJSON order is [lng, lat] -> convert to [lat, lng]
    lat, lng = _validate_lat_lng(float(coords[1]), float(coords[0]))
    props = top.get("properties") or {}
    label = str(props.get("label") or props.get("name") or query.strip())
    return GeocodedPlace(label=label, lat=lat, lng=lng)


async def fetch_ors_driving_route(
    client: httpx.AsyncClient,
    origin: GeocodedPlace,
    destination: GeocodedPlace,
    api_key: str,
) -> Dict[str, Any]:
    """Request actual road-network driving directions as GeoJSON from OpenRouteService v2."""
    url = f"{OPENROUTESERVICE_BASE_URL}/v2/directions/driving-car/geojson"
    payload = {
        # ORS expects [lng, lat] order!
        "coordinates": [
            [origin.lng, origin.lat],
            [destination.lng, destination.lat],
        ],
        "elevation": True,
        "instructions": True,
        "preference": "recommended",
    }
    try:
        resp = await client.post(
            url,
            json=payload,
            headers={
                "Authorization": api_key,
                "Content-Type": "application/json",
                "Accept": "application/geo+json, application/json",
            },
        )
    except httpx.TimeoutException:
        raise HTTPException(
            status_code=504,
            detail="Road route calculation timed out. Please try again.",
        )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Could not reach OpenRouteService directions API: {type(exc).__name__}.",
        )

    if resp.status_code != 200:
        err_msg = ""
        try:
            err = resp.json().get("error")
            err_msg = str(err.get("message") or "") if isinstance(err, dict) else str(err or "")
        except Exception:
            err_msg = ""
        if (
            resp.status_code == 404
            or "unable to find a route" in err_msg.lower()
            or "could not find routable point" in err_msg.lower()
            or "route could not be found" in err_msg.lower()
        ):
            raise HTTPException(
                status_code=404,
                detail=_build_no_route_detail(origin, destination, err_msg),
            )
        raise _map_ors_error(resp, "road route calculation")

    data = resp.json()
    features = data.get("features") or []
    if not features:
        raise HTTPException(
            status_code=404,
            detail="No drivable road route found between the specified locations.",
        )
    return features[0]


def _bearing_deg(a: Tuple[float, float, Optional[float]], b: Tuple[float, float, Optional[float]]) -> float:
    lat1, lon1 = math.radians(a[0]), math.radians(a[1])
    lat2, lon2 = math.radians(b[0]), math.radians(b[1])
    dlon = lon2 - lon1
    y = math.sin(dlon) * math.cos(lat2)
    x = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(dlon)
    return (math.degrees(math.atan2(y, x)) + 360.0) % 360.0


def _segment_terrain_features(
    slice_pts: List[Tuple[float, float, Optional[float]]],
    seg_distance_km: float,
) -> Tuple[float, float, float, float, float]:
    """Derive slope (%), road curvature/hairpin intensity (deg/km), forest proxy, obstruction, tower dist."""
    elevs = [p[2] for p in slice_pts if p[2] is not None]
    avg_elev = sum(elevs) / len(elevs) if elevs else 260.0
    elev_gain = (max(elevs) - min(elevs)) if len(elevs) >= 2 else 0.0
    slope_pct = (elev_gain / max(0.3, seg_distance_km * 1000.0)) * 100.0 if elevs else 0.0

    # Cumulative turn angle along consecutive road vertices (flat highway ≈ low; ghat hairpins ≈ high)
    total_turn_deg = 0.0
    for i in range(1, len(slice_pts) - 1):
        b1 = _bearing_deg(slice_pts[i - 1], slice_pts[i])
        b2 = _bearing_deg(slice_pts[i], slice_pts[i + 1])
        diff = abs(b2 - b1)
        if diff > 180.0:
            diff = 360.0 - diff
        total_turn_deg += diff
    curvature_deg_per_km = total_turn_deg / max(0.5, seg_distance_km)

    norm_elev = max(0.0, min(1.0, (avg_elev - 120.0) / 1800.0))
    norm_slope = max(0.0, min(1.0, slope_pct / 8.5))
    norm_curve = max(0.0, min(1.0, curvature_deg_per_km / 180.0))

    forest_est = round(max(0.05, min(0.95, 0.08 + 0.34 * norm_elev + 0.28 * norm_slope + 0.22 * norm_curve)), 2)
    obstruction_est = round(max(0.05, min(0.95, 0.08 + 0.28 * norm_elev + 0.34 * norm_slope + 0.26 * norm_curve)), 2)
    return (avg_elev, slope_pct, curvature_deg_per_km, forest_est, obstruction_est)


def build_route_from_ors_feature(
    feature: Dict[str, Any],
    origin: GeocodedPlace,
    destination: GeocodedPlace,
    model: NetworkCoverageModel,
    route_id: Optional[str] = None,
    community_reports: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Build a NetBridge AI PlannedRoute aligned 100% to the returned ORS road geometry."""
    geom = feature.get("geometry") or {}
    raw_coords = geom.get("coordinates") or []
    if geom.get("type") != "LineString" or len(raw_coords) < 2:
        raise HTTPException(
            status_code=502,
            detail="Routing provider returned incomplete road geometry.",
        )

    pts = ors_coords_to_latlng_elev(raw_coords)
    if len(pts) < 2:
        raise HTTPException(
            status_code=502,
            detail="Routing provider returned invalid road geometry coordinates.",
        )

    props = feature.get("properties") or {}
    summary = props.get("summary") or {}
    # ORS GeoJSON default units: distance in meters, duration in seconds
    distance_m = summary.get("distance")
    duration_s = summary.get("duration")
    if distance_m is None or duration_s is None or float(distance_m) <= 0:
        raise HTTPException(
            status_code=502,
            detail="Routing provider response is missing valid distance or duration.",
        )

    distance_km = round(float(distance_m) / 1000.0, 1)
    eta_minutes = max(1, round(float(duration_s) / 60.0))

    # Cumulative arc lengths along the ACTUAL road vertices for proportional slicing
    cum_km: List[float] = [0.0]
    for i in range(1, len(pts)):
        cum_km.append(cum_km[-1] + _step_distance_km(pts[i - 1], pts[i]))
    total_arc = cum_km[-1] if cum_km[-1] > 0 else 1.0

    # Finer road segmentation (~5-10 km target, 6-18 segments for longer corridors) so dead zones aren't smoothed away
    if distance_km >= 10:
        num_segments = min(18, max(6, round(distance_km / 10.0)))
    else:
        num_segments = max(2, min(5, len(pts) - 1))
    seg_bounds_idx: List[int] = [0]
    for s in range(1, num_segments):
        target_arc = (s / num_segments) * total_arc
        idx = seg_bounds_idx[-1] + 1
        while idx < len(pts) - 1 and cum_km[idx] < target_arc:
            idx += 1
        idx = min(idx, len(pts) - 1)
        if idx > seg_bounds_idx[-1]:
            seg_bounds_idx.append(idx)
    if seg_bounds_idx[-1] != len(pts) - 1:
        seg_bounds_idx.append(len(pts) - 1)

    max_per_seg = max(12, MAX_POLYLINE_POINTS_TOTAL // max(1, len(seg_bounds_idx) - 1))

    # Extract road step names (optional helpful checkpoint labels along the actual road)
    ors_segments = props.get("segments") or []
    step_names: List[Tuple[float, str]] = []
    running_m = 0.0
    for oseg in ors_segments:
        for st in oseg.get("steps") or []:
            nm = str(st.get("name") or "").strip()
            if nm and nm != "-":
                step_names.append((running_m / 1000.0, nm))
            running_m += float(st.get("distance") or 0.0)

    rid = route_id or f"rt-{uuid.uuid4().hex[:10]}"
    built_segments: List[Dict[str, Any]] = []
    op_totals: Dict[str, int] = {op: 0 for op in OPERATORS}
    op_measured_counts: Dict[str, int] = {op: 0 for op in OPERATORS}
    dead_zone_count = 0
    measured_segment_count = 0
    insufficient_segment_count = 0
    outdated_segment_count = 0
    risk_acc = 0.0
    risk_samples = 0

    for i in range(len(seg_bounds_idx) - 1):
        i_start = seg_bounds_idx[i]
        i_end = seg_bounds_idx[i + 1]
        slice_pts = pts[i_start : i_end + 1]
        slice_latlng = _downsample_slice([[p[0], p[1]] for p in slice_pts], max_per_seg)

        mid_idx = i_start + (i_end - i_start) // 2
        anchor_pt = pts[mid_idx] if i > 0 and i < len(seg_bounds_idx) - 2 else (pts[0] if i == 0 else pts[-1])
        elev_vals = [p[2] for p in slice_pts if p[2] is not None]
        elev_m = round(sum(elev_vals) / len(elev_vals)) if elev_vals else 0

        start_km = round((cum_km[i_start] / total_arc) * distance_km, 1)
        end_km = distance_km if i == len(seg_bounds_idx) - 2 else round((cum_km[i_end] / total_arc) * distance_km, 1)

        # Pick nearest real road name from ORS step list if available
        seg_label = ""
        if i == 0:
            seg_label = origin.label.split(",")[0].strip()
        elif i == len(seg_bounds_idx) - 2:
            seg_label = destination.label.split(",")[0].strip()
        elif step_names:
            mid_km = (start_km + end_km) / 2.0
            nearest = min(step_names, key=lambda x: abs(x[0] - mid_km))
            if abs(nearest[0] - mid_km) <= max(10.0, distance_km * 0.2):
                seg_label = nearest[1]
        if not seg_label:
            seg_label = f"Road Section {i + 1}"

        # Compute real geometric terrain/slope/curvature features from the ORS road polyline + elevation
        seg_dist_km = max(0.3, end_km - start_km)
        avg_elev_f, slope_pct, curve_deg_km, forest_est, obstruction_est = _segment_terrain_features(
            slice_pts, seg_dist_km
        )
        norm_elev = max(0.0, min(1.0, (avg_elev_f - 120.0) / 1800.0))
        norm_slope = max(0.0, min(1.0, slope_pct / 8.5))
        norm_curve = max(0.0, min(1.0, curve_deg_km / 180.0))
        tower_dist_est = round(max(0.8, min(18.0, 1.4 + 4.2 * norm_elev + 2.8 * norm_slope + 1.8 * norm_curve)), 2)

        # Optional demo model hint (kept strictly SEPARATE from real measured evidence!)
        model_hints: Dict[str, Dict[str, Any]] = {}
        for op in OPERATORS:
            pred = model.predict(
                SegmentFeatures(
                    operator=op,
                    elevation_m=float(elev_m or 250),
                    forest_density=forest_est,
                    tower_distance_km=tower_dist_est,
                    terrain_obstruction=obstruction_est,
                    weather_attenuation=0.12,
                    hour_of_day=12,
                )
            )
            model_hints[op] = {
                "quality": pred.predicted_quality,
                "dbm": pred.predicted_signal_dbm,
                "tech": pred.predicted_tech,
                "deadZoneProbability": round(float(pred.dead_zone_probability), 3),
                "source": "Predicted (Terrain + AI Demo Model)",
                "isDemoModel": True,
            }

        # Strict per-operator & per-tech evaluation of real non-demo measurements (radius + recency validated)
        evaluated = evaluate_segment_operators(
            anchor_pt[0],
            anchor_pt[1],
            community_reports,
            model_hints=model_hints,
        )
        op_scores = evaluated["operatorScores"]
        eff_quality = evaluated["segmentQuality"]
        eff_tech = evaluated["segmentTech"]
        eff_dbm = evaluated["segmentDbm"]
        eff_metric_type = evaluated.get("segmentMetricType", "UNKNOWN")
        eff_m_qual = evaluated.get("segmentMeasurementQuality", "invalid")
        eff_age_label = evaluated.get("segmentAgeLabel", "none")
        eff_outdated = bool(evaluated.get("isOutdated", False))
        seg_source = evaluated["segmentSource"]
        seg_conf = evaluated["segmentConfidence"]
        seg_sample_count = evaluated["segmentSampleCount"]
        measured_ops = evaluated["measuredOperators"]

        for op in measured_ops:
            op_measured_counts[op] += op_scores[op]["sampleCount"]
            op_totals[op] += max(0, QUALITY_RANK.get(op_scores[op]["quality"], 0))

        if eff_quality == "insufficient_data":
            insufficient_segment_count += 1
        else:
            measured_segment_count += 1
            if eff_outdated:
                outdated_segment_count += 1
            if eff_quality == "no_signal":
                dead_zone_count += 1
                risk_acc += 95.0
            elif eff_quality in ("very_weak", "weak"):
                risk_acc += 72.0
            elif eff_quality == "low":
                risk_acc += 55.0
            elif eff_quality in ("medium", "moderate"):
                risk_acc += 30.0
            elif eff_quality == "high":
                risk_acc += 16.0
            else:
                risk_acc += 8.0
            risk_samples += 1

        if measured_ops:
            note_text = (
                f"HeiGIT road segment ({start_km}–{end_km} km · slope {slope_pct:.1f}% · "
                f"curvature {curve_deg_km:.0f}°/km). Measured operators: {', '.join(measured_ops)} "
                f"({seg_sample_count} fresh sample(s) within {MATCH_RADIUS_KM} km & {int(MAX_MEASUREMENT_AGE_DAYS)} days). "
                "Unmeasured operators remain labelled Insufficient Data."
            )
        else:
            note_text = (
                f"HeiGIT road segment ({start_km}–{end_km} km · slope {slope_pct:.1f}% · "
                f"curvature {curve_deg_km:.0f}°/km). No verified real measurements within {MATCH_RADIUS_KM} km "
                f"and {int(MAX_MEASUREMENT_AGE_DAYS)} days — labelled Insufficient Data (not a fake prediction)."
            )

        built_segments.append(
            {
                "id": f"{rid}-s{i + 1}",
                "name": seg_label,
                "startKm": start_km,
                "endKm": end_km,
                "quality": eff_quality,
                "tech": eff_tech,
                "metricType": eff_metric_type,
                "measurementQuality": eff_m_qual,
                "measurementAgeLabel": eff_age_label,
                "isOutdated": eff_outdated,
                "signalDbm": eff_dbm,
                "confidence": seg_conf,
                "sampleCount": seg_sample_count,
                "measuredOperators": measured_ops,
                "source": seg_source,
                "lat": anchor_pt[0],
                "lng": anchor_pt[1],
                "elevationM": elev_m,
                "operatorScores": op_scores,
                "geometry": slice_latlng,
                "note": note_text,
            }
        )

    full_polyline = _downsample_slice([[p[0], p[1]] for p in pts], MAX_POLYLINE_POINTS_TOTAL)
    if risk_samples > 0:
        avg_risk = int(round(max(5, min(95, risk_acc / risk_samples))))
        safety_score = int(round(max(10, min(98, 100 - avg_risk * 0.65))))
    else:
        avg_risk = 0
        safety_score = 0

    any_measured = any(cnt > 0 for cnt in op_measured_counts.values())
    recommended_op = (
        max(OPERATORS, key=lambda op: (op_totals[op], op_measured_counts[op]))
        if any_measured
        else "Insufficient Data"
    )

    origin_short = origin.label.split(",")[0].strip()
    dest_short = destination.label.split(",")[0].strip()

    return {
        "id": rid,
        "name": f"{origin_short} → {dest_short}",
        "origin": origin.label,
        "destination": destination.label,
        "originCoords": [origin.lat, origin.lng],
        "destinationCoords": [destination.lat, destination.lng],
        "distanceKm": distance_km,
        "etaMinutes": eta_minutes,
        "riskScore": avg_risk,
        "safetyScore": safety_score,
        "deadZoneCount": dead_zone_count,
        "recommendedOperator": recommended_op,
        "measuredSegmentCount": measured_segment_count,
        "insufficientSegmentCount": insufficient_segment_count,
        "outdatedSegmentCount": outdated_segment_count,
        "hasInsufficientData": insufficient_segment_count > 0,
        "hasOutdatedData": outdated_segment_count > 0,
        "thresholdPolicy": POLICY_VERSION,
        "terrain": f"OpenRouteService Road Route · {len(built_segments)} segments",
        "saved": True,
        "lastTravelled": "Planned just now",
        "routingProvider": "OpenRouteService",
        "isDemo": False,
        "geometry": full_polyline,
        "segments": built_segments,
    }


async def plan_real_road_route(
    origin_text: str,
    destination_text: str,
    model: NetworkCoverageModel,
    transport: Optional[httpx.AsyncBaseTransport] = None,
    community_reports: Optional[List[Dict[str, Any]]] = None,
    origin_coords: Optional[Tuple[float, float]] = None,
    destination_coords: Optional[Tuple[float, float]] = None,
    origin_label: Optional[str] = None,
    destination_label: Optional[str] = None,
) -> Dict[str, Any]:
    """End-to-end exact-coordinate or geocoded road-network route planning + aligned coverage segmentation."""
    api_key = _require_api_key()
    o_clean = (origin_text or "").strip()
    d_clean = (destination_text or "").strip()
    if origin_coords is None and len(o_clean) < 2:
        raise HTTPException(status_code=400, detail="Please enter or select a valid Start Location.")
    if destination_coords is None and len(d_clean) < 2:
        raise HTTPException(status_code=400, detail="Please enter or select a valid Destination.")

    async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS, transport=transport) as client:
        if origin_coords is not None:
            olat, olng = _validate_lat_lng(origin_coords[0], origin_coords[1])
            if origin_label and origin_label.strip():
                origin = GeocodedPlace(
                    label=origin_label.strip(),
                    lat=olat,
                    lng=olng,
                    country="India" if _looks_like_india(olat, olng) else ("Sri Lanka" if _looks_like_sri_lanka(olat, olng) else ""),
                    country_code="IND" if _looks_like_india(olat, olng) else ("LKA" if _looks_like_sri_lanka(olat, olng) else ""),
                )
            else:
                origin = await reverse_geocode_point(client, olat, olng, api_key)
        else:
            origin = await geocode_place(client, o_clean, api_key)

        if destination_coords is not None:
            dlat, dlng = _validate_lat_lng(destination_coords[0], destination_coords[1])
            if destination_label and destination_label.strip():
                destination = GeocodedPlace(
                    label=destination_label.strip(),
                    lat=dlat,
                    lng=dlng,
                    country="India" if _looks_like_india(dlat, dlng) else ("Sri Lanka" if _looks_like_sri_lanka(dlat, dlng) else ""),
                    country_code="IND" if _looks_like_india(dlat, dlng) else ("LKA" if _looks_like_sri_lanka(dlat, dlng) else ""),
                )
            else:
                destination = await reverse_geocode_point(client, dlat, dlng, api_key)
        else:
            destination = await geocode_place(client, d_clean, api_key)

        if abs(origin.lat - destination.lat) < 1e-5 and abs(origin.lng - destination.lng) < 1e-5:
            raise HTTPException(
                status_code=400,
                detail="Start Location and Destination resolved to the exact same point. Please enter two distinct locations.",
            )
        # Fail cleanly with a clear cross-sea message instead of wasting a failing ORS request
        o_reg = _place_region_hint(origin).lower()
        d_reg = _place_region_hint(destination).lower()
        if (o_reg == "india" and d_reg == "sri lanka") or (o_reg == "sri lanka" and d_reg == "india"):
            raise HTTPException(
                status_code=404,
                detail=_build_no_route_detail(origin, destination, "separated by sea"),
            )
        feature = await fetch_ors_driving_route(client, origin, destination, api_key)

    return build_route_from_ors_feature(
        feature,
        origin,
        destination,
        model,
        community_reports=community_reports,
    )
