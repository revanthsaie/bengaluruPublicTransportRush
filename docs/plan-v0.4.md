# Plan v0.4: Live tab (real BMTC buses)

**Status:** released 2026-12-19. One change from the plan: buses glide between real positions instead of sliding quickly · **Proposed target:** 2026-12-20

**Goal:** a second tab that shows where Bengaluru's real buses are, as fresh as the public data allows, plus a "stats for nerds" panel.

## How it works
```mermaid
flowchart LR
  B[BMTC bus GPS] --> R[reclaim.city<br/>open GTFS-Realtime feed]
  R -->|"every 30 s, only while<br/>the Live tab is open"| L[src/live.js]
  N[routes.txt<br/>real route numbers] -->|one-time script| J[src/data/bmtc_routes.json] --> L
  L --> M[Live map, on the game's own map]
  L --> S[Stats for nerds]
```

## What the data really gives (measured Sat 2026-12-19, about 09:40 IST)
| Question | Answer |
|---|---|
| Buses reporting | 4,967 (4,201 inside our map area) |
| Matched to a real route number | 4,848 (98%) |
| Running a trip | 3,492, on 1,381 different route numbers |
| Age of a typical position | 1.5 to 3.3 minutes, over 15 samples in 5 minutes |
| How often positions change | most buses update together, roughly once a minute |
| Cost per update | 0.3 MB, so about 36 MB an hour at one update per 30 s |
| Key or sign-up | none; browsers are allowed to read it |

**So "live" means about 2 minutes behind.** Asking more often does not help: the delay is before the data reaches us. The docs ask for one request every 15-30 s.

## Scope
**Live map**
- `Game | Live` switch at the top. The game pauses while Live is open and continues untouched.
- Each bus is drawn at its **newest real position**. When a new one arrives it slides there quickly. No invented positions.
- Old positions fade: fresh, over 5 min, over 15 min.
- Click a bus: route number, where it runs, how old its position is, type (AC, airport, metro feeder...).
- Type a route number (for example 500-D) to show only that route.
- Honest header: "4,201 buses · positions about 2 min old". If the feed stops, it says so.

**Stats for nerds**
- City now: buses reporting, on a trip, waiting, outside the map
- Speed: typical km/h and share of buses standing still (from two real positions)
- Busiest routes: top 10 by buses running
- Bunching: buses of the same route and direction within 200 m of each other
- Feed health: age of positions, new positions per minute, failures, MB used

**Out of scope:** arrival times, late/on-time figures, estimated positions between updates, history after closing the tab, buses outside the map.

## Choices
| Choice | Why | Rejected |
|---|---|---|
| reclaim.city feed | Open, no key, readable from a browser, standard format | BMTC's app servers directly: undocumented, no stated permission. Waiting for BMTC's own feed: no date announced |
| Show the newest real position | Closest to the truth | A slow glide looks smoother but adds up to a minute of delay |
| Separate `src/live.js` | The game file is long already, and the game keeps working offline | Everything in `index.html` |

## Risks
- **Unofficial feed.** It is run by volunteers and can stop. The tab then shows the last positions and their age; the game is not affected.
- **Permission.** No page states that BMTC approved it. Fine for personal use; check again before publishing.
- **Licence.** The route data is ODbL, so the tab credits BMTC, reclaim.city and Vonter/bmtc-gtfs.

## Tasks (one commit each)
1. Route-name script and `bmtc_routes.json`
2. Game/Live switch, feed reader, buses on the map
3. Click a bus, filter by route, fading and feed-stopped message
4. Stats for nerds
5. Check on desktop and phone size, check the game is unchanged, update docs

**Done when:** live buses update on their own for 10 minutes without errors, the counts match the raw feed, and the game plays exactly as before.

## Sources
- Feed and limits: https://api.reclaim.city/docs/
- Static data and licence: https://github.com/reclaimchennai/India_GTFS and https://github.com/Vonter/bmtc-gtfs
- BMTC's own sharing plans: https://urbanacres.in/bmtc-real-time-bus-data-set-to-open-up-bengaluru-commutes/
