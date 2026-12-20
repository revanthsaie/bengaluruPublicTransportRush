# Architecture (v0.2)

```mermaid
flowchart LR
  subgraph Pipeline["src/pipeline/build_city.py (conda env publictransport)"]
    OP[(Overpass API)] --> F[full street network, 279k segments]
    OP --> P[named places by type]
    F --> N[road_network.py: attach places, keep main roads + useful small streets]
    P --> N
    N --> R[game road graph, 25k segments]
    OP --> A[lakes + parks]
    W[(198 wards, census 2011)] --> PP[population.py: people within 900 m of each home]
    PP --> P
    P --> H[start hubs: neighbourhoods with every place type within 2.8 km]
  end
  R & P & A & H --> J[src/data/bengaluru.json, ODbL]
  PP --> Q[src/data/population.json, CC BY-SA 3.0]
  J & Q --> G[src/index.html]
```

## JSON format (metres, origin = bbox centre, y points south)
- `roads.nodes`: flat `[x0,y0,x1,y1,…]`
- `roads.edges`: `[a, b, length_m, class, [x,y,…]]`, geometry starts at node `a`; class 0–4 = motorway…tertiary, 5 = small street
- `roads.localCost`: routing cost multiplier for class 5 (1.4), so buses prefer main roads
- `places`: `[name, type, x, y, roadNode]`, type index into `types` (home, office, shop, school, college, hospital)
- `population.json`, `people`: 2011 residents within 900 m of each place, in the same order as `places` (homes only, otherwise 0). Kept apart because its licence differs; the game joins the two when it loads
- `hubs`: `[name, x, y, placesNearby]`
- `areas.water` / `areas.parks`: flat rings

## Road pruning (`src/pipeline/road_network.py`)
Shipping all ~230k small-street segments is too heavy, and main roads alone force detours. So:
1. Attach each place to the nearest point on a non-motorway road, splitting the road there.
2. On the full network, find best routes between all places within 3 km of each other (Dijkstra).
3. Keep every main road, plus the 7,086 small-street segments on those routes.
4. Merge segment chains that no longer meet a junction.

| Network | >2× detours, 0.5–3 km trips | Median | Trips 3–6 km, >2× |
|---|---|---|---|
| Main roads only (before) | 19.4% | 1.56× | 3.2% |
| **Pruned (now)** | **8.2%** | **1.42×** | **0.6%** |
| Every street (best possible) | 7.6% | 1.38× | 0.6% |

Detour = road distance ÷ straight-line distance, about 1,800 random place pairs per column.

## Population (`src/pipeline/population.py`)
People near a home = sum over wards of (ward density × area of the ward inside a 900 m circle).
- The build stops unless the file is the checked version, has 198 wards, and totals 84,43,675 (the official 2011 figure).
- Beyond the city limits there are no counts, so we **assume** the density of the sparser quarter of edge wards.
- Checked against a separate recount (1.5M random points): median ratio 0.999.
- Limits: 2011 data under-counts areas that grew later; people are spread evenly within a ward.

## Game
```mermaid
flowchart TD
  Load[fetch JSON → road graph + grids] --> New[newGame: random hub, place pool sorted by distance]
  New --> Loop[requestAnimationFrame]
  Loop --> Sim[sim: clock, day/reveal growth, spawn stops + commuters, buses, overflow]
  Loop --> Draw[cached background re-rendered on camera drift, lines/stops/buses in screen space]
  Edit[drag between stops] --> Astar[A* on road graph → cached path]
  Astar --> Sim
```

### Editing lines
```mermaid
flowchart TD
    D[press] --> Q{what is under it?}
    Q -->|end tab| E[line: extend]
    Q -->|stop| P{move or hold?}
    P -->|moves first| G[nudge]
    G -->|reaches another stop| N[line: draw a new one]
    G -->|let go inside the 200 m circle| M2[stop moves there]
    P -->|held 0.35 s| M[move: same, zoomed in, time stopped]
    Q -->|middle of a line| U[pull]
    U -->|drop on a road| R[use that road]
    U -->|drop on a new stop| A[add it here]
    U -->|drop on one of its stops| O[take it off]
    U -->|just click a white dot| X[forget that road]
```
- **Chosen roads** are stored per line and per pair of neighbouring stops (`L.via`, up to 6 each). `routeVia` tries each chosen road in both directions, keeps the cheapest route, and avoids U-turns on it. Dead-end roads can't be chosen.
- **Moved stops** snap to the nearest road inside a 200 m circle around their real place. Main roads win close calls; motorways are skipped. `nodeAt` splits the road there so routes start exactly at the stop. A moved stop must stay 150 m from other stops.
- **Buses** keep their position on the road when a line changes, as far as the new route allows. If the road under a bus is no longer on the route, it jumps to the nearest point that is.

### Live tab (`src/live.js`)
```mermaid
sequenceDiagram
  participant T as Live tab
  participant F as reclaim.city feed
  T->>F: vehicle_positions.json + vehicles_info.json (every 30 s, only while visible)
  F-->>T: ~5,000 buses: place, direction, time of the position, route id
  T->>T: glide each bus along the road to its newest position
  T->>T: recalculate the stats
  Note over T,F: after a failure, wait 10, 30, 60, 120, then 240 s
```
- **Link to the game:** `side` in `index.html` is the Live or Pulse tab while it is open, and `null` during the game. While it is set, the simulation stands still and `area()` gives the camera the whole city. Both tabs offer the same few functions (listed above `side`), so another tab only needs a file, a button and a line in `SIDES`. The game never needs either file.
- **Wider map:** `data/outskirts.json` (0.5 MB, from `build_outskirts.py`) continues the game's map from about 17 km to 30 km from the centre: all main roads, plus small roads that BMTC routes use. `loadWide` joins both into `WIDE`, a road graph of its own for the Live and Pulse tabs, so the game's road graph never changes. Without the file, the tabs show the game's map.
- **Speed** = straight line between two real positions of a bus, 20-300 s apart. Above 90 km/h is treated as a GPS jump and ignored.
- **Standing still** = on a trip but moved less than 30 m. **Nose to tail** = same route and direction, positions taken within 60 s, at most 200 m apart, at least one of the two moving.
- **Glide:** a bus travels from its previous real position to its newest one in about the time between the two (40-90 s, plus 8). It never goes past the newest position, so it is shown about 1 minute later than the data.
- **Road for a glide:** up to three nearby roads at each end, joined by the game's A*; the mix with the closest roads and shortest way wins. A way may be 2.2 times the straight line plus 150 m, as long as the bus could have driven it in that time. Looked up only for buses on screen when zoomed in. Only reads the game's roads.
- **Staying on the road:** a position within 45 m of a road is drawn on it, 3 m left of the middle. A bus that is still on its way when a new position arrives first finishes its road, so it never cuts the corner. Further than 45 m from any road, it is drawn where it really is (bus stations, depots, roads we don't have).
- **Accuracy (1,675 hidden real positions, 2026-12-19):** the road glide passed 4 m from the real spot in a typical case and 13 m in the worst tenth; a straight line 17 m and 101 m. This checks the path, not the timing.
- **Check after the corner fix (11 recorded feeds, 2026-12-20):** buses drawn over 25 m off the road while their real position was at one fell from 3.5% to 0.7% of the time. Of 6,017 hidden real positions, those missed by over 50 m fell from 189 to 112.
- **Route of a clicked bus:** the first part of the live trip id leads to the official path in `data/bmtc_paths.json` (9,242 paths, 3.9 MB, read at the first click). Extra trips that are not in the timetable get the usual path of their route, in the direction the bus is heading, and the panel says "Usual route". A bus more than 250 m from its path is shown as away from it. On 2026-12-20 all 2,855 buses on a trip had a path and 97% were within 250 m of it.
- **Drawing:** every frame while the map moves, otherwise 4 to 30 times a second depending on zoom.
- **Data use:** about 45 MB an hour (7.5 MB in a 10-minute test).
- Text from the feed is escaped before it goes into the page.

### Pulse tab (`src/pulse.js`)

```mermaid
flowchart LR
  GPS[BMTC bus GPS, last 7 days] --> API[reclaim.city traffic API]
  Police[Traffic police checks, Aug-Oct 2026] --> API
  API --> Script[bus_pulse.py] --> File[(pulse.json, git-ignored)]
  File --> Speed[Speed: roads by hour]
  File --> Net[Stops + roads graph] --> Reach[Reach: riding minutes]
  File --> Jams[Jams: 558 places, 168 hours]
  API -->|Live: last 60 min, every 5 min| Now[column NOW]
  Now --> Speed
  Now --> Net
  API -->|Live: police alerts| Alerts[Alerts: pins and roads]
```

**Rolling window:** the source only gives its last 7 days. `load` starts from `pulse.json` plus the copies in IndexedDB (`rush-hour-pulse`, one record per copy). When the newest copy is 7 days old, `addWeek` fetches the next one with 8 requests, one at a time. `inWindow` keeps copies from the last 56 days that don't share days. `combine` takes the median per road and hour, using the newest copy's roads; roads are matched by end points and length. Without browser storage nothing is fetched, because the download would repeat at every visit.

```mermaid
flowchart LR
  File[(pulse.json = first copy)] --> Win[inWindow: last 8 weeks]
  DB[(IndexedDB: one copy a week)] --> Win --> Med[combine: median per road and hour] --> Net2[Typical speeds]
  API2[Source: last 7 days] -->|newest copy is 7 days old| DB
```

**Live** keeps "now" as a 25th hour beside the 24 typical ones (`W`, `NOW`), so all drawing code works unchanged. Live roads are matched to the file's roads by end points and length (97.8% on 2026-12-20; the rest are roads the file has never seen). Reach gives roads without a bus in the last hour their typical speed, shifted by how much the measured roads differ from usual. The tab only asks while Live is on screen. Play and the timeline are off in Live; only the Typical button leaves it. "Usual" is the typical hour that most of those 60 minutes fall in, not the current clock hour. The source updates roughly every 11 minutes (one gap timed).


It uses the game's map, camera and zoom, with the roads drawn in paler colours (`quiet`) so the speeds stand out. Its colours and cards follow the game's. **Reach** runs Dijkstra from one stop for each hour from 6 am to 9 pm, then draws every road point in its real direction but at a distance set by its riding time. Changing buses means walking up to 200 m, or 600 m between stops with the same name. Waiting is not counted. Roads without a bus in some hour use their own usual speed, adjusted by how the whole city changes.

### Where new stops appear
- Every open place can be picked. Half of the new stops **fill in** near the start; the other half take a **step outwards**: 1.2-2.8 km from the nearest existing stop, so the network stays connected.
- After 60 stops, one comes every 20 s and 90% of them step outwards, up to 100 stops.

| Median of 40 starts | 90% of stops within, before | after | open radius |
|---|---|---|---|
| Day 5 | 3.2 km | 3.6 km | 5.5 km |
| Day 10 | 4.5 km | 7.4 km | 10.3 km |
| Day 20 | 4.5 km | 11.5 km | 16 km |

Difficulty, simple auto-player, 300 games: the weakest 10% last about as long as before (6 min); a typical game is about 40 s shorter (7.8 min, was 8.4).

### Zoom and pan
- `cam` is the live view, `camT` the view it glides to. `S.zoomed` is true while the player has their own view; otherwise the camera always fits the whole open area.
- A new day keeps the player's view. Game over goes back to the whole map, so the stop that failed is visible.
- The view can't leave the open area. While drawing or pulling a line, the map slides when the pointer nears the screen edge.
- The background is painted 160 px beyond the screen and reused while moving, so panning stays smooth.
- On a simulated day-8 map, 59 of 62 line stretches could be grabbed with the whole map shown, and all 62 at 3× zoom.

### Difficulty
All settings are in `CFG` in `src/index.html`. Tuned with an auto-player on 100–150 simulated games each:

| Player | Before | v0.2.0 (median) |
|---|---|---|
| Serves every stop, reacts every 3 s | 4.3 min, day 5 * | 7.9 min, day 8 |
| Same, reacts every 10 s | not run | 7.8 min, day 8 |
| Builds only two lines | not run | 2.8 min, day 3 |

\* 40 games, with a slightly weaker auto-player that left some lines unused. That weaker one lasts 7.2 min in v0.2.0.

The open area is a circle around the start point, moved inwards when needed so it never passes the edge of the map data.

### Commuters (gravity model)
1. Origin stop ∝ phase weight for its type (for homes × residents nearby ÷ average of this game's homes, limited to 0.4–2.2).
2. Destination type ∝ phase trip mix × Σ exp(−distance / 3 km) over stops of that type.
3. Routing on the bus network: BFS hops per type; board if the line gets you closer, change at the stop where it gets closest.
