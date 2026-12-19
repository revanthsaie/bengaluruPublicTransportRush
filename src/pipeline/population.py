"""Estimate how many people live near a point, from 2011 census ward totals.

Source: 198 BBMP wards joined to Census 2011 population, by suvajit,
https://github.com/suvajit/opendata (CC BY-SA 3.0).

Method (areal interpolation): assume people are spread evenly inside each ward,
then add up ward density x overlap area for a circle around the point.

Known limits: the census is from 2011, so areas that boomed later (Whitefield,
Sarjapur Road) are under-counted; and a ward's empty land (campuses, lakes)
gets a share of its people.
"""
from __future__ import annotations

import hashlib
import json
import urllib.request
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import shape
from shapely.strtree import STRtree

URL = "https://raw.githubusercontent.com/suvajit/opendata/master/BBMP/data/JSON/BBMPwards.geojson"
SOURCE = "Adapted from Census 2011 ward totals by suvajit, https://github.com/suvajit/opendata"
LICENCE = "CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0/"
SHA256 = "d09f7a8b492224f3990d844497bf48561bebe55907f76e7eda388bd4b257c53c"
# Official 2011 total for the 198 wards (BBMP delimitation note, 2019).
CITY_POPULATION = 8_443_675
# How far people walk to a bus stop, in metres.
CATCHMENT = 900


class Wards:
    """Ward shapes in game metres, with people per square metre for each."""

    def __init__(self, raw_dir: Path, project_geom) -> None:
        """Load the ward file (downloading it once) and check it before use."""
        path = raw_dir / "BBMPwards.geojson"
        if not path.exists():
            raw_dir.mkdir(exist_ok=True)
            urllib.request.urlretrieve(URL, path)
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != SHA256:
            raise ValueError(f"{path} is not the file this pipeline was checked against")
        features = json.loads(raw)["features"]
        people = np.array([f["properties"]["POP_TOTAL"] for f in features], float)
        if len(features) != 198 or people.sum() != CITY_POPULATION:
            raise ValueError(f"expected 198 wards and {CITY_POPULATION:,} people, "
                             f"got {len(features)} and {people.sum():,.0f}")

        self.shapes = np.array([project_geom(shape(f["geometry"])) for f in features])
        # Areas come from the shapes: the file's own area column has a typo (ward 164).
        self.density = people / shapely.area(self.shapes)
        self.tree = STRtree(self.shapes)
        # The map reaches past the city limits, where we have no counts. Assume those
        # places are like the sparser quarter of the wards on the city's edge.
        border = shapely.union_all(self.shapes).boundary
        self.outside_density = float(np.percentile(self.density[shapely.distance(self.shapes, border) < 1], 25))

    def people_near(self, point) -> int:
        """Estimated residents within walking distance of a point, to the nearest 100."""
        circle = point.buffer(CATCHMENT)
        hits = self.tree.query(circle)
        overlap = shapely.area(shapely.intersection(self.shapes[hits], circle))
        people = float(overlap @ self.density[hits])
        people += max(0.0, circle.area - float(overlap.sum())) * self.outside_density
        return round(people / 100) * 100
