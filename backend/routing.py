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

TIMEOUT_SECONDS = 20.0
MAX_POLYLINE_POINTS_TOTAL = 1800
COMMUNITY_MATCH_RADIUS_KM = 6.0


@dataclass
class GeocodedPlace:
    label: str
    lat: float
    lng: float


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


async def geocode_place(client: httpx.AsyncClient, query: str, api_key: str) -> GeocodedPlace:
    """Resolve a free-text place name to verified `[lat, lng]` coordinates via HeiGIT Pelias v1 geocoding."""
    url = f"{OPENROUTESERVICE_GEOCODE_BASE_URL}/search"
    try:
        resp = await client.get(
            url,
            params={"text": query.strip(), "size": 3},
            headers={
                "Authorization": api_key,
                "Accept": "application/json",
            },
        )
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

    data = resp.json()
    features = data.get("features") or []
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
    tower_dist_est = round(max(0.8, min(18.0, 1.4 + 4.2 * norm_elev + 2.8 * norm_slope + 1.8 * norm_curve)), 2)
    return (avg_elev, slope_pct, curvature_deg_per_km, forest_est, obstruction_est if obstruction_est >= 0 else tower_dist_est)


def _quality_from_dbm(dbm: int) -> str:
    if dbm <= -114:
        return "no_signal"
    if dbm <= -100:
        return "weak"
    if dbm <= -86:
        return "moderate"
    return "excellent"


def _tech_from_dbm(op: str, dbm: int) -> str:
    if dbm <= -114:
        return "None"
    if dbm <= -104:
        return "2G" if op == "BSNL" else "3G"
    if dbm <= -88:
        return "4G"
    return "4G" if op == "BSNL" else "5G"


def _blend_community_reports(
    anchor_lat: float,
    anchor_lng: float,
    op_scores: Dict[str, Dict[str, Any]],
    community_reports: Optional[List[Dict[str, Any]]],
) -> Tuple[int, Optional[str]]:
    """Blend nearby real non-demo community field measurements via inverse-distance weighting."""
    if not community_reports:
        return (0, None)
    matched_by_op: Dict[str, List[Tuple[float, int]]] = {}
    total_matches = 0
    for rep in community_reports:
        if rep.get("is_demo"):
            continue
        rlat = rep.get("approx_lat")
        rlng = rep.get("approx_lng")
        rdbm = rep.get("signal_dbm")
        rop = rep.get("operator")
        if rlat is None or rlng is None or rdbm is None or rop not in op_scores:
            continue
        d_km = _step_distance_km((anchor_lat, anchor_lng, None), (float(rlat), float(rlng), None))
        if d_km <= COMMUNITY_MATCH_RADIUS_KM:
            matched_by_op.setdefault(str(rop), []).append((d_km, int(rdbm)))
            total_matches += 1
    if total_matches == 0:
        return (0, None)
    for op, hits in matched_by_op.items():
        w_sum = 0.0
        val_sum = 0.0
        for d_km, dbm in hits:
            w = 1.0 / max(0.25, d_km)
            w_sum += w
            val_sum += w * dbm
        avg_dbm = int(round(val_sum / w_sum))
        op_scores[op] = {
            "quality": _quality_from_dbm(avg_dbm),
            "dbm": avg_dbm,
            "tech": _tech_from_dbm(op, avg_dbm),
        }
    return (total_matches, f"Measured (Community, n={total_matches})")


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
    quality_rank = {"no_signal": 0, "weak": 1, "moderate": 2, "excellent": 3}
    dead_zone_count = 0
    risk_acc = 0.0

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

        op_scores: Dict[str, Dict[str, Any]] = {}
        op_preds: Dict[str, Any] = {}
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
            op_preds[op] = pred
            op_scores[op] = {
                "quality": pred.predicted_quality,
                "dbm": pred.predicted_signal_dbm,
                "tech": pred.predicted_tech,
            }

        # Blend real non-demo community field measurements within 6 km if available
        comm_hits, comm_source = _blend_community_reports(
            anchor_pt[0], anchor_pt[1], op_scores, community_reports
        )

        best_op = "Airtel"
        best_rank = -1
        best_dbm = -130
        best_pred = None
        for op in OPERATORS:
            sc = op_scores[op]
            rank = quality_rank.get(sc["quality"], 0)
            op_totals[op] += rank
            if rank > best_rank or (rank == best_rank and sc["dbm"] > best_dbm):
                best_rank = rank
                best_dbm = sc["dbm"]
                best_op = op
                best_pred = op_preds[op]

        assert best_pred is not None
        eff_quality = op_scores[best_op]["quality"]
        eff_tech = op_scores[best_op]["tech"]
        eff_dbm = op_scores[best_op]["dbm"]
        if eff_quality == "no_signal":
            dead_zone_count += 1
        risk_acc += best_pred.dead_zone_probability * 100.0
        seg_source = comm_source if comm_source else "Predicted (Terrain + AI Demo Model)"

        built_segments.append(
            {
                "id": f"{rid}-s{i + 1}",
                "name": seg_label,
                "startKm": start_km,
                "endKm": end_km,
                "quality": eff_quality,
                "tech": eff_tech,
                "signalDbm": eff_dbm,
                "confidence": round(min(0.96, float(best_pred.confidence_score) + (0.12 if comm_hits > 0 else 0.0)), 2),
                "source": seg_source,
                "lat": anchor_pt[0],
                "lng": anchor_pt[1],
                "elevationM": elev_m,
                "operatorScores": op_scores,
                "geometry": slice_latlng,
                "note": (
                    f"Exact HeiGIT road segment ({start_km}–{end_km} km · slope {slope_pct:.1f}% · "
                    f"curvature {curve_deg_km:.0f}°/km"
                    + (f" · {comm_hits} community field sample(s))." if comm_hits > 0 else "). ")
                    + (
                        "Blended with nearby community field measurements."
                        if comm_hits > 0
                        else "Estimated from real elevation/slope/curvature via AI Demo Model — not live carrier telemetry."
                    )
                ),
            }
        )

    full_polyline = _downsample_slice([[p[0], p[1]] for p in pts], MAX_POLYLINE_POINTS_TOTAL)
    avg_risk = int(round(max(5, min(95, risk_acc / max(1, len(built_segments))))))
    safety_score = int(round(max(10, min(98, 100 - avg_risk * 0.65))))
    recommended_op = max(OPERATORS, key=lambda op: op_totals[op])

    origin_short = origin.label.split(",")[0].strip()
    dest_short = destination.label.split(",")[0].strip()

    return {
        "id": rid,
        "name": f"{origin_short} → {dest_short}",
        "origin": origin.label,
        "destination": destination.label,
        "distanceKm": distance_km,
        "etaMinutes": eta_minutes,
        "riskScore": avg_risk,
        "safetyScore": safety_score,
        "deadZoneCount": dead_zone_count,
        "recommendedOperator": recommended_op,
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
) -> Dict[str, Any]:
    """End-to-end geocoding + road-network route planning + exact-coordinate coverage segmentation."""
    api_key = _require_api_key()
    o_clean = origin_text.strip()
    d_clean = destination_text.strip()
    if len(o_clean) < 2 or len(d_clean) < 2:
        raise HTTPException(
            status_code=400,
            detail="Please enter both a valid Start Location and Destination.",
        )

    async with httpx.AsyncClient(timeout=TIMEOUT_SECONDS, transport=transport) as client:
        origin = await geocode_place(client, o_clean, api_key)
        destination = await geocode_place(client, d_clean, api_key)
        if abs(origin.lat - destination.lat) < 1e-5 and abs(origin.lng - destination.lng) < 1e-5:
            raise HTTPException(
                status_code=400,
                detail="Start Location and Destination resolved to the exact same point. Please enter two distinct locations.",
            )
        feature = await fetch_ors_driving_route(client, origin, destination, api_key)

    return build_route_from_ors_feature(
        feature,
        origin,
        destination,
        model,
        community_reports=community_reports,
    )
