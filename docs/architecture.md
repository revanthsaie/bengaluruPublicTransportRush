# Architecture

Single file: `src/index.html`. World is a fixed 1600×1000 box scaled to fit the window; the background map is drawn once per resize into an offscreen canvas.

```mermaid
flowchart TD
  subgraph State[S: game state]
    Stops[stops: id, x, y, type, queue, overflow]
    Lines[lines: colour, stop ids, loop, buses]
  end
  Pointer[pointerdown/move/up] --> tryAdd[tryAdd: extend / undo / close loop / bridge check]
  tryAdd --> Lines
  Lines --> Routing[computeRouting: BFS from every stop of each type]
  Stops --> Routing
  Loop[requestAnimationFrame] --> Sim[sim dt: clock, spawn, buses, overflow]
  Sim --> Serve[serveStop: drop off, transfer, board]
  Routing --> Serve
  Loop --> Draw[draw: lines, stops, buses, fx]
```

## Passenger routing
For each place type T, `dist[T][stop]` = hops to the nearest stop of type T.
- **Board** line L at stop s if some other stop on L is closer to T than s.
- **Get off** at the destination type, or at the stop on L that is closest to T (to transfer).
This can't loop: after a transfer at distance d, another line at that stop reaches d−1.

```mermaid
sequenceDiagram
  participant P as Passenger (wants 🏢)
  participant R as Red line
  participant B as Blue line
  P->>R: boards at 🏠 (red reaches a stop 1 hop from 🏢)
  R->>P: gets off at shared stop
  P->>B: boards blue
  B->>P: gets off at 🏢, +1 score
```
