# Backlog

Parked ideas. Not built until the current milestone is done.

- Late-game balance: since stops spread out, a planning auto-player loses around day 9-13 in 4 of 5 games (before: 1 of the same 5 by day 20). Check by hand whether that feels right
- Trams / trains with different speed and capacity
- Line looks double-width where it goes out and back on the same road (visual only)
- On a touch screen, hidden place names can't be shown by pointing
- Newer population than 2011 (outer areas like Whitefield have boomed since)
- Live tab: glide each bus along its official route path instead of the best-fitting roads (more exact, but needs the 3.9 MB path file from the start)
- Live tab: late or on time per route (the feed has delays, but the timetable behind them is known to be inaccurate)
- Live tab: record a day of positions to find the worst bunching and slowest roads (a small streaming project)
- Game difficulty from real speeds: use live km/h per road at the same hour
- **Before a public site:**
  - Ask BMTC and reclaim.city about the live feed. Every visitor's browser asks their small server directly
  - Decide how Pulse gets its history: `pulse.json` is git-ignored, so a public copy shows "No bus history yet" with a developer's instruction
  - Host it on a static host that compresses files (`python -m http.server` is for this Mac only). First load: 1.7 MB, about 0.7 MB compressed
  - Try it in Safari and Firefox, and on a real iPhone and Android phone. So far only Chromium was tested
- Tall windows 641 to about 1,000 px wide (tablets upright): the Live and Pulse panels cover the west of the city. Aim the map beside or below the panel
- Faster background redraw when zoomed far out (~86 ms per redraw at day 12, only while the map is growing)
- Namma Metro lines as a fixed backbone (BMRCL open data)
- Real BMTC stops as the only legal stop spots (Vonter bmtc-gtfs)
- More cities (same pipeline, different bbox)
- Rush-hour peaks (morning to offices, evening to homes)
- Share score / daily seeded map
- Wrap as a mobile app (PWA first)
- Pulse tab: pick a past date. Bus speeds need our own hourly recording first (the source only keeps a 7-day typical); past police alerts can already be asked for by date, with few before 25 Nov 2026
