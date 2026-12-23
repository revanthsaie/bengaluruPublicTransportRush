# Rush Hour Routes 🚌

An endless browser game about building a bus network for a growing city.
It plays on **real Bengaluru**: OpenStreetMap roads, real named offices,
hospitals, malls, schools, colleges and neighbourhoods. Buses drive the actual
roads, commuters follow a time-of-day gravity model, and each game starts in a
random neighbourhood with the map opening up day by day.

![The game on day 7: six bus lines drawn across central Bengaluru](docs/images/game.jpg)

The **Live** tab shows where Bengaluru's real BMTC buses are, 2 to 3 minutes
behind, with stats for nerds. The **Pulse** tab shows bus speeds and traffic
jams, for a typical day or right now.

| Live: 3,721 real buses | Pulse: bus speeds at 6 pm, the slowest hour |
|---|---|
| ![Live tab with every bus on the map of Bengaluru](docs/images/live.jpg) | ![Pulse tab with roads coloured by bus speed](docs/images/pulse.jpg) |

Built with plain JavaScript on a canvas, without a framework or a build step.
Python scripts prepare the map and route data. There is no hosted version yet:
it runs on your own computer.

## Play

You need Git and [conda](https://docs.conda.io/). Get the code:

```bash
git clone https://github.com/revanthsaie/bengaluruPublicTransportRush.git
cd bengaluruPublicTransportRush
```

The game loads its map from `src/data/`, so it must be served over HTTP
(opening the file directly won't work):

```bash
conda env create -f environment.yml   # only the first time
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

Roads and lakes around the city for the Live and Pulse tabs (run again after `build_city.py`):

```bash
python src/pipeline/build_outskirts.py
```

Real route numbers and route lines for the Live tab (run again if many live buses show none):

```bash
python src/pipeline/bmtc_routes.py
```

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
- Click a bus to highlight its route: strong purple is still to come, pale is already passed. Click empty map to clear it.
- The panel shows its route number, speed and the age of its position. The small ring is its newest real position.
- Type a route number (500-D, or 500d) to see only that route. Click a bar under "Busiest routes" to do the same.
- The map reaches 30 km from the centre, past the airport. Zoom in and drag to look around.
- The game stands still while you look. Nothing is requested when the tab is closed or hidden.

## Pulse tab
**Typical** shows measured history in three moving pictures:

- **Speed:** every road coloured by its typical bus speed, hour by hour.
- **Reach:** the city redrawn in minutes instead of kilometres. It swells at rush hour. Tap the map to start from another stop.
- **Jams:** how often traffic police found a jam at 558 places, for every hour of the week.

**Live** shows the last 60 minutes instead, and refreshes every 5 minutes:

- **Speed:** how fast buses move now. **Against usual** shows which roads are slower or faster than at this hour on a typical day.
- **Reach:** how far you get in 45 minutes at today's speeds.
- **Alerts:** what Bengaluru Traffic Police report now: breakdowns, diversions, road works, events.

Live needs the history file too. Fetch it first (about 8 MB; it stays on your computer):

```bash
python src/pipeline/bus_pulse.py
```

- **Typical** covers up to 8 weeks. The source only gives its last 7 days, so when you open Pulse and the newest copy is a week old, the page fetches the next one (about 8 MB) and keeps it in your browser. Open Pulse at least once a week, always at the same address and in the same browser. Weeks without a visit are missed.
- Safari may delete those copies after 7 days without a visit ([WebKit](https://webkit.org/tracking-prevention/)), so use another browser if you want the full 8 weeks.
- In Typical, drag the timeline to any hour. `Space` plays and pauses, the arrow keys step. Live shows only the last 60 minutes, so there is nothing to play; press **Typical** to leave it.
- The moving white dashes show measured speeds. They are not recordings of individual buses.
- The game stands still while you look.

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

The game is one file, `src/index.html` (plain JS, no dependencies). `src/live.js` and `src/pulse.js` are loaded only when their tab is opened. See `docs/architecture.md`.

## Licence
- **Code:** [Rush Hour Routes Licence](LICENSE). Free to use, change and share, but not for commercial purposes. Shared versions, and applications that include it, must carry the same licence, and changes must be offered back to this repository. The source is open to read, but this is not an "open source" licence, as those allow commercial use.
- **Data:** each file keeps its source's licence. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL), census figures from [suvajit/opendata](https://github.com/suvajit/opendata) (CC BY-SA 3.0), BMTC routes from [Vonter/bmtc-gtfs](https://github.com/Vonter/bmtc-gtfs) (ODbL). Details in [DATA_LICENSES.md](DATA_LICENSES.md).
- **Not affiliated with BMTC.** Live positions, bus speeds and traffic police alerts come from an unofficial service run by [reclaim.city](https://maps.reclaim.city/bmtc/). They are not part of this repository. The bus speeds are reclaim.city's, under CC BY 4.0; positions belong to BMTC and alerts to Bengaluru Traffic Police: see [DATA_LICENSES.md](DATA_LICENSES.md). Don't rely on them to catch a bus.
