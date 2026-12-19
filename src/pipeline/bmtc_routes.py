"""Make src/data/bmtc_routes.json: real BMTC route numbers for the Live tab.

The live feed names each bus's route with an id such as "BMTC:78a8efcbaaa1". This
script looks up the route number and its two ends, so the tab can show "104".

Source: the BMTC GTFS feed packaged by reclaim.city from Vonter/bmtc-gtfs (ODbL).
The zip is ~60 MB but only routes.txt is needed, so it reads just that part of the
file over HTTP (~0.2 MB). Run it again when many live buses show no route number:

    python src/pipeline/bmtc_routes.py
"""
import csv
import io
import json
import urllib.request
import zipfile
from pathlib import Path

URL = "https://maps.reclaim.city/gtfs/bengaluru.zip"
OUT = Path(__file__).resolve().parents[1] / "data" / "bmtc_routes.json"
HEADERS = {"User-Agent": "Mozilla/5.0"}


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


def main() -> None:
    """Read routes.txt from the remote zip and save {route id: [number, ends]}."""
    remote = RemoteFile(URL)
    with zipfile.ZipFile(io.BufferedReader(remote, 1 << 16)) as feed:
        rows = csv.DictReader(io.TextIOWrapper(feed.open("routes.txt"), "utf-8-sig"))
        routes = {r["route_id"]: [r["route_short_name"], r["route_long_name"]] for r in rows}
    if len(routes) < 1000:
        raise RuntimeError(f"Only {len(routes)} routes found; keeping the old file")
    out = {"source": "BMTC; Vonter/bmtc-gtfs via reclaim.city, ODbL", "routes": routes}
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(routes)} routes, {OUT.stat().st_size / 1e6:.2f} MB saved, {remote.downloaded / 1e6:.2f} MB downloaded")


if __name__ == "__main__":
    main()
