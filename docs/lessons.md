# Lessons

- **Hidden browser tab ≠ frozen game bug.** The game auto-pauses when the tab is hidden (and browsers throttle animation frames there). When testing in a background pane, step the simulation directly instead of trusting real-time numbers.
- **Public Overpass is often at capacity (502).** First run of the pipeline died on it. Fix: retry with exponential backoff and rotate mirrors (`with_retry` in `build_city.py`); osmnx caches responses in `.osm_cache/`, so reruns are fast once a query succeeds.
