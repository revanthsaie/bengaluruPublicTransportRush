"""Fetch the measured past of Bengaluru's buses for the Pulse tab (src/pulse.js).

Writes src/data/pulse.json with two histories, both from reclaim.city's open traffic API
(https://api.reclaim.city/docs/):

- speeds:   the typical bus speed on each stretch of road for every hour of the day,
            the median over the last 7 days of BMTC bus GPS
- jams:     how often Bengaluru Traffic Police found a jam at each of 558 places, for every
            hour of the week, from their 15-minute checks between 1 Aug and 7 Oct 2026

Run it once: the Pulse tab uses this as its first copy and then adds a newer one each week
by itself (addWeek in src/pulse.js asks for the same data, so change both together).

The file is git-ignored: the speeds are reclaim.city's, under CC BY 4.0, but the jams are
Bengaluru Traffic Police's, who have not been asked yet (see DATA_LICENSES.md). Run
this to make your own copy (about 8 MB of downloads, so please don't run it in a loop):

    python src/pipeline/bus_pulse.py
"""
import gzip
import json
import time
import urllib.request
from pathlib import Path

API = "https://api.reclaim.city/traffic/v1/bengaluru"
OUT = Path(__file__).resolve().parents[1] / "data" / "pulse.json"
# One request only returns roads that had buses in the hour asked for, so ask for a few hours and merge.
HOURS = (1, 5, 8, 12, 15, 18, 21)


def get(path: str) -> dict:
    """Read one JSON answer from the API."""
    request = urllib.request.Request(API + path, headers={"Accept-Encoding": "gzip", "User-Agent": "hobby-bus-map/1.0 (noncommercial)"})
    with urllib.request.urlopen(request, timeout=90) as reply:
        body = reply.read()
        return json.loads(gzip.decompress(body) if reply.headers.get("Content-Encoding") == "gzip" else body)


def main() -> None:
    """Merge the hourly answers and write one compact file."""
    roads: dict[str, dict] = {}
    for hour in HOURS:
        answer = get(f"/speeds?when=typical&hour={hour}&profile=1&limit=20000")
        roads.update({f["properties"]["id"]: f for f in answer["features"]})
        time.sleep(1)
    city, jams = get("/speeds/city"), get("/hotspots?profile=1")

    stops: dict[str, int] = {}
    names: list[str] = []
    segments = []
    for key, feature in roads.items():
        info, line = feature["properties"], feature["geometry"]["coordinates"]
        if info["length_m"] < 30 or len(line) < 2:
            continue
        ends = []
        for stop, name in zip(key.split(":")[1].split("|"), (info["from_stop"], info["to_stop"])):
            if stop not in stops:
                stops[stop] = len(names)
                names.append(name or "")
            ends.append(stops[stop])
        # Coordinates in units of 0.00001 degrees (about 1 m), as whole numbers.
        flat = [round(v * 1e5) for point in line for v in point]
        segments.append([*ends, info["length_m"], [v or 0 for v in info["typical_kmph_by_hour"]], flat])

    places = [
        [p["properties"]["name"], *(round(v * 1e5) for v in p["geometry"]["coordinates"]), p["properties"]["jam_share_pct_by_hour_of_week"]]
        for p in jams["features"]
    ]
    out = {
        "source": "reclaim.city traffic API: BMTC bus GPS and Bengaluru Traffic Police checks",
        "speedsUntil": city["freshness"]["source_updated"],
        "speedsDays": city["window_days"],
        "jamPeriod": jams["meta"]["period"],
        "cityKmph": city["median_kmph_by_hour"],
        "stops": names,
        "roads": segments,
        "jams": places,
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(segments)} stretches of road, {len(places)} jam spots, {OUT.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
