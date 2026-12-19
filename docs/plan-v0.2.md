# Plan v0.2 — Real Bengaluru

**Status:** approved 2026-12-18, released as v0.2.0 on 2026-12-19 · **Mode:** fun, Claude writes everything · **Started:** 2026-12-18 (late night)

## Goal
Replace the made-up map with real Bengaluru: real roads, real named places (offices, hospitals, malls, schools, colleges, neighbourhoods), buses that drive along actual roads, and commuters that follow a time-of-day pattern. Each game starts in a random area and the playable map grows outward day by day.

## What changes vs v0.1

| v0.1 | v0.2 |
|---|---|
| Random street grid + river | OpenStreetMap roads, lakes, parks |
| Lines are straight lines "in the air" | Line between two stops = shortest path on the road network; buses drive that path |
| Stops appear at random spots | Stops are real places with names, revealed by distance from the start |
| Passengers want a random type | Time-of-day gravity model: morning → offices/schools/colleges, evening → homes/malls |
| Weeks + rewards | Days (06:00→23:00 clock); each new day = next level: map radius grows, pick a reward |
| River + bridge tokens | **Removed** (Bengaluru has no river crossing to speak of); rewards are new line / extra bus / bigger bus |

## Architecture

```mermaid
flowchart LR
  subgraph Pipeline[Python, conda env publictransport]
    OSM[(OpenStreetMap via Overpass)] --> Roads[osmnx: major roads graph]
    OSM --> POI[osmnx: named places by category]
    Census[(2011 ward population, OpenCity)] -.later.-> Weights[home weights]
    Roads --> Export[build_city.py: project to metres, simplify, dedupe]
    POI --> Export
    Weights -.-> Export
  end
  Export --> JSON[src/data/bengaluru.json]
  JSON --> Game[src/index.html]
  subgraph Game
    Cam[Camera + growing reveal radius] --> Render[Draw roads, places, lines]
    Graph[Road graph + Dijkstra] --> Lines[Lines follow roads]
    Gravity[Time-of-day passenger model] --> Sim[Bus simulation, transfers]
  end
```

## Data (all open)
- **Roads + places:** OpenStreetMap, ODbL. Game shows "© OpenStreetMap contributors". We draw vectors ourselves; no OSM tile servers.
- Road classes kept: motorway, trunk, primary, secondary, tertiary (residential streets would be too many to draw).
- Place categories → OSM tags: Office (`office=*`, named tech parks), Hospital (`amenity=hospital`), Shopping (`shop=mall`), School (`amenity=school`), College (`amenity=college|university`), Home (`place=suburb|neighbourhood|quarter`, weighted by nearby residential land).
- Population: OSM residential land area first. Census 2011 ward population is a later milestone (needs a specific file download, I'll name it and ask).

## Milestones
| # | What | Target |
|---|---|---|
| M1 | Pipeline: `pipeline/build_city.py` → `src/data/bengaluru.json` (roads + places + start hubs) | tonight |
| M2 | Game renders real map, camera, random start, reveal grows per day, real stops with names | tonight if time allows |
| M3 | Lines follow roads (Dijkstra), buses drive real paths, gravity passengers | next session |
| M4 | Census population weights, difficulty tuning, tag v0.2.0 | next session |

## Risks
- Overpass can be slow or rate-limited for a whole-city query → fall back to smaller tiles.
- OSM place data in Bengaluru is uneven (some areas well tagged, some sparse). Random start only picks hubs with enough places of every type.
- JSON size: unknown until pulled; we simplify geometry until it loads fast.
