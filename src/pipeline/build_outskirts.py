"""Make src/data/outskirts.json: roads and lakes around the game's map, for the Live and Pulse tabs.

The game's map ends about 17 km from the centre, but BMTC buses run further, to the airport
and the towns around the city. This file continues the map to HALF_KM in each direction. The
game never reads it, so playing is not affected.

It belongs to the ``bengaluru.json`` it was built with: road ends point into that file's list
of junctions. Run it again after ``build_city.py``::

    conda activate publictransport
    python src/pipeline/build_outskirts.py

Map data © OpenStreetMap contributors, ODbL.
"""
from __future__ import annotations

import json
import math

import numpy as np
import osmnx as ox
import shapely
from scipy.spatial import cKDTree
from shapely import STRtree
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import substring

import build_city as city
from road_network import LOCAL, Edge, merge_chains

OUT = city.OUT.parent / "outskirts.json"
PATHS = city.OUT.parent / "bmtc_paths.json"
HALF_KM = 30
BUS_M = 25        # a small road is kept when a BMTC route runs this close to it
JOIN_M = 8        # a road is joined to the game's map where it passes this close to one of its junctions
MIN_LAKE = 40_000  # square metres

H = HALF_KM * 1000
OUTER = (city.LON0 - H / city.M_PER_DEG_LON, city.LAT0 - H / city.M_PER_DEG_LAT,
         city.LON0 + H / city.M_PER_DEG_LON, city.LAT0 + H / city.M_PER_DEG_LAT)
INNER = box(*city.to_metres(np.array([city.BBOX[:2]]))[0], *city.to_metres(np.array([city.BBOX[2:]]))[0])
ROADS = '["highway"~"^(' + "|".join(c + "(_link)?" for c in city.ROAD_CLASSES + ["unclassified"]) + ')$"]'


def load_roads():
    """Download the main and middle-sized roads, in tiles of up to 1,000 km² that the free servers can handle."""
    ox.settings.max_query_area_size = 1_000_000_000
    return ox.graph_from_bbox(OUTER, custom_filter=ROADS, simplify=True, retain_all=True)


def load_lakes():
    """Download the lakes, all in one request."""
    ox.settings.max_query_area_size = 10_000_000_000
    return ox.features_from_bbox(OUTER, {"natural": ["water"]})


def unpack(text: str) -> np.ndarray:
    """Read a path packed by bmtc_routes.py into (lon, lat) points."""
    values, value, shift = [], 0, 0
    for char in text:
        bits = ord(char) - 63
        value |= (bits & 31) << shift
        shift += 5
        if bits < 32:
            values.append(~(value >> 1) if value & 1 else value >> 1)
            value, shift = 0, 0
    return np.cumsum(np.array(values).reshape(-1, 2), axis=0)[:, ::-1] / 1e5


def bus_lines() -> STRtree:
    """Every BMTC route path in metres, as single straight pieces that can be searched quickly."""
    pieces = set()
    for packed in json.loads(PATHS.read_text())["paths"].values():
        xy = np.rint(city.to_metres(unpack(packed))).astype(int)
        pieces.update(zip(map(tuple, xy[:-1].tolist()), map(tuple, xy[1:].tolist())))
    return STRtree([LineString(p) for p in pieces if p[0] != p[1]])


def outside(line: LineString, nodes: np.ndarray, tree: cKDTree):
    """Yield the parts of a road beyond the game's map, as (piece, start m, end m, start joint, end joint).

    Where a part starts at the edge of the game's map, it is drawn out to the first of the game's
    junctions on that road, so the two maps meet. A joint is that junction's number, else None.
    """
    rest = line.difference(INNER)
    samples = [p.coords[0] for p in line.interpolate(np.arange(0, line.length, 10))]
    on_road = [n for near in tree.query_ball_point(samples, 12) for n in near]
    joints = sorted((line.project(Point(nodes[n])), n) for n in set(on_road) if line.distance(Point(nodes[n])) < JOIN_M)
    for part in getattr(rest, "geoms", [rest]):
        if part.is_empty or part.length < 1:
            continue
        d0, d1 = sorted((line.project(Point(part.coords[0])), line.project(Point(part.coords[-1]))))
        before = [j for j in joints if j[0] <= d0 + 1]
        after = [j for j in joints if j[0] >= d1 - 1]
        a = b = None
        if d0 > 1 and before:
            d0, a = before[-1]
        if d1 < line.length - 1 and after:
            d1, b = after[0]
        yield substring(line, d0, d1), d0, d1, a, b


def build_roads(graph) -> tuple[list, list]:
    """Roads beyond the game's map. Returns new junctions and edges; numbers below len(game nodes) are the game's."""
    flat = json.loads(city.OUT.read_text())["roads"]["nodes"]
    inner = np.array(flat).reshape(-1, 2)
    tree, buses = cKDTree(inner), bus_lines()
    nodes_gdf, edges_gdf = ox.graph_to_gdfs(ox.convert.to_undirected(graph))
    at = {osmid: tuple(p) for osmid, p in zip(nodes_gdf.index, city.to_metres(nodes_gdf[["x", "y"]].to_numpy()))}
    xy, number, edges, dropped, loose = [tuple(p) for p in inner.tolist()], {}, [], 0, 0

    def node(key, point) -> int:
        if key not in number:
            number[key] = len(xy)
            xy.append(point)
        return number[key]

    for (u, v, _), highway, geom in zip(edges_gdf.index, edges_gdf["highway"], shapely.transform(edges_gdf.geometry.to_numpy(), city.to_metres)):
        if INNER.contains(geom):
            continue
        if math.dist(geom.coords[0], at[u]) > math.dist(geom.coords[-1], at[u]):
            geom = geom.reverse()
        cls = city.road_class(highway)
        if cls == LOCAL:                         # small road: only where buses run along most of it
            spots = geom.interpolate(np.linspace(0.1, 0.9, 5), normalized=True)
            if len(set(buses.query(spots, predicate="dwithin", distance=BUS_M)[0].tolist())) < 3:
                dropped += 1
                continue
        for part, d0, d1, a, b in outside(geom, inner, tree):
            if a is None:
                a = node(u, at[u]) if d0 < 1 else node(("cut", u, v, round(d0)), part.coords[0])
                loose += d0 >= 1
            if b is None:
                b = node(v, at[v]) if d1 > geom.length - 1 else node(("cut", u, v, round(d1)), part.coords[-1])
                loose += d1 <= geom.length - 1
            edges.append(Edge(a, b, cls, part))
    edges = merge_chains(edges, set(range(len(inner))))
    used = sorted({n for e in edges for n in (e.a, e.b) if n >= len(inner)})
    renumber = {n: len(inner) + i for i, n in enumerate(used)}
    out = [[renumber.get(e.a, e.a), renumber.get(e.b, e.b), max(1, round(e.geom.length)), e.cls,
            [int(v) for v in np.rint(shapely.get_coordinates(e.geom.simplify(8))).ravel()]] for e in edges]
    joined = sum((e.a < len(inner)) + (e.b < len(inner)) for e in edges)
    print(f"outer roads: {len(used)} junctions, {len(out)} edges, {joined} joined to the game's map, {loose} not; "
          f"{dropped} small roads without buses left out")
    return [round(v) for n in used for v in xy[n]], out


def build_lakes(gdf) -> list:
    """Larger lakes whose middle lies beyond the game's map."""
    rings = []
    for geom in gdf.geometry:
        if not isinstance(geom, (Polygon, MultiPolygon)):
            continue
        geom = city.project_geom(geom)
        if geom.intersects(INNER):               # the game's map has it already
            continue
        for poly in getattr(geom, "geoms", [geom]):
            if poly.area >= MIN_LAKE:
                rings.append(city.flat_coords(LineString(poly.simplify(20).exterior.coords)))
    print(f"outer lakes: {len(rings)}")
    return rings


def main() -> None:
    """Download, cut out the game's map, and write the file the Live and Pulse tabs read."""
    nodes, edges = build_roads(city.with_retry(load_roads))
    data = {
        "attribution": "© OpenStreetMap contributors (ODbL)",
        "half": H,
        "innerNodes": len(json.loads(city.OUT.read_text())["roads"]["nodes"]) // 2,
        "nodes": nodes,
        "edges": edges,
        "water": build_lakes(city.with_retry(load_lakes)),
    }
    OUT.write_text(json.dumps(data, separators=(",", ":")))
    print(f"wrote {OUT} ({OUT.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
