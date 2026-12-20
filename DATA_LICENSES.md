# Data credits and licences

The code is under the [Rush Hour Routes Licence](LICENSE), which forbids commercial use. **The data files are not**: each keeps the licence of its source.

| File | What it is | Source | Licence |
|---|---|---|---|
| `src/data/bengaluru.json` | Roads, places, lakes and parks, simplified for the game | © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| `src/data/outskirts.json` | Roads and lakes around the game's map, for the Live and Pulse tabs | © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| `src/data/population.json` | People living near each neighbourhood in 2011, worked out from ward totals | [suvajit/opendata](https://github.com/suvajit/opendata) (Census of India 2011, BBMP wards) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `src/data/bmtc_routes.json`, `src/data/bmtc_paths.json` | Route numbers, their two ends, and the path of each route (simplified to within about 8 m) | BMTC, from [Vonter/bmtc-gtfs](https://github.com/Vonter/bmtc-gtfs), packaged by [reclaim.city](https://github.com/reclaimchennai/India_GTFS) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The source notes that some contents are copyright BMTC |

If you reuse or change a data file, credit its source and share your version under the same licence.

**Why population is in its own file:** the map and the census figures each ask for changes to be shared under their own licence, so they are kept as separate datasets. Versions before v0.4.1 in the Git history had the population figures as a column inside `bengaluru.json`.

## Live bus positions
Not part of this repository. When the Live tab is open, the player's browser reads them from [reclaim.city](https://api.reclaim.city/docs/), an unofficial feed run by volunteers. We found no statement from BMTC about this feed. Before running a busy public site or a paid service on it, ask reclaim.city and BMTC.

## Bus speed and jam history
Also not part of this repository. `src/pipeline/bus_pulse.py` fetches it from [reclaim.city's traffic API](https://api.reclaim.city/docs/) into a git-ignored file. The speeds are reclaim.city's own measurements of BMTC buses; the jams come from Bengaluru Traffic Police's congestion dashboard. The API says each source keeps its owner's terms and names no licence, so ask before publishing the data itself.

## Not affiliated
This is an independent hobby project. It is not made, approved or supported by BMTC, OpenStreetMap or reclaim.city. Don't rely on it to catch a bus.
