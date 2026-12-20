# Lessons

- **Settle the licence before the first public push.** MIT was chosen as a default and went public before its main effect, that anyone may sell the code, was discussed. A licence can't be taken back from people who already have a copy, so it took a rewrite of the history and a new repo.

- **Ask for the next frame first.** The drawing loop asked for its next frame on its last line, so a single error anywhere in it froze the page for good. One missing number in a live answer was enough.
- **Treat outside data as optional, piece by piece.** Three answers were fetched together, so a failure in the least important one (police alerts) hid the other two. Now only the speeds are required.
- **Test with broken data, not only with no data.** Offline and "server error" already worked; a single empty record, a wrong clock and a damaged file did not.

- **Don't mix number precisions in a comparison.** Route times were calculated in full precision but stored in half, so a time could look better than its own stored copy. The search kept "improving" for ever and froze the page. Store a value as precisely as you compare it.

- **Correct data can still look broken.** The first Live tab was as fresh as possible, but stood still 93% of the time, so it seemed frozen. Watch a live view for a full minute as a user would, and always show when the next update is due.

- **A shortcut can quietly become a rule.** `slice(0, 120)` was meant to save time, but the list was sorted nearest first, so far places were never picked. When cutting a list short, check what its order leaves out.

- **A gesture nobody can see doesn't exist.** Moving a stop needed a hold that only the start screen mentioned. The first player just dragged it and got a line instead. My tests passed because they knew the trick. Make the obvious gesture work, and show what letting go will do.

- **A reload does not always load new code.** The browser reused an old `live.js` next to a new `index.html`. Files loaded later (tabs, data) are now fetched with `no-cache`, so the browser asks the server first.

- **"The last 60 minutes" belong to the hour before, not the hour on the clock.** Live speeds at 11:05 were first compared with a typical 11 am. Before comparing two numbers, check that both cover the same time.

- **Check what is drawn, not only the path behind it.** The road finder passed its accuracy test, yet buses still cut corners: when a new position arrived mid-glide, the next glide started from a half-finished place. Replaying recorded feeds through the real drawing code showed it.

- **Seeded tests must not share random numbers with sound or visuals.** Two identical builds gave different simulated games because the delivery beep drew a random pitch based on real time. With the sound off, 100 games matched exactly.

- **Look at the late game, not just the numbers.** Simulated games passed while day 8 showed half a circle of empty land and unreadable labels. Take a screenshot of the hardest state before a release.

- **Check a stand-in measure against the real thing.** Residential land from OpenStreetMap stood in for population, but its correlation with census numbers was −0.22: the dense core is barely tagged as residential, so crowded areas looked empty.
- **Changing one weight can move difficulty by accident.** Census weights first raised homes' share of trips from 26% to 34%. Compare old and new on the same seeds before committing.

- **Measure before choosing the fix.** The planned detour fix (add `unclassified` roads) would have added only 1,203 segments; the missing streets were `residential` (227k). Counting road types first avoided a fix that does almost nothing.
- **`conda run` drops piped stdin by default**, so `conda run python - <<EOF` silently runs nothing. Put the script in a file, or call the env's python directly.

- **Hidden browser tab ≠ frozen game bug.** The game auto-pauses when the tab is hidden (and browsers throttle animation frames there). When testing in a background pane, step the simulation directly instead of trusting real-time numbers.
- **Public Overpass is often at capacity (502).** First run of the pipeline died on it. Fix: retry with exponential backoff and rotate mirrors (`with_retry` in `build_city.py`); osmnx caches responses in `.osm_cache/`, so reruns are fast once a query succeeds.
