# Progress

## 2026-12-18 — session 1
**Done:** interview, plan, full game (core + all four extras), docs, playtested by scripted simulation (transfers, weekly rewards, game over all work; a passive 2-line game lasts ~3 min).

**Where we stopped:** code is on branch `feature/core-game`, not merged.

**Next steps:**
1. Play a few rounds and note anything that feels too easy, too hard or confusing.
2. Merge `feature/core-game` → `develop` → `main`, tag v0.1.0 (needs your OK).
3. Pick one BACKLOG item if you want a v0.2.

## 2026-12-18/19 — session 1, part 2 (v0.2 real Bengaluru)
**Done:** tagged v0.1.0 locally. Built the OSM pipeline (2,032 real places, 12.9k road segments, 449 start areas, 1.0 MB JSON). Rewrote the game: real map, random start, daily growth, road-following lines, gravity-model commuters. Scripted test: lines route on roads, map grows days 1→3, game over works.

**Where we stopped:** branch `feature/real-bengaluru`, committed, not merged.

**Known issue:** only tertiary-and-up roads, so some routes take long detours (e.g. 3.6 km by road for 1.4 km straight).

**Next steps:**
1. Play 2–3 rounds in different start areas.
2. Add `unclassified` roads to the pipeline and compare detours vs file size.
3. Census population weights (M4), then tag v0.2.0.

## 2026-12-19 — session 2 (detours)
**Done:** bus routes are much more direct. Trips longer than 2× the straight line fell from 19.4% to 8.2% (every street in Bengaluru would give 7.6%, so the rest is the real city). Anjanapura example: home → school 2.4 km → 1.07 km. Three auto-played games in random areas ran to game over without errors.

**Where we stopped:** branch `feature/real-bengaluru`, committed, not merged.

**Next steps:**
1. Play 2–3 rounds by hand and note what feels too easy, hard or confusing.
2. M4: census 2011 ward population for home weights (needs a file download, ask first).
3. Tune difficulty, then merge and tag v0.2.0.

### Census population (M4, same day)
**Done:** neighbourhoods with more residents now send more commuters (2011 census). The more populated half of homes sends 1.8× the trips of the other half. Overall difficulty is close to before: median auto-played game 182 s vs 190 s over 40 games.

**Where we stopped:** branch `feature/real-bengaluru`, committed, not merged.

**Next steps:**
1. Play 2–3 rounds by hand and note what feels too easy, hard or confusing.
2. Tune difficulty from those notes.
3. Merge and tag v0.2.0.

### v0.2.0 released (same day)
**Done:** tuned difficulty, fixed empty land near the map edge, label clutter and the phone layout. Merged to `develop` and `main`, tagged `v0.2.0` (local only, nothing pushed).

**Not done:** nobody has played a full round by hand; tuning is based on simulated games.

**Next steps:**
1. Play 3 rounds; note what feels boring, unfair or confusing.
2. Pick one BACKLOG item for v0.3 from those notes.
3. Optional: put it on GitHub (choose public or private; check the data licences first if public).

### Line editing (v0.3, same day)
**Done:** add or remove stops mid-line, choose roads, move stops up to 200 m. 100 simulated games match v0.2.0 exactly; ~3,900 random edits ran without errors.

Zoom and pan were added right after, on `feature/zoom-pan` (built on top of `feature/line-editing`).

**Where we stopped:** merged to `develop` and `main`, tagged `v0.3.0` (local only, nothing pushed).

**Next steps:**
1. Play 2–3 rounds and try zooming, pulling lines and moving stops.
2. Pick one BACKLOG item for v0.4 from those notes.

### First playtest (v0.3.1, same day)
**Found:** stops couldn't be moved by dragging, because the hold step was hidden. Fixed on `fix/move-stop-drag`, not merged.

**Next steps:**
1. Carry on with the playtest and collect notes.
2. Merge and tag v0.3.1 once the fix feels right.

**Auto-played for a high score:** best of 10 fresh games 3,850 (day 20, stopped by a time limit). Showed that the game gets easier after about day 10; see `BACKLOG.md`.

### Spread-out network (v0.3.1, same day)
**Done:** stops now spread across the open map (`feature/spread-stops`, built on `fix/move-stop-drag`). Merged to `develop` and `main`, tagged `v0.3.1` (local only, nothing pushed).

**Next steps:**
1. Play 2 rounds: does the spread feel good, and is week one still fair?
2. Pick one BACKLOG item for v0.4 from those notes.

### Live tab (v0.4.0, same day)
**Done:** Live tab with real BMTC buses and stats for nerds, from `feature/live-tab`. Merged to `develop` and `main`, tagged `v0.4.0` (local only, nothing pushed).

**Checked:** 10 minutes on the live feed (20 of 20 requests fine, no errors); bus counts equal the raw feed; nose-to-tail count equals a separate brute-force count; feed down, garbage, stopped and hostile text handled; the game came back exactly as it was left; 122 simulated games identical to v0.3.1.

**Not checked:** a real phone (only a phone-sized window), rush hour on a weekday, and late night with few buses.

**Then:** buses looked frozen between updates, so they now glide along the roads, with a countdown to the next update and a faster retry.

**Next steps:**
1. Open the Live tab and look up a route you know. Does it match what you expect?
2. Play 2 rounds of the game (still open from v0.3.1), then pick one BACKLOG item for the next milestone.

### Ready to publish (v0.4.1, same day)
**Done:** licence, data credits, separate census file and a "not affiliated" note, from `chore/open-source-ready`. Merged to `develop` and `main`, tagged `v0.4.1` (local only, nothing published).

**Next steps:**
1. Create an empty **public** repo on github.com/new. Suggested name: `rush-hour-routes-bengaluru`.
2. Push `main`, `develop` and the tags. This Mac may need a GitHub sign-in first.
3. Play 2 rounds of the game: are the spread-out stops fun or a chore?

**Note:** all commits were rewritten to use GitHub's noreply address, so commit IDs from before this point no longer exist. Files, dates and messages are unchanged.

## 2026-12-19 — bus pulse
**Done:** `src/pulse.html` shows the city's bus speeds by hour, how far 45 minutes takes you, and jams across the week. The reach numbers match a second calculation written separately.

**Where we stopped:** merged into `develop`. Not in `main` and not tagged.

**Good to know:** speeds are one 7-day window that ended 19 Dec 2026. Run `bus_pulse.py` again for a newer week; it replaces the old file.

**Next steps:**
1. Publish on GitHub (steps in TODO.md).
2. Release bus pulse to `main` with a version tag, alone or with the next milestone.

## 2026-12-20 — Pulse becomes a tab
**Done:** the bus pulse is now a tab next to Game and Live, in the same light style and on the same map. `pulse.html` became `pulse.js`. The game pauses while it is open, and its rules are unchanged.

**Where we stopped:** branch `feature/pulse-tab`, committed, not merged.

**Next steps:**
1. Try it, then merge into `develop`.
2. Publish on GitHub (steps in TODO.md).

## 2026-12-20 — Live buses stay on the road
**Done:** buses in the Live tab no longer cut across bends. Checked by replaying 11 recorded feeds through the old and new code.

**Where we stopped:** the Pulse tab and this fix are merged into `develop`. `main` is still v0.4.1.

**Next steps:**
1. Release `develop` to `main` as v0.5.0.
2. Publish on GitHub (steps in TODO.md).

## 2026-12-20 — Route of a clicked bus
**Done:** clicking a live bus highlights its official route. The path file comes from the same BMTC timetable as the route numbers.

**Where we stopped:** released as v0.5.0 on `main` (local, nothing pushed).

**Next steps:**
1. Publish on GitHub (steps in TODO.md).
2. Choose the next milestone from BACKLOG.md.

## 2026-12-20 — Live map reaches the airport
**Done:** Live and Pulse now share a wider map, 30 km from the centre. The game's own map is unchanged.

**Where we stopped:** released as v0.5.1 on `main` (local, nothing pushed).

**Next steps:**
1. Publish on GitHub (steps in TODO.md).
2. Choose the next milestone from BACKLOG.md.

## 2026-12-20 — Pulse shows live data
**Done:** a Typical / Live switch in Pulse: live speeds, a comparison with the usual day, live Reach, and police alerts. The source has no bus speeds by date, so there is no date picker (see BACKLOG.md).

**Where we stopped:** released as v0.6.0 on `main` (local, nothing pushed).

**Next steps:**
1. Publish on GitHub (steps in TODO.md).
2. Choose the next milestone from BACKLOG.md.

## 2026-12-20 — Typical speeds from a rolling window
**Done:** Pulse saves one 7-day copy a week in the browser and shows the median of the last 8 weeks. The first copy is 12-19 Dec; the next is due from 26 Dec.

**Where we stopped:** released as v0.7.0 on `main` (local, nothing pushed).

**Next steps:**
1. Open Pulse on or after 26 Dec and check that it says "2 of 8 weeks".
2. Publish on GitHub (steps in TODO.md).
3. Choose the next milestone from BACKLOG.md.

## 2026-12-20: stress test
**Done:** tested the game, Live and Pulse for production. More than 150 simulated games (the longest reached day 25) with random drawing, deleting, zooming, pinching and resizing: no lost buses or commuters, no broken lines, no crash. Broken data, blocked storage, tiny windows and keyboard use did break things; all of that is fixed and tested again (see CHANGELOG, Unreleased). Memory stays flat over 150 rounds of tab switching, and a day 13 game with 70 stops draws every frame within 16 ms.

**Not tested:** Safari, Firefox, a real phone, and many visitors at once.

**Where we stopped:** released as v0.7.1 (local).

**Next steps:**
1. Before going public: the "Before a public site" list in BACKLOG.
2. On or after 26 Dec: check that Pulse says "2 of 8 weeks".

### Play in Pulse Live (same day)
**Done:** Play, the arrow keys and the timeline no longer switch Live to Typical. Today's earlier hours can't be shown yet: the source only gives the last 60 minutes, so they have to be saved as they happen.

**Where we stopped:** released as v0.7.2 (local).

**Next steps:**
1. Ask reclaim.city before the hourly job is built (see BACKLOG).

### On GitHub (same day)
**Done:** README with screenshots and a clone step. `main`, `develop` and all 12 version tags are public at https://github.com/revanthsaie/bengaluruPublicTransportRush.

### New licence (same day)
**Done:** the code moved from MIT to its own licence ([LICENSE](../LICENSE)): no commercial use, the same licence for anything that includes it, and changes offered back here. The repo had been public under MIT for a short time, so the history from v0.4.1 on was rewritten to carry the new licence, and the GitHub repo was recreated. A copy someone took in that time stays under MIT.

**Note:** commit IDs from v0.4.1 on changed. Dates, authors and titles did not. No lawyer has checked the licence.

### Checked the data terms (same day)
**Done:** read every term reclaim.city, BMTC and Bengaluru Traffic Police publish and compared them with the code. The table is in [DATA_LICENSES.md](../DATA_LICENSES.md). Request limits were already kept. Fixed: credit links, script names, and where the route file is downloaded from.

**Open:** no licence is stated for live positions and bus speeds. An issue for reclaim.city is drafted, and the user posts it. The hourly job and a public site wait for the answer.

### reclaim.city replied (2026-12-22)
**Done:** recorded their [answer](https://github.com/reclaimchennai/India_GTFS/issues/6#issuecomment-7940597797) in DATA_LICENSES.md and changed the Pulse credit to name the speeds' licence (CC BY 4.0) and the police.

**Next:** finish v0.8 (vs BMTC). Then the hourly speed recording, which is now allowed. Before a public site, ask BMTC and the police.
