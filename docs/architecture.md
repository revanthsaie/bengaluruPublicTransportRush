# Architecture (v0.2)

```mermaid
flowchart LR
  subgraph Pipeline["src/pipeline/build_city.py (conda env publictransport)"]
    OP[(Overpass API)] --> R[major roads graph]
    OP --> P[named places by type]
    OP --> A[lakes + parks]
    P --> H[start hubs: neighbourhoods with every place type within 2.8 km]
  end
  R & P & A & H --> J[src/data/bengaluru.json]
  J --> G[src/index.html]
```

## JSON format (metres, origin = bbox centre, y points south)
- `roads.nodes`: flat `[x0,y0,x1,y1,…]`
- `roads.edges`: `[a, b, length_m, class, nameIdx, [x,y,…]]`, geometry starts at node `a`; class 0–4 = motorway…tertiary
- `places`: `[name, type, x, y, weight]`, type index into `types` (home, office, shop, school, college, hospital); weight = residential km² within 900 m (homes only)
- `hubs`: `[name, x, y, placesNearby]`
- `areas.water` / `areas.parks`: flat rings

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

### Commuters (gravity model)
1. Origin stop ∝ phase weight for its type (× housing weight for homes).
2. Destination type ∝ phase trip mix × Σ exp(−distance / 3 km) over stops of that type.
3. Routing on the bus network: BFS hops per type; board if the line gets you closer, change at the stop where it gets closest.
