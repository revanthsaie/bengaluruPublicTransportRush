# Changelog

## Unreleased
### Changed
- The code moved from MIT to its own noncommercial, share-back licence
- Credits in Live and Pulse link to reclaim.city's map, as its notes ask, and name Bengaluru Traffic Police
- The data scripts name themselves, and the route file comes from GitHub instead of reclaim.city's server

## v0.7.2 — 2026-12-20
### Fixed
- Pulse tab: Play, the arrow keys and the timeline no longer switch Live to Typical. Play is hidden in Live, which shows one hour

## v0.7.1 — 2026-12-20
### Fixed
- The game now starts, and shows its game-over window, in browsers that block or run out of storage
- One failed frame no longer freezes the whole page until a reload
- The map no longer breaks after the window has been made very small
- Space presses the button you reached with Tab, and still pauses after a mouse click on another button. Holding Space or M switches once only
- Live tab: one broken bus record, or a feed with a wrong clock, no longer stops the updates
- Pulse tab, Live: missing police alerts or a missing city speed no longer take the bus speeds down with them
- Pulse tab: a damaged history file gives a message instead of "Loading…" for ever

## v0.7.0 — 2026-12-20
### Changed
- Pulse tab: "typical" is now a rolling window of up to 8 weeks instead of one fixed week. The page adds a 7-day copy each week you open it
- Pulse tab, Live: the city's usual speed comes from the same window as the roads' usual speeds

## v0.6.0 — 2026-12-20
### Added
- Pulse tab: a **Live** switch. Speed and Reach use the last 60 minutes, refreshed every 5 minutes; **Against usual** shows which roads are slower or faster than at this hour on a typical day
- Pulse tab, Live: Bengaluru Traffic Police's current alerts on the map

## v0.5.1 — 2026-12-20
### Added
- Live and Pulse tabs: the map now reaches 30 km from the centre, past the airport, so Live shows about 500 more buses
- Place names in the Live tab
- `src/pipeline/build_outskirts.py` builds the roads and lakes around the city
### Fixed
- After an update, a reload could still show an old Live or Pulse tab

## v0.5.0 — 2026-12-20
### Added
- **Pulse tab:** Bengaluru's bus speeds, reach and traffic jams by hour, from measured history, on the game's own map
- `src/pipeline/bus_pulse.py` fetches that history into a git-ignored file
- Live tab: click a bus to highlight its route, with the part still to come standing out
### Fixed
- Live tab: buses no longer cut across bends and blocks; they stay on the road between two real positions

## v0.4.1 — 2026-12-19
### Added
- A noncommercial, share-back licence for the code, and `DATA_LICENSES.md` with the source and licence of every data file
- "Not affiliated with BMTC" in the README and the Live tab
### Changed
- Census figures moved out of `bengaluru.json` into `population.json`, because their licences differ. The game plays exactly the same

## v0.4.0 — 2026-12-19
### Added
- **Live tab:** Bengaluru's real BMTC buses on the game's map, from an open feed, gliding along the roads 2 to 3 minutes behind
- Click a bus for its route, speed, type and the age of its position; type a route number to see only that route
- Stats for nerds: buses on a trip, typical speed, standing still, nose-to-tail buses, busiest routes, age of the data, feed health
- `src/pipeline/bmtc_routes.py` looks up real route numbers without downloading the whole 60 MB file

## v0.3.1 — 2026-12-19
### Changed
- The network now spreads across the open map: many new stops appear 1.2-2.8 km beyond its edge
- Stops keep coming after the 60th, one every 20 s, up to 100
- Slightly fewer commuters per stop, to make up for longer lines
### Fixed
- New stops were only picked from the 120 places nearest the start, so most of the city stayed empty
- Moving a stop needed a hidden "hold still first" step. Now just drag a stop and let go inside its 200 m circle; holding first still works and zooms in
- Stops can be moved even when no line or bus is free
- Letting go where nothing can happen now says why

## v0.3.0 — 2026-12-19
### Added
- Pull the middle of a line onto a stop to add it, or onto a stop already on the line to take it off
- Pull a line onto a road to make buses use that road, with a live preview; click the white dot to undo
- Hold a stop, then drag it up to 200 m to a nearby road (the view zooms in and time stops while you carry it)
- Zoom with scroll, pinch, the side buttons or + − 0; drag the empty map to move around
- Red arrows at the screen edge for overcrowded stops you can't see; tap one to go there
### Changed
- The start sheet scrolls on short screens

## v0.2.0 — 2026-12-19
### Added
- Real Bengaluru map from OpenStreetMap (roads, lakes, parks), drawn as vectors
- Stops are real named places: neighbourhoods, offices/tech parks, malls, schools, colleges, hospitals
- Lines follow roads (A* on the road graph); buses drive the actual path
- Time-of-day gravity model for commuters; day clock with morning/evening rush
- Random start neighbourhood; the playable area grows each day
- Busy homes are the populated ones: commuters scaled by 2011 census residents within 900 m
- Python pipeline `src/pipeline/build_city.py` with Overpass retry + mirrors
### Changed
- Gentler difficulty: one free bus every morning, slower new stops, lower demand growth; up to 60 stops
- Overlapping place names are hidden until you point at the stop
### Fixed
- Starts near the edge of the map data no longer open up into empty land
- Phone layout: credits no longer cover the bottom bar
- Long detours: useful small streets added, and stops join the road at the nearest point instead of the nearest junction
### Removed
- River and bridge tokens

## v0.1.0 — 2026-12-18
### Added
- Endless bus-network game in a single HTML file
- Line drawing, extending, undo, loops, delete; add spare buses to lines
- Passenger routing with transfers
- Overflow ring and game over, score + best score (localStorage)
- Pause, 2x speed, weekly upgrades, synthesized sounds, river + bridge tokens
