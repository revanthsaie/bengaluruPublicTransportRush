# Rush Hour Routes 🚌

An endless browser game about building a bus network for a growing city.
v0.2 plays on **real Bengaluru**: OpenStreetMap roads, real named offices,
hospitals, malls, schools, colleges and neighbourhoods. Buses drive the actual
roads, commuters follow a time-of-day gravity model, and each game starts in a
random neighbourhood with the map opening up day by day.

The **Live** tab shows where Bengaluru's real BMTC buses are, about 3 minutes
behind, with stats for nerds.

## Play

The game loads `src/data/bengaluru.json`, so it must be served over HTTP
(opening the file directly won't work):

```bash
conda activate publictransport
python -m http.server 8765 --directory src
```

Then visit http://localhost:8765.

### Rebuild the city data

```bash
conda activate publictransport
python src/pipeline/build_city.py
```

Pulls from OpenStreetMap's Overpass API (retries with backoff and mirrors if busy).
Also downloads the ward population file once into `data_raw/` (git-ignored).

Real route numbers for the Live tab (run again if many live buses show no number):

```bash
python src/pipeline/bmtc_routes.py
```

### Data credits
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.
- Census 2011 ward population and boundaries: [suvajit/opendata](https://github.com/suvajit/opendata), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), adapted into residents near each neighbourhood.
- Live bus positions: BMTC, through the unofficial open feed of [reclaim.city](https://api.reclaim.city/docs/).
- Route numbers: BMTC, from [Vonter/bmtc-gtfs](https://github.com/Vonter/bmtc-gtfs) packaged by [reclaim.city](https://github.com/reclaimchennai/India_GTFS), ODbL.

## How to play
- **Drag** from a stop through other stops to draw a line. Each line comes with one bus.
- **Drag a line's end tab** to extend it. Drag back to undo. Finish on the first stop to make a loop.
- **Pull the middle of a line** onto a stop to add it (or take it off), or onto a road to make buses use that road. Click the white dot to undo a road.
- **Drag a stop a little and let go** inside the circle to move it to a road up to 200 m away. Hold it first to zoom in.
- **Scroll or pinch** to zoom (or use + − 0), and drag the empty map to move around. Red arrows point to overcrowded stops off screen; tap one to go there.
- Dots are commuters, coloured by where they're headed (🏠 🏢 🛍️ 🏫 🎓 🏥). Mornings go to work and study, evenings go home. They change buses where lines meet.
- Each new day the map grows, you get a free bus, and you pick one upgrade: new line, extra bus, or bigger buses.
- A stop that stays overcrowded until its red ring fills ends the game.
- Keys: `Space` pause (you can still draw), `1`/`2` speed, `M` mute.

## Live tab
- **▲** is a bus on a trip, **●** one that is waiting. Faint means its position is old.
- Buses glide along the roads between their last two real positions.
- Click a bus for its route, speed and the age of its position. The small ring is its newest real position.
- Type a route number (500-D, or 500d) to see only that route. Click a bar under "Busiest routes" to do the same.
- The game stands still while you look. Nothing is requested when the tab is closed or hidden.

## Architecture

```mermaid
flowchart LR
  Input[Pointer + keys] --> Edit[Line editor]
  Edit --> Net[Stops + lines]
  Net --> Route[BFS routing per place type]
  Clock[Clock / weeks] --> Spawn[Spawner]
  Spawn --> Net
  Route --> Sim[Bus simulation]
  Sim --> Render[Canvas + HUD]
```

The game is one file, `src/index.html` (plain JS, no dependencies). `src/live.js` is loaded only when the Live tab is opened. See `docs/architecture.md`.
