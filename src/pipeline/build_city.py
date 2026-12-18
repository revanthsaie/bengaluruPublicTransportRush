"""Build the game's city file from OpenStreetMap.

Pulls Bengaluru's major roads, named places (offices, hospitals, malls,
schools, colleges, neighbourhoods), lakes and parks with osmnx, projects
everything to local metres, simplifies it, and writes one compact JSON
file the browser game loads: ``src/data/bengaluru.json``.

Run from the project root with the project env active::

    conda activate publictransport
    python src/pipeline/build_city.py

Data © OpenStreetMap contributors, ODbL.
"""
from __future__ import annotations

import json
import math
import re
from pathlib import Path

import geopandas as gpd
import numpy as np
import osmnx as ox
from shapely.geometry import LineString, MultiPolygon, Polygon
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src" / "data" / "bengaluru.json"

# west, south, east, north: roughly the old BBMP area.
BBOX = (77.46, 12.83, 77.78, 13.14)
LON0 = (BBOX[0] + BBOX[2]) / 2
LAT0 = (BBOX[1] + BBOX[3]) / 2
M_PER_DEG_LAT = 110_574.0
M_PER_DEG_LON = 111_320.0 * math.cos(math.radians(LAT0))

ROAD_CLASSES = ["motorway", "trunk", "primary", "secondary", "tertiary"]
ROAD_FILTER = '["highway"~"^(' + "|".join(c + "(_link)?" for c in ROAD_CLASSES) + ')$"]'

# Game place types; order matches the game's TYPES array.
TYPES = ["home", "office", "shop", "school", "college", "hospital"]
# Minimum spacing (metres) between two kept places of the same type.
SPACING = {"home": 700, "office": 600, "shop": 900, "school": 600, "college": 700, "hospital": 700}

TECH_PARK = re.compile(r"tech ?park|it ?park|technology park|sez|software|business park|tech ?village|infotech", re.I)

ox.settings.cache_folder = str(ROOT / ".osm_cache")
ox.settings.use_cache = True
ox.settings.log_console = True
ox.settings.requests_timeout = 300


def project(lon: float, lat: float) -> tuple[int, int]:
    """Project lon/lat to integer metres, origin at the bbox centre, y pointing south."""
    return round((lon - LON0) * M_PER_DEG_LON), round((LAT0 - lat) * M_PER_DEG_LAT)


def project_geom(geom):
    """Project a shapely geometry to the game's metre grid (float, for simplify/area)."""
    from shapely.ops import transform

    return transform(lambda x, y, z=None: ((np.asarray(x) - LON0) * M_PER_DEG_LON,
                                           (LAT0 - np.asarray(y)) * M_PER_DEG_LAT), geom)


def flat_coords(line: LineString) -> list[int]:
    """[x0, y0, x1, y1, ...] rounded to metres."""
    out: list[int] = []
    for x, y in line.coords:
        out += [round(x), round(y)]
    return out


def build_roads() -> dict:
    """Major-road graph: nodes as metre coordinates, edges with simplified geometry."""
    graph = ox.graph_from_bbox(BBOX, custom_filter=ROAD_FILTER, simplify=True, retain_all=False)
    graph = ox.convert.to_undirected(graph)
    nodes_gdf, edges_gdf = ox.graph_to_gdfs(graph)

    node_index: dict[int, int] = {}
    nodes: list[int] = []
    for osmid, row in nodes_gdf.iterrows():
        node_index[osmid] = len(node_index)
        nodes += list(project(row["x"], row["y"]))

    names: list[str] = []
    name_index: dict[str, int] = {}
    edges = []
    seen = set()
    for (u, v, _k), row in edges_gdf.iterrows():
        a, b = node_index[u], node_index[v]
        key = (min(a, b), max(a, b), round(row["length"]))
        if key in seen:
            continue
        seen.add(key)
        hw = row["highway"][0] if isinstance(row["highway"], list) else row["highway"]
        cls = next((i for i, c in enumerate(ROAD_CLASSES) if hw.startswith(c)), len(ROAD_CLASSES) - 1)
        geom = project_geom(row["geometry"]).simplify(8)
        coords = flat_coords(geom)
        # make the polyline start at node a
        if (coords[0], coords[1]) != (nodes[2 * a], nodes[2 * a + 1]):
            pts = list(zip(coords[0::2], coords[1::2]))[::-1]
            coords = [c for p in pts for c in p]
        name = row.get("name")
        if isinstance(name, list):
            name = name[0]
        n = -1
        if isinstance(name, str) and cls <= 3:
            n = name_index.setdefault(name, len(names))
            if n == len(names):
                names.append(name)
        edges.append([a, b, round(row["length"]), cls, n, coords])
    print(f"roads: {len(node_index)} nodes, {len(edges)} edges")
    return {"nodes": nodes, "edges": edges, "names": names}


def classify(row) -> str | None:
    """Map one OSM feature to a game place type, or None to drop it."""
    amenity, shop, office, place, landuse = (row.get(k) for k in ("amenity", "shop", "office", "place", "landuse"))
    name = row.get("name")
    if amenity == "hospital":
        return "hospital"
    if amenity in ("college", "university"):
        return "college"
    if amenity == "school":
        return "school"
    if shop == "mall":
        return "shop"
    if place in ("suburb", "neighbourhood", "quarter"):
        return "home"
    if isinstance(office, str) and office in ("company", "it", "yes", "corporate", "government"):
        return "office"
    if landuse == "commercial" and isinstance(name, str) and TECH_PARK.search(name):
        return "office"
    return None


def build_places() -> tuple[list, list]:
    """Named places, thinned so the map isn't cluttered, plus a home weight per neighbourhood."""
    tags = {
        "amenity": ["hospital", "school", "college", "university"],
        "shop": ["mall"],
        "office": ["company", "it", "yes", "corporate", "government"],
        "place": ["suburb", "neighbourhood", "quarter"],
        "landuse": ["commercial", "residential"],
    }
    gdf = ox.features_from_bbox(BBOX, tags)
    gdf = gdf[gdf.geometry.notna()].copy()
    gdf["geom_m"] = gdf.geometry.apply(project_geom)

    residential = [g for g, lu in zip(gdf["geom_m"], gdf.get("landuse")) if lu == "residential"
                   and isinstance(g, (Polygon, MultiPolygon))]
    res_tree = STRtree(residential)

    candidates = []
    for _, row in gdf.iterrows():
        name = row.get("name")
        if not isinstance(name, str) or len(name) < 3:
            continue
        kind = classify(row)
        if kind is None:
            continue
        g = row["geom_m"]
        pt = g.representative_point() if not g.is_empty else None
        if pt is None:
            continue
        size = g.area if isinstance(g, (Polygon, MultiPolygon)) else 0.0
        weight = 1.0
        if kind == "home":
            buf = pt.buffer(900)
            idx = res_tree.query(buf)
            weight = 0.2 + sum(residential[i].intersection(buf).area for i in idx) / 1e6
        candidates.append({"name": name.strip(), "kind": kind, "x": pt.x, "y": pt.y, "size": size, "w": weight})

    # Keep the biggest/most important first, then thin by spacing per type and dedupe names.
    candidates.sort(key=lambda c: (c["kind"] != "office" or not TECH_PARK.search(c["name"]), -c["size"], -c["w"]))
    kept: list[dict] = []
    grid: dict[tuple, list] = {}
    names_seen = set()
    for c in candidates:
        key_name = (c["kind"], c["name"].lower())
        if key_name in names_seen:
            continue
        sp = SPACING[c["kind"]]
        cell = (c["kind"], int(c["x"] // sp), int(c["y"] // sp))
        near = [grid.get((c["kind"], cell[1] + dx, cell[2] + dy), []) for dx in (-1, 0, 1) for dy in (-1, 0, 1)]
        if any(math.hypot(o["x"] - c["x"], o["y"] - c["y"]) < sp for lst in near for o in lst):
            continue
        grid.setdefault(cell, []).append(c)
        names_seen.add(key_name)
        kept.append(c)

    places = [[c["name"], TYPES.index(c["kind"]), round(c["x"]), round(c["y"]), round(c["w"], 2)] for c in kept]
    counts = {t: sum(1 for p in places if p[1] == i) for i, t in enumerate(TYPES)}
    print(f"places: {len(places)} {counts}")
    return places, kept


def build_hubs(kept: list[dict]) -> list:
    """Neighbourhoods with enough of every place type nearby to start a game in."""
    hubs = []
    for h in (c for c in kept if c["kind"] == "home"):
        near = [c for c in kept if math.hypot(c["x"] - h["x"], c["y"] - h["y"]) < 2800]
        n = {t: sum(1 for c in near if c["kind"] == t) for t in TYPES}
        if n["home"] >= 3 and n["office"] >= 2 and n["school"] >= 2 and n["hospital"] >= 1 and n["shop"] + n["college"] >= 1:
            hubs.append([h["name"], round(h["x"]), round(h["y"]), sum(n.values())])
    hubs.sort(key=lambda h: -h[3])
    print(f"hubs: {len(hubs)} e.g. {[h[0] for h in hubs[:8]]}")
    return hubs


def build_areas() -> dict:
    """Lakes and parks as simplified polygons, for decoration."""
    gdf = ox.features_from_bbox(BBOX, {"natural": ["water"], "leisure": ["park"]})
    water, parks = [], []
    for _, row in gdf.iterrows():
        g = row.geometry
        if not isinstance(g, (Polygon, MultiPolygon)):
            continue
        g = project_geom(g)
        if g.area < 15_000:
            continue
        for poly in (g.geoms if isinstance(g, MultiPolygon) else [g]):
            ring = flat_coords(LineString(poly.simplify(12).exterior.coords))
            (water if row.get("natural") == "water" else parks).append(ring)
    print(f"areas: {len(water)} water, {len(parks)} parks")
    return {"water": water, "parks": parks}


OVERPASS_MIRRORS = [
    "https://overpass-api.de/api",
    "https://overpass.kumi.systems/api",
    "https://overpass.private.coffee/api",
]


def with_retry(step, *args):
    """Run one download step, backing off and rotating Overpass mirrors when busy."""
    import time

    wait = 20
    for attempt in range(9):
        ox.settings.overpass_url = OVERPASS_MIRRORS[attempt % len(OVERPASS_MIRRORS)]
        try:
            return step(*args)
        except Exception as exc:  # noqa: BLE001 - network errors come in many types
            print(f"{step.__name__} via {ox.settings.overpass_url} failed: {str(exc)[:120]}; retry in {wait}s")
            time.sleep(wait)
            wait = min(wait * 2, 160)
    raise RuntimeError(f"{step.__name__}: all Overpass retries failed")


def main() -> None:
    """Pull everything and write the JSON the game reads."""
    roads = with_retry(build_roads)
    places, kept = with_retry(build_places)
    hubs = build_hubs(kept)
    areas = with_retry(build_areas)
    data = {
        "city": "Bengaluru",
        "attribution": "© OpenStreetMap contributors (ODbL)",
        "origin": [LON0, LAT0],
        "types": TYPES,
        "roads": roads,
        "places": places,
        "hubs": hubs,
        "areas": areas,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))
    print(f"wrote {OUT} ({OUT.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
