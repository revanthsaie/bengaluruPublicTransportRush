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
- **Pulse Live: play today from 12 am to now** (chosen 2026-12-20: an hourly job on GitHub). Needs, in this order:
  1. The public GitHub repo (done 2026-12-20)
  2. A yes from reclaim.city (done 2026-12-22, [reply](https://github.com/reclaimchennai/India_GTFS/issues/6#issuecomment-7940597797)): speeds under CC BY 4.0, saved hourly with credit. Leave live positions and police alerts out of the copies
  3. The job: save the last 60 minutes once an hour. GitHub may delay or drop scheduled runs, most often at the start of an hour, and stops them after 60 days without activity in the repo ([GitHub docs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)), so run it off the hour
  4. Play in Live: replay the saved hours and mark missing ones as "not recorded"
- **Before a public site:**
  - Ask BMTC about the live positions and Bengaluru Traffic Police about their alerts and jam checks. reclaim.city agreed on 2026-12-22, and asks for caching on our side if the site gets busy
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
