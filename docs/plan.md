# Plan — publicTransport ("Rush Hour Routes")

**Mode:** fun project, Claude writes the code · **Target:** playable tonight, 2026-12-18 · **Status:** awaiting approval

## Goal
An endless browser game: a city grows, bus stops appear, and you drag bus lines between them.
Passengers want to reach a type of place (home, office, shop, school, hospital).
If a stop gets overcrowded for too long, the game ends. Score = passengers delivered.

## Scope (in)
- One HTML file (`src/index.html`), canvas + plain JS, no build step, no dependencies.
- Clean map look in the spirit of modern phone maps: beige land, white streets, blue river, green parks, pin-style stop icons.
- Core loop: drag from a stop to draw a line through several stops; drag a line's end cap to extend it; drop on the first stop to close a loop; trash button deletes a line.
- Buses run each line (back and forth, or round a loop), pick up and drop off, capacity 6.
- Passenger routing with transfers (shortest hops across the network).
- Stop overflow ring → game over. Score, high score (localStorage), restart.
- Extras: pause (Space) + 2x speed · weekly reward (pick 1 of 2: new line / extra bus / 2 bridges / bigger buses) · WebAudio beeps (M to mute) · river that needs bridge tokens to cross.
- Mouse and touch (pointer events).

## Out of scope (→ BACKLOG)
Inserting a stop mid-line, dragging a line to reroute, trains/trams, zooming camera, levels, mobile app packaging.

## Architecture

```mermaid
flowchart LR
  Input[Pointer + keys] --> Edit[Line editor]
  Edit --> Net[Network: stops + lines]
  Net --> Route[Routing: BFS hops per place type]
  Clock[Game clock / weeks] --> Spawn[Spawner: stops + passengers]
  Spawn --> Net
  Route --> Sim[Bus sim: move, board, alight]
  Net --> Sim
  Sim --> Score[Score / overflow / game over]
  Clock --> Reward[Weekly reward modal]
  Net & Sim & Score --> Render[Canvas renderer + HTML HUD]
  Sim --> Audio[WebAudio beeps]
```

## Tech choices
| Choice | Why | Rejected |
|---|---|---|
| Plain HTML/JS canvas, single file | Zero setup, runs on laptop and phone browser | Phaser (dependency for a 1-hr game), pygame (desktop only) |
| Fixed 1600×1000 world scaled to window | Same layout on any screen, simple hit-testing | Free camera/zoom (time) |
| Routing by BFS hop count | Simple, supports transfers, cheap at this size | Time-weighted shortest path (overkill) |
| Python only for `python -m http.server` in conda env `publictransport` (3.12) | Keeps the one-env-per-project rule | — |

## Milestones
| # | What | Target |
|---|---|---|
| M1 | Core loop playable (stops, lines, buses, passengers, overflow, score) | 2026-12-18 23:15 |
| M2 | Extras: pause/2x, weekly reward, sounds, river + bridges | 2026-12-18 23:35 |
| M3 | Tune difficulty, docs, tag v0.1.0 | 2026-12-18 23:45 |

Risk: all four extras in ~1 hr is tight. If time runs out, rivers + bridges is the first to move to BACKLOG.
