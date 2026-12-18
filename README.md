# Rush Hour Routes 🚌

An endless browser game about building a bus network for a growing city.
Drag lines between stops, keep passengers moving, and don't let any stop overflow.

## Play

Open `src/index.html` in a browser, or serve it locally:

```bash
conda activate publictransport
python -m http.server 8765 --directory src
```

Then visit http://localhost:8765.

## How to play
- **Drag** from a stop through other stops to draw a line. Each line comes with one bus.
- **Drag a line's end tab** to extend it. Drag back to undo. Finish on the first stop to make a loop.
- Dots are passengers, coloured by where they want to go (🏠 🏢 🛍️ 🎓 🏥). They change buses where lines meet.
- Crossing the river costs a 🌉 bridge.
- Every Sunday pick an upgrade: new line, extra bus, two bridges, or bigger buses.
- A stop that stays overcrowded until its red ring fills ends the game.
- Keys: `Space` pause (you can still draw), `1`/`2` speed, `M` mute.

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

Everything is in one file, `src/index.html` (plain JS, no dependencies). See `docs/architecture.md`.
