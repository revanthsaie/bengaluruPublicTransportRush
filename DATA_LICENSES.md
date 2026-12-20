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

## Live bus positions, speeds, jams and alerts
Not part of this repository. The player's browser reads them from [reclaim.city](https://maps.reclaim.city/bmtc/), an unofficial service run by volunteers, when the Live or Pulse tab is open. `src/pipeline/bus_pulse.py` saves a copy of the speeds and jams into a git-ignored file, and the Pulse tab keeps up to 8 weekly copies of the speeds in the player's own browser.

The positions and speeds come from BMTC's buses. The alerts and jam checks come from Bengaluru Traffic Police.

**What the published terms say** (read on 2026-12-20):

| Term | Where | What this project does |
|---|---|---|
| Ask for the live feed every 15 to 30 s | [API docs](https://api.reclaim.city/docs/) | Every 30 s (15 s until buses start moving), and never in a hidden tab |
| At most 120 API requests a minute per address; don't poll in a loop | [API docs](https://api.reclaim.city/docs/) | 3 requests every 5 minutes while Pulse Live is open |
| Download large files from GitHub, not their server | [API docs](https://api.reclaim.city/docs/) | `bmtc_routes.py` does |
| Scripts should name themselves | [API docs](https://api.reclaim.city/docs/) | Both scripts do |
| Credit "reclaim.city" with a link to the map | [BMTC map notes](https://maps.reclaim.city/bmtc/llms.txt) | In the credit line of both tabs |
| "Each source keeps its owner's terms" | [API docs](https://api.reclaim.city/docs/) | See the next row |
| Information on their websites may be republished only with permission by email | [BMTC](https://mybmtc.karnataka.gov.in/copyright-policy/en) and [Bengaluru Traffic Police](https://btp.karnataka.gov.in/en) | Nothing from either website is stored here. Whether this policy covers the app and dashboard data behind reclaim.city is not stated |

**What we could not find:** a licence for the live positions or the bus speeds, a rule on saving or republishing them, a rule on public sites whose visitors all call the API, and whether BMTC's or the Traffic Police's permission is also needed. So no copy of this data is published here, and these questions have to be answered before a public site or any recording.

## Not affiliated
This is an independent hobby project. It is not made, approved or supported by BMTC, OpenStreetMap or reclaim.city. Don't rely on it to catch a bus.
