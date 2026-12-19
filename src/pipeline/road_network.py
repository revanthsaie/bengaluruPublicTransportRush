"""Shrink a full city street network to the part a bus game needs.

Bengaluru has ~230k residential street segments, far too many to ship to a
browser. Main roads alone force long detours. So we keep every main road, plus
only the small streets that lie on a best route between two nearby places.

Steps (see ``build_game_network``):
    1. attach each place to the nearest point on a road, splitting that road
    2. find best routes between all pairs of nearby places on the full network
    3. keep main roads + the small streets those routes use
    4. merge chains of segments that no longer meet a junction
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import shapely
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point
from shapely.ops import substring
from shapely.strtree import STRtree

# Class index for residential / living / unclassified streets (0-4 = motorway..tertiary).
LOCAL = 5
# A metre of small street "costs" this much more than a metre of main road,
# so buses prefer main roads unless the shortcut is worthwhile.
LOCAL_COST = 1.4
# Places up to this far apart (metres, straight line) get a best route preserved.
PAIR_RADIUS = 3000


@dataclass
class Edge:
    """One undirected road segment; ``geom`` runs from node ``a`` to node ``b``."""

    a: int
    b: int
    cls: int
    geom: LineString

    @property
    def cost(self) -> float:
        """Length in metres, weighted so small streets are less attractive."""
        return max(self.geom.length, 0.1) * (LOCAL_COST if self.cls == LOCAL else 1.0)


def attach_places(xy: list, edges: list[Edge], places_xy: np.ndarray) -> list[int]:
    """Give every place its own node on the nearest road, splitting roads in place.

    Motorways are skipped: you can't put a bus stop on an expressway.
    Appends to ``xy`` and ``edges``; returns one node index per place.
    """
    usable = [i for i, e in enumerate(edges) if e.cls != 0]
    tree = STRtree([edges[i].geom for i in usable])
    nearest = tree.nearest([Point(p) for p in places_xy])

    by_edge: dict[int, list[tuple[float, int]]] = {}
    for place, k in enumerate(nearest):
        i = usable[int(k)]
        by_edge.setdefault(i, []).append((edges[i].geom.project(Point(places_xy[place])), place))

    place_node = [-1] * len(places_xy)
    for i, cuts in by_edge.items():
        e, start, last = edges[i], 0.0, edges[i].a
        pieces = []
        for d, place in sorted(cuts):
            if d - start < 2:                       # at (or on top of) the previous node
                place_node[place] = last
                continue
            if e.geom.length - d < 2:               # at the far end
                place_node[place] = e.b
                continue
            pt = e.geom.interpolate(d)
            xy.append((pt.x, pt.y))
            node = len(xy) - 1
            pieces.append(Edge(last, node, e.cls, substring(e.geom, start, d)))
            place_node[place], start, last = node, d, node
        if pieces:
            pieces.append(Edge(last, e.b, e.cls, substring(e.geom, start, e.geom.length)))
            edges[i] = pieces[0]
            edges += pieces[1:]
    return place_node


def routes_between_places(n_nodes: int, edges: list[Edge], place_node: list[int], places_xy: np.ndarray) -> set[int]:
    """Indices of every edge on a best route between two places within PAIR_RADIUS."""
    cheapest: dict[tuple[int, int], int] = {}
    for i, e in enumerate(edges):
        if e.a == e.b:
            continue
        key = (min(e.a, e.b), max(e.a, e.b))
        if key not in cheapest or e.cost < edges[cheapest[key]].cost:
            cheapest[key] = i
    keys = np.array(list(cheapest))
    cost = np.array([edges[i].cost for i in cheapest.values()])
    graph = csr_matrix((cost, (keys[:, 0], keys[:, 1])), shape=(n_nodes, n_nodes))

    neighbours = cKDTree(places_xy).query_ball_point(places_xy, PAIR_RADIUS)
    used: set[int] = set()
    batch = 40                                       # each source returns a dense row per node
    for s0 in range(0, len(place_node), batch):
        rows = range(s0, min(s0 + batch, len(place_node)))
        _, prev = dijkstra(graph, directed=False, indices=[place_node[p] for p in rows],
                           limit=PAIR_RADIUS * 6, return_predecessors=True)
        for r, p in enumerate(rows):
            walked = set()
            for q in neighbours[p]:
                v = place_node[q]
                while prev[r, v] >= 0 and v not in walked:
                    walked.add(v)
                    u = int(prev[r, v])
                    used.add(cheapest[(min(u, v), max(u, v))])
                    v = u
    return used


def merge_chains(edges: list[Edge], keep_nodes: set[int]) -> list[Edge]:
    """Join segments through nodes where exactly two same-class segments meet."""
    alive: dict[int, Edge] = dict(enumerate(edges))
    at: dict[int, set[int]] = {}
    for i, e in alive.items():
        at.setdefault(e.a, set()).add(i)
        at.setdefault(e.b, set()).add(i)
    for node in list(at):
        if node in keep_nodes or len(at[node]) != 2:
            continue
        i, j = at[node]
        e, f = alive[i], alive[j]
        if e.cls != f.cls or e.a == e.b or f.a == f.b:
            continue
        head = list(e.geom.coords) if e.b == node else list(e.geom.coords)[::-1]
        tail = list(f.geom.coords) if f.a == node else list(f.geom.coords)[::-1]
        a, b = (e.a if e.b == node else e.b), (f.b if f.a == node else f.a)
        if a == b:
            continue                                 # would become a loop
        alive[i] = Edge(a, b, e.cls, LineString(head + tail[1:]))
        del alive[j]
        at[b].discard(j)
        at[b].add(i)
        del at[node]
    return list(alive.values())


def build_game_network(xy: list, edges: list[Edge], places_xy: np.ndarray) -> tuple[dict, list[int]]:
    """Run all steps. Returns (JSON-ready roads dict, node index per place)."""
    place_node = attach_places(xy, edges, places_xy)
    used = routes_between_places(len(xy), edges, place_node, places_xy)
    kept = [e for i, e in enumerate(edges) if e.cls != LOCAL or i in used]
    kept = merge_chains(kept, set(place_node))

    ids = sorted({n for e in kept for n in (e.a, e.b)} | set(place_node))
    new_id = {n: k for k, n in enumerate(ids)}
    out, n_local = [], 0
    for e in kept:
        n_local += e.cls == LOCAL
        coords = shapely.get_coordinates(e.geom.simplify(6))
        out.append([new_id[e.a], new_id[e.b], max(1, round(e.geom.length)), e.cls,
                    [int(v) for v in np.rint(coords).ravel()]])
    nodes = [int(round(v)) for n in ids for v in xy[n]]

    # Every place must be able to reach every other place, or buses would cut across country.
    pairs = np.array([[e[0], e[1]] for e in out])
    _, label = connected_components(
        csr_matrix((np.ones(len(pairs)), (pairs[:, 0], pairs[:, 1])), shape=(len(ids), len(ids))), directed=False)
    groups = {int(label[new_id[n]]) for n in place_node}
    if len(groups) != 1:
        raise ValueError(f"places fall in {len(groups)} disconnected road networks")

    print(f"roads: {len(ids)} nodes, {len(out)} edges ({n_local} small streets kept)")
    return {"nodes": nodes, "edges": out, "localCost": LOCAL_COST}, [new_id[n] for n in place_node]
