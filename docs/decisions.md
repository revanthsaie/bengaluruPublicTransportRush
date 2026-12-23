# Decisions

| Date | Decision | Why | Rejected |
|---|---|---|---|
| 2026-12-18 | Fun project, Claude writes the code | Finish in one evening | Learning mode |
| 2026-12-18 | Single HTML file, plain JS canvas | No setup, runs on phone browsers | Phaser, pygame, mobile app |
| 2026-12-18 | Line-builder gameplay, original "Rush Hour Routes" design | User's choice from four ideas | Bus driver, dispatcher, commute puzzle |
| 2026-12-18 | Light street-map look | User asked for a modern phone-map style | Neon night, pixel art |
| 2026-12-18 | BFS hop-count routing | Supports transfers, cheap | Time-weighted shortest path |
| 2026-12-18 | Conda env `publictransport` (Python 3.12) only for the local server | One env per project rule | Skipping conda |
| 2026-12-18 | v0.2: real Bengaluru from OpenStreetMap, built by a Python pipeline into one JSON | Real roads/places; vector drawing avoids OSM tile-server limits | Map tiles + Leaflet (tile usage policy, heavier) |
| 2026-12-18 | Only motorway…tertiary roads | Whole street network is too much to draw and route | Residential streets |
| 2026-12-18 | Lines follow roads via A* on the road graph | User: "drawing in the air" felt fake | Straight lines |
| 2026-12-18 | Time-of-day gravity model for commuters | No open origin–destination data for Bengaluru found | Weighted random |
| 2026-12-18 | Dropped river + bridges | No meaningful river in Bengaluru | Lakes as obstacles |
| 2026-12-18 | Merged v0.1 to main locally and tagged v0.1.0 (no PR) | User approved a local checkpoint | GitHub PR (no remote yet) |
| 2026-12-19 | Prune small streets in the pipeline: keep only those on best routes between places ≤3 km apart | 8.2% of trips >2× vs 7.6% with every street, at 1.7 MB | `unclassified` only (1,203 segments, little help); all residential (~230k segments) |
| 2026-12-19 | Home weights from census 2011 wards (suvajit/opendata, CC BY-SA 3.0), areal interpolation over 900 m | Real population; total matches the official figure | OSM residential land (correlation −0.22 with population); OpenCity CSV (site blocks scripts, no boundaries) |
| 2026-12-19 | Easier curve: 1 free bus per day, slower stops, demand growth 12% → 8% | Decent play ended on day 5, so players saw ~5 km of a 16 km map | Slower map growth (similar length, less city to see) |
| 2026-12-19 | Merged v0.2 to main locally and tagged v0.2.0 (no PR) | No GitHub remote yet, same as v0.1.0 | GitHub PR |
| 2026-12-19 | One "pull the line" gesture for roads and stops; hold to move a stop | No edit mode or extra buttons; works with mouse and touch | Edit mode button; waypoint-by-waypoint drawing (slow in a real-time game) |
| 2026-12-19 | Chosen roads are whole road sections between junctions, not exact points | Guarantees the bus really drives that road, without doubling back to touch a point | Exact waypoints |
| 2026-12-19 | Scrolling always zooms; dragging the empty map pans | One rule for mouse and trackpad | Two-finger scroll pans (a mouse wheel and a trackpad can't be told apart reliably) |
| 2026-12-19 | Dragging a stop moves it if released within 200 m, and draws a line if it reaches another stop | It's what the player tried first; no hidden hold | Hold only (not discoverable); a separate move button |
| 2026-12-19 | New stops step outwards from the network's edge | Spreads over the city but stays connected | Any open place at random (lone stops 10 km away); slower map growth (shows less of the city) |
| 2026-12-19 | Live buses from reclaim.city's open GTFS-Realtime feed | No key, readable from a browser, standard format | BMTC's app servers directly (undocumented, no stated permission); waiting for BMTC's own feed (no date) |
| 2026-12-19 | Draw each bus at its newest real position, with its age shown | Honest and as fresh as possible | Guessing where it is now; a slow glide (adds up to a minute of delay) |
| 2026-12-19 | Live buses glide between their last two real positions (replaces the quick slide) | With the slide the map stood still 93% of the time and looked broken | Keep the slide (1 minute fresher); guess ahead (buses would overshoot and jump back) |
| 2026-12-19 | Own licence for the code: no commercial use, same licence for anything that includes it, changes offered back. Every data file keeps its source's licence, population in its own file | No common licence covers all three terms. Chosen on 2026-12-20 in place of MIT, shortly after the repo went public; the history was rewritten to carry it | MIT (allows commercial use); CC BY-NC-SA 4.0 (can't require sharing back, not meant for software); PolyForm Noncommercial (no same-licence rule) |
| 2026-12-19 | Bus pulse uses reclaim.city's hourly speeds (7-day medians) and police jam checks | The only open measured history found; no raw past GPS is downloadable | Recording the live feed ourselves (days before there is anything to show); IEEE DataPort GPS set (needs an access request) |
| 2026-12-19 | `pulse.json` is git-ignored | The API states no licence for passing the data on | Committing it like the other data files |
| 2026-12-20 | Pulse is a third tab in the game's light style, not its own dark page | User wants one screen and one look; the map, camera and zoom are shared | Separate `pulse.html` (two looks, two copies of the map code); a dark mode for every tab (much more work) |
| 2026-12-20 | A clicked bus shows the official path of its trip, saved as a 3.9 MB file | The live trip id leads straight to it, so it is exact per direction | Drawing only where the bus has been; joining its stops along our roads (a guess) |
| 2026-12-20 | The wider map is a separate file and road graph, used only by the Live and Pulse tabs | Live needs the airport, but more land would change the game's routes and balance | One bigger `bengaluru.json` for everything; only raising the zoom-out limit (buses on empty land) |
| 2026-12-20 | Pulse gets live data, but no date picker | The source keeps no bus speeds by date (a date in the request is ignored), and the user chose not to record them | Recording one snapshot an hour on the user's Mac |
| 2026-12-20 | Today's hours will come from an hourly job on GitHub, once the repo exists. Until then Live shows one hour, without Play | The source only gives the last 60 minutes and the typical day, so today must be saved as it happens. GitHub also covers the nights | An hourly job on the user's Mac (gaps while it sleeps); saving only while the page is open (mostly empty) |
| 2026-12-20 | Typical is the median of up to 8 weekly copies that the page saves in the browser | User wants a longer, rolling window without a background job; the source is fixed at 7 days. A median is not thrown off by one odd week | Weekly job on the Mac (never misses a week, but runs in the background); running the script by hand |
| 2026-12-22 | Bus speeds may be saved and published under CC BY 4.0; positions and police data stay live only | reclaim.city's [reply](https://github.com/reclaimchennai/India_GTFS/issues/6#issuecomment-7940597797): the speeds are its own measurements, the rest belongs to BMTC and the police | Publishing everything (not theirs to license); waiting for BMTC and the police before any recording (the speeds don't need them) |
