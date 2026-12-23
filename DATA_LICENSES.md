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
Not part of this repository (yet). The player's browser reads them from [reclaim.city](https://maps.reclaim.city/bmtc/), an unofficial service run by volunteers, when the Live or Pulse tab is open. `src/pipeline/bus_pulse.py` saves a copy of the speeds and jams into a git-ignored file, and the Pulse tab keeps up to 8 weekly copies of the speeds in the player's own browser.

**What reclaim.city allowed** ([reply on 2026-12-22](https://github.com/reclaimchennai/India_GTFS/issues/6#issuecomment-7940597797)):

| Data | Owner | Licence | What we may do |
|---|---|---|---|
| Bus speeds (typical and last 60 minutes) | reclaim.city's own measurements of BMTC buses | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Save them every hour and publish them here with credit, kept as long as we like |
| Live bus positions | BMTC | None given: reclaim.city can't license them for BMTC | Show them live; don't save or publish them until BMTC agrees |
| Police alerts and jam checks | Bengaluru Traffic Police | None given | Show them live; don't save or publish them until the police agree |

Also from that reply:
- A public site may let each visitor's browser call reclaim.city at the current rates. If it gets busy, cache on our side with one request every 15 to 30 s, and get in touch before heavy use.
- The 8 weekly copies in the browser are fine.
- Credit reclaim.city with a link, and name BMTC for the live positions.
- The feeds come with no guarantee and can change or stop without notice.

**Still to ask:** BMTC about the live positions, and Bengaluru Traffic Police about their alerts and jam checks. Both websites allow republishing only with permission by email ([BMTC](https://mybmtc.karnataka.gov.in/copyright-policy/en), [police](https://btp.karnataka.gov.in/en)).

**Published terms we follow** (read on 2026-12-20):

| Term | Where | What this project does |
|---|---|---|
| Ask for the live feed every 15 to 30 s | [API docs](https://api.reclaim.city/docs/) | Every 30 s (15 s until buses start moving), and never in a hidden tab |
| At most 120 API requests a minute per address; don't poll in a loop | [API docs](https://api.reclaim.city/docs/) | 3 requests every 5 minutes while Pulse Live is open |
| Download large files from GitHub, not their server | [API docs](https://api.reclaim.city/docs/) | `bmtc_routes.py` does |
| Scripts should name themselves | [API docs](https://api.reclaim.city/docs/) | Both scripts do |

## Not affiliated
This is an independent hobby project. It is not made, approved or supported by BMTC, OpenStreetMap or reclaim.city. Don't rely on it to catch a bus.
