"""Make the Live tab's route files: numbers (bmtc_routes.json) and paths (bmtc_paths.json).

The live feed names each bus's route with an id such as "BMTC:78a8efcbaaa1". This
script looks up the route number and its two ends, so the tab can show "104". It
also saves the path of every route and direction, so the tab can highlight it. The
first part of a live trip id ("xYET4ybS:J5LCrER7") leads to the bus's path. Extra trips
that are not in the timetable have no such id; for those the file lists each route's
usual path per direction.

Source: the BMTC GTFS feed packaged by reclaim.city from Vonter/bmtc-gtfs (ODbL).
The zip is ~60 MB but only routes.txt, trips.txt and shapes.txt are needed, so it reads
just those parts over HTTP (~22 MB). Run it again when many live buses show no route number or path:

    python src/pipeline/bmtc_routes.py
"""
import csv
import io
import json
import math
import urllib.request
import zipfile
from collections import Counter, defaultdict
from itertools import groupby
from pathlib import Path

from shapely import LineString

# reclaim.city asks for bulk downloads to come from GitHub, not from its own small server
URL = "https://raw.githubusercontent.com/reclaimchennai/India_GTFS/main/karnataka/bengaluru/bus.zip"
DATA = Path(__file__).resolve().parents[1] / "data"
SOURCE = "BMTC; Vonter/bmtc-gtfs via reclaim.city, ODbL"
DETAIL_M = 8  # a path may be off by this many metres after leaving out points that hardly matter
HEADERS = {"User-Agent": "hobby-bus-map/1.0 (noncommercial)"}


class RemoteFile(io.RawIOBase):
    """A read-only file over HTTP that downloads only the bytes asked for."""

    def __init__(self, url: str):
        self.url, self.pos, self.downloaded = url, 0, 0
        head = urllib.request.Request(url, method="HEAD", headers=HEADERS)
        with urllib.request.urlopen(head, timeout=30) as reply:
            self.size = int(reply.headers["Content-Length"])

    def readable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return True

    def tell(self) -> int:
        return self.pos

    def seek(self, offset: int, whence: int = 0) -> int:
        self.pos = offset + {0: 0, 1: self.pos, 2: self.size}[whence]
        return self.pos

    def readinto(self, buffer) -> int:
        count = min(len(buffer), self.size - self.pos)
        if count <= 0:
            return 0
        span = {"Range": f"bytes={self.pos}-{self.pos + count - 1}"}
        with urllib.request.urlopen(urllib.request.Request(self.url, headers=HEADERS | span), timeout=30) as reply:
            if reply.status != 206:
                raise RuntimeError("The server no longer allows partial downloads")
            data = reply.read()
        buffer[: len(data)] = data
        self.pos += len(data)
        self.downloaded += len(data)
        return len(data)


def pack(points: list[tuple[int, int]]) -> str:
    """Write (lat, lon) points in 1/100,000 degrees as a short text (Google's encoded polyline format)."""
    out, last = [], (0, 0)
    for point in points:
        for now, before in zip(point, last):
            step = now - before
            step = ~(step << 1) if step < 0 else step << 1
            while step >= 0x20:
                out.append(chr((0x20 | (step & 0x1F)) + 63))
                step >>= 5
            out.append(chr(step + 63))
        last = point
    return "".join(out)


def slim(points: list[tuple[float, float]]) -> list[tuple[int, int]]:
    """Leave out the points of a (lat, lon) path that move it less than DETAIL_M metres."""
    m_lat, m_lon = 110_574, 111_320 * math.cos(math.radians(points[0][0]))
    line = LineString([(lon * m_lon, lat * m_lat) for lat, lon in points]).simplify(DETAIL_M, preserve_topology=False)
    return [(round(y / m_lat * 1e5), round(x / m_lon * 1e5)) for x, y in line.coords]


def read_paths(rows: csv.DictReader) -> dict[str, str]:
    """Return {path id: packed path} from the rows of shapes.txt, which lists each path in one block."""
    paths = {}
    for shape, group in groupby(rows, key=lambda r: r["shape_id"]):
        if shape in paths:
            raise RuntimeError(f"Path {shape} is split over the file")
        block = sorted(group, key=lambda r: int(r["shape_pt_sequence"]))
        points = [(float(r["shape_pt_lat"]), float(r["shape_pt_lon"])) for r in block]
        if len(points) > 1:
            paths[shape] = pack(slim(points))
    return paths


def find_paths(rows: csv.DictReader) -> tuple[dict[str, str], dict[str, list[str]]]:
    """From trips.txt, return two ways to a path id.

    1. {first part of a trip id: path id}, only where the two differ
    2. {route id: [path ids]}, the path with the most trips for each direction
    """
    by_trip, used = defaultdict(Counter), defaultdict(Counter)
    for r in rows:
        by_trip[r["trip_id"].split(":")[0]][r["shape_id"]] += 1
        used[r["route_id"], r["direction_id"]][r["shape_id"]] += 1
    usual = defaultdict(list)
    for (route, _), shapes in sorted(used.items()):
        usual[route].append(shapes.most_common(1)[0][0])
    other = {first: shapes.most_common(1)[0][0] for first, shapes in by_trip.items() if first not in shapes}
    return other, dict(usual)


def save(name: str, **tables: dict) -> None:
    """Save tables as one data file, unless the first of them looks incomplete."""
    what, rows = next(iter(tables.items()))
    if len(rows) < 1000:
        raise RuntimeError(f"Only {len(rows)} {what} found; keeping the old file")
    out = DATA / name
    out.write_text(json.dumps({"source": SOURCE, **tables}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{name}: {', '.join(f'{len(t)} {k}' for k, t in tables.items())}, {out.stat().st_size / 1e6:.2f} MB")


def main() -> None:
    """Read three tables from the remote zip and save the two files."""
    remote = RemoteFile(URL)
    with zipfile.ZipFile(io.BufferedReader(remote, 1 << 20)) as feed:
        def table(name: str) -> csv.DictReader:
            return csv.DictReader(io.TextIOWrapper(feed.open(name), "utf-8-sig"))

        routes = {r["route_id"]: [r["route_short_name"], r["route_long_name"]] for r in table("routes.txt")}
        other, usual = find_paths(table("trips.txt"))
        paths = read_paths(table("shapes.txt"))
    save("bmtc_routes.json", routes=routes)
    save("bmtc_paths.json", paths=paths, other=other, usual=usual)
    print(f"{remote.downloaded / 1e6:.1f} MB downloaded")


if __name__ == "__main__":
    main()
