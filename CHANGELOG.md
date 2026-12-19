# Changelog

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
