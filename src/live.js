'use strict';
/*
 * The Live tab: Bengaluru's real BMTC buses on the game's map, plus "stats for nerds".
 *
 * Loaded by index.html the first time the tab is opened, and uses its map, camera and
 * helpers (W2S, BOUNDS, cam, clamp, hyp, $). The game never depends on this file.
 *
 * Data: reclaim.city's open GTFS-Realtime feed (unofficial). Rules kept here:
 *   - a bus is drawn at its newest reported position, never at a guessed one
 *   - the age of the data is always on screen
 *   - everything from the feed is escaped before it goes into the page
 */
const FEED = 'https://maps.reclaim.city/bengaluru/rt/';
const LIVE_CFG = {
  every: 30, retryMax: 240,       // seconds between requests (the feed asks for 15-30 s); longest wait after failures
  slide: 2.5,                     // seconds a bus takes to slide to its new position
  fresh: 5, old: 15,              // minutes: fully coloured up to `fresh`, faint after `old`
  stopped: 4,                     // minutes without a new feed before we say it has stopped
  still: 30, bunch: 200,          // metres: "standing still" and "nose to tail"
  maxKmh: 90,                     // faster than this between two positions is a GPS jump
};

/** Build the Live tab. Returns the few things index.html needs. */
function makeLive() {
  const buses = new Map();        // bus id -> bus, as of the newest feed
  let routes = {};                // route id -> [number, ends]
  let shown = null;               // Set of route ids to show, or null for all
  let oneRoute = false;           // true when `shown` is a single route number, so labels would only repeat it
  let picked = null;              // id of the clicked bus
  let timer = 0, clock = 0, ctl = null, isOpen = false;
  const feed = { time: 0, asked: 0, ok: 0, failed: 0, inRow: 0, bytes: 0, rates: [] };

  const R = Math.max(BOUNDS.x1, -BOUNDS.x0, BOUNDS.y1, -BOUNDS.y0);
  // On wide screens the panel covers the left side, so aim a little to the west: the city then sits beside it.
  const panel = () => VW > 640 ? Math.max(0, Math.min(300, VW - (VH - 150))) / 2 / (Math.min(VW, VH - 150) / (2 * R * 1.06)) : 0;
  const area = { get centre() { return { x: -panel(), y: 0 }; }, reveal: R, revealShown: R, zoomed: false };
  const onMap = b => b.x >= BOUNDS.x0 && b.x <= BOUNDS.x1 && b.y >= BOUNDS.y0 && b.y <= BOUNDS.y1;

  const [LON0, LAT0] = DATA.origin, M_LAT = 110574, M_LON = 111320 * Math.cos(LAT0 * Math.PI / 180);   // as in build_city.py
  const nowS = () => Date.now() / 1000;
  const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const median = a => a.length ? a.sort((x, y) => x - y)[a.length >> 1] : 0;
  const pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '–';
  const num = n => n.toLocaleString('en-IN');
  const ist = t => new Date(t * 1000).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
  const ageText = s => s < 90 ? `${Math.max(0, Math.round(s))} s` : `${Math.round(s / 60)} min`;
  const routeNo = b => routes[b.route]?.[0] ?? null;
  const plain = v => v.toUpperCase().replace(/[^A-Z0-9]/g, '');   // "500-d" and "500D" are the same route

  // ---------- Reading the feed ----------
  /** Fetch one JSON file and count its size. */
  async function get(url, signal) {
    const r = await fetch(url, { signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const text = await r.text();
    // The size sent over the network is not always given; these files shrink about 6x when compressed.
    feed.bytes += +r.headers.get('content-length') || text.length / 6;
    return JSON.parse(text);
  }

  /** Ask for the newest positions, then plan the next request. */
  async function poll() {
    clearTimeout(timer);
    if (!isOpen || document.hidden) return;
    const mine = ctl = new AbortController(), limit = setTimeout(() => mine.abort(), 25000);
    feed.asked = nowS();
    try {
      const [pos, info] = await Promise.all([
        get(FEED + 'vehicle_positions.json', mine.signal),
        get(FEED + 'vehicles_info.json', mine.signal).catch(() => null),   // extras: the map works without them
      ]);
      if (!isOpen || mine !== ctl) return;
      take(pos, info && info.v);
      feed.ok++; feed.inRow = 0;
    } catch (err) {
      if (!isOpen || mine !== ctl) return;
      feed.failed++; feed.inRow++;
    } finally { clearTimeout(limit); }
    ctl = null;
    renderStats(); renderStatus();
    timer = setTimeout(poll, 1000 * Math.min(LIVE_CFG.retryMax, LIVE_CFG.every * 2 ** Math.min(3, feed.inRow)));
  }

  /** Ask again as soon as it is fair to: quick tab switching must not flood the feed. */
  function resume() {
    if (ctl) return;
    clearTimeout(timer);
    timer = setTimeout(poll, 1000 * Math.max(0, LIVE_CFG.every - (nowS() - feed.asked)));
  }

  /** Merge a new feed into what is on the map. */
  function take(pos, info) {
    const list = pos.entity, time = +pos.header?.timestamp;
    if (!Array.isArray(list) || !time) throw new Error('unexpected feed');
    if (time < feed.time) return;                                  // an older copy from a cache
    const seen = new Set(), t = performance.now() / 1000, first = !buses.size;
    let fresh = 0;
    for (const e of list) {
      const v = e.vehicle, p = v?.position;
      if (!p || !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) continue;
      const x = (p.longitude - LON0) * M_LON, y = (LAT0 - p.latitude) * M_LAT, at = +v.timestamp || time;
      const extra = info?.[e.id];
      let b = buses.get(e.id);
      if (!b) { buses.set(e.id, b = { id: e.id, x, y, at, fromX: x, fromY: y, slideAt: -9, kmh: null, moved: null }); fresh++; }
      else if (at > b.at) {
        const gap = at - b.at, metres = hyp(x, y, b.x, b.y), kmh = metres / gap * 3.6;
        if (gap >= 20 && gap <= 300 && kmh <= LIVE_CFG.maxKmh) { b.kmh = kmh; b.moved = metres; } else b.kmh = b.moved = null;
        const s = spot(b, t), jump = hyp(x, y, s.x, s.y) > 3000;   // far jumps are GPS repairs: don't fly across the city
        b.fromX = jump ? x : s.x; b.fromY = jump ? y : s.y; b.slideAt = t;
        b.x = x; b.y = y; b.at = at; fresh++;
      }
      b.bearing = (p.bearing ?? 0) * Math.PI / 180;
      b.onTrip = !!v.trip;
      if (extra) { b.way = extra.working || ''; b.status = extra.status; b.service = extra.service; b.ac = extra.ac; }
      b.route = v.trip?.routeId || (b.way || '').split('~')[0];
      seen.add(e.id);
    }
    for (const id of buses.keys()) if (!seen.has(id)) buses.delete(id);
    if (!first && time > feed.time) { feed.rates.push([fresh, time - feed.time]); if (feed.rates.length > 6) feed.rates.shift(); }
    feed.time = time;
  }

  /** Where a bus is drawn right now: sliding from its last position to its newest one. */
  function spot(b, t) {
    const k = clamp((t - b.slideAt) / LIVE_CFG.slide, 0, 1), e = k * (2 - k);
    return { x: b.fromX + (b.x - b.fromX) * e, y: b.fromY + (b.y - b.fromY) * e };
  }

  // ---------- Map ----------
  const visible = b => onMap(b) && (!shown || shown.has(b.route));   // beyond our map there are no roads to show them on
  const sizeNow = () => clamp(4 + Math.log2(cam.s / 0.02) * 1.6, 2.8, 13) * (shown ? 1.25 : 1);

  /** False while nothing on the map has changed, so a still map costs almost no battery. Redraws once a second anyway. */
  let drawnAt = -9, busyUntil = 0, look = '';
  function needsDraw() {
    const t = performance.now() / 1000;
    const now = [cam.s, cam.cx, cam.cy, camT.s, VW, VH, dpr, picked, shown && shown.size, feed.time, $('lvFind').value].join();
    if (now !== look) { look = now; busyUntil = t + LIVE_CFG.slide + 0.5; }     // also long enough for buses to finish sliding
    if (t > busyUntil && t - drawnAt < 1) return false;
    drawnAt = t;
    return true;
  }

  /** Arrows for buses on a trip, dots for waiting ones; faint when the position is old. */
  function draw(g) {
    const t = performance.now() / 1000, now = nowS(), z = sizeNow(), groups = new Map(), labels = [];
    for (const b of buses.values()) {
      if (!visible(b)) continue;
      const s = spot(b, t), [x, y] = W2S(s.x, s.y);
      if (x < -20 || y < -20 || x > VW + 20 || y > VH + 20) continue;
      const age = (now - b.at) / 60, fade = age <= LIVE_CFG.fresh ? 1 : age <= LIVE_CFG.old ? 0.5 : 0.22;
      const key = `${b.onTrip ? 1 : 0}|${fade}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push([x, y, b]);
      if (b.onTrip) labels.push([x, y, b]);
    }
    g.lineJoin = 'round';
    for (const [key, list] of [...groups].sort((a, b) => a[0] < b[0] ? -1 : 1)) {   // waiting below moving, old below fresh
      const [trip, fade] = key.split('|').map(Number);
      g.beginPath();
      for (const [x, y, b] of list) {
        if (trip) {
          const s = Math.sin(b.bearing), c = -Math.cos(b.bearing);                  // bearing: clockwise from north
          g.moveTo(x + s * z, y + c * z);
          g.lineTo(x - s * z * 0.7 - c * z * 0.62, y - c * z * 0.7 + s * z * 0.62);
          g.lineTo(x - s * z * 0.7 + c * z * 0.62, y - c * z * 0.7 - s * z * 0.62);
          g.closePath();
        } else { const r = Math.max(1.6, z * 0.36); g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2); }
      }
      g.globalAlpha = fade;
      if (z > 5.5) { g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); }
      g.fillStyle = trip ? '#1a5fc4' : '#6e6e73'; g.fill();
    }
    g.globalAlpha = 1;
    if (labels.length <= 90 && !oneRoute) {
      g.font = '600 11px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
      g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.92)'; g.fillStyle = '#1d1d1f';
      const used = [];
      for (const [x, y, b] of labels) {
        const no = routeNo(b), w = no ? g.measureText(no).width : 0;
        if (!no || used.some(u => Math.abs(u[0] - x) < (u[2] + w) / 2 + 4 && Math.abs(u[1] - y) < 13)) continue;
        used.push([x, y, w]);
        g.strokeText(no, x, y + z + 2); g.fillText(no, x, y + z + 2);
      }
    }
    const b = picked && buses.get(picked);
    if (b) {
      const s = spot(b, t), [x, y] = W2S(s.x, s.y);
      g.beginPath(); g.arc(x, y, z + 6, 0, Math.PI * 2); g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke();
      g.lineWidth = 2.5; g.strokeStyle = '#1d1d1f'; g.stroke();
    }
  }

  /** The bus under a screen point, or null. */
  function busAt(p) {
    const t = performance.now() / 1000; let best = null, d = sizeNow() + 7;
    for (const b of buses.values()) {
      if (!visible(b)) continue;
      const s = spot(b, t), [x, y] = W2S(s.x, s.y), h = hyp(x, y, p.x, p.y);
      if (h < d) { d = h; best = b; }
    }
    return best;
  }
  function pick(p) { picked = busAt(p)?.id ?? null; renderPick(); }

  // ---------- Panel ----------
  $('live').innerHTML = `<div class="head" id="lvHead">Finding buses…</div><div class="sub" id="lvSub"></div>
    <input id="lvFind" type="search" placeholder="Show one route, e.g. 500-D" autocomplete="off" spellcheck="false" style="margin-top:8px" aria-label="Show one route">
    <div class="sub" id="lvFound"></div><div id="lvPick"></div>
    <details id="lvMore"><summary>Stats for nerds</summary><div id="lvStats"></div></details>`;
  $('lvMore').open = innerWidth > 640;

  /** Headline: how many buses and how old the data is, or what went wrong. */
  function renderStatus() {
    const now = nowS(), all = [...buses.values()], late = now - feed.time;
    if (!all.length) {
      $('lvHead').textContent = feed.inRow ? "Can't reach the live feed" : 'Finding buses…';
      $('lvSub').textContent = feed.inRow ? 'Trying again soon. The game still works.' : '';
      return;
    }
    $('lvHead').textContent = `${num(all.filter(onMap).length)} real buses on the map`;
    const sub = $('lvSub'), warn = feed.inRow > 1 || late > LIVE_CFG.stopped * 60;
    sub.classList.toggle('warn', warn);
    sub.innerHTML = warn ? `⚠️ ${feed.inRow > 1 ? "Can't reach the feed" : 'The feed has stopped'}. Positions are from ${ist(feed.time)}.`
      : `Typical position is ${ageText(median(all.map(b => now - b.at)))} old<br>▲ on a trip · ● waiting · faint: old position`;
  }

  /** Details of the clicked bus. */
  function renderPick() {
    const el = $('lvPick'), b = picked && buses.get(picked);
    if (!b) { el.innerHTML = picked ? '<div class="pick">This bus has stopped reporting.</div>' : ''; return; }
    const r = routes[b.route], only = r && plain($('lvFind').value) === plain(r[0]);
    const state = b.onTrip ? (b.kmh === null ? 'On a trip' : b.moved < LIVE_CFG.still ? 'On a trip, standing still' : `On a trip, about ${Math.round(b.kmh)} km/h`)
      : b.status === 'waiting_for_next_trip' ? 'Waiting for its next trip' : 'Not on a trip';
    el.innerHTML = `<div class="pick"><b>${esc(r ? r[0] : 'Route not known')}</b><br>${r ? esc(r[1]) + '<br>' : ''}
      ${state}<br>${esc(b.service || 'Type not given')}${b.ac && !/AC/.test(b.service || '') ? ' · AC' : ''} · ${esc(b.id)}<br>
      Position is ${ageText(nowS() - b.at)} old${r ? `<br><button data-route="${esc(r[0])}" style="margin-top:6px">${only ? 'Show all routes' : `Show only ${esc(r[0])}`}</button>` : ''}</div>`;
  }

  /** Buses of one route and direction within 200 m of each other. Pairs where both stand still are likely parked, so they don't count. */
  function bunched(list, now) {
    const groups = new Map(), hit = new Map();
    for (const b of list) if (b.way && b.moved !== null && now - b.at < LIVE_CFG.fresh * 60) (groups.get(b.way) ?? groups.set(b.way, []).get(b.way)).push(b);
    for (const g of groups.values()) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const a = g[i], b = g[j];
      if (Math.abs(a.at - b.at) <= 60 && hyp(a.x, a.y, b.x, b.y) <= LIVE_CFG.bunch && (a.moved >= LIVE_CFG.still || b.moved >= LIVE_CFG.still)) { hit.set(a.id, a); hit.set(b.id, b); }
    }
    return [...hit.values()];
  }
  const countBy = (list, keyOf) => {
    const c = new Map();
    for (const b of list) { const k = keyOf(b); if (k) c.set(k, (c.get(k) || 0) + 1); }
    return [...c].sort((a, b) => b[1] - a[1]);
  };
  const tile = (value, label, tip) => `<div class="tile" title="${esc(tip)}"><b>${value}</b>${label}</div>`;
  const bar = (n, max) => `<span><i style="width:${Math.max(1, 100 * n / max)}%"></i></span><em>${num(n)}</em>`;

  /** Stats for nerds: recalculated after every request. */
  function renderStats() {
    renderPick();
    const all = [...buses.values()], now = nowS();
    if (!all.length) { $('lvStats').innerHTML = ''; return; }
    const trip = all.filter(b => b.onTrip), timed = trip.filter(b => b.kmh !== null && now - b.at < LIVE_CFG.fresh * 60);
    const moving = timed.filter(b => b.moved >= LIVE_CFG.still), bun = bunched(trip, now), ready = timed.length >= 200;
    const top = countBy(trip, routeNo).slice(0, 10), worst = countBy(bun, routeNo).slice(0, 3);
    const bins = [[1, '< 1 min'], [2, '1–2 min'], [3, '2–3 min'], [5, '3–5 min'], [15, '5–15 min'], [Infinity, '> 15 min']].map(([to, name]) => ({ to, name, n: 0 }));
    for (const b of all) bins.find(x => (now - b.at) / 60 < x.to).n++;
    const most = Math.max(...bins.map(x => x.n)), wait = '<small>measuring…</small>';
    const perMin = feed.rates.length ? Math.round(60 * feed.rates.reduce((a, r) => a + r[0], 0) / feed.rates.reduce((a, r) => a + r[1], 0)) : null;
    $('lvStats').innerHTML = `<div class="tiles">
      ${tile(num(all.length), 'buses reporting', 'Every bus in the feed, also outside this map')}
      ${tile(num(trip.length), 'on a trip', 'Matched to a trip by the feed')}
      ${tile(ready ? `${Math.round(median(moving.map(b => b.kmh)))} km/h` : wait, 'typical when moving', 'Straight line between two real positions, so the true speed is a little higher')}
      ${tile(ready ? pct(timed.length - moving.length, timed.length) : wait, 'standing still', `On a trip but moved less than ${LIVE_CFG.still} m between two positions: signals, stops, jams`)}
      ${tile(ready ? num(bun.length) : wait, 'nose to tail', `Same route and direction, within ${LIVE_CFG.bunch} m of each other, at least one moving`)}
      ${tile(num(countBy(trip, routeNo).length), 'routes running', 'Different route numbers with a bus on a trip')}</div>
      ${ready && worst.length ? `<div class="facts" style="margin-top:6px">Most bunched: ${worst.map(([no, n]) => `${esc(no)} (${n})`).join(', ')}</div>` : ''}
      <h3>Busiest routes · buses on a trip</h3>
      ${top.map(([no, n]) => `<button class="row" data-route="${esc(no)}" title="Show only ${esc(no)}: ${n} buses"><span>${esc(no)}</span>${bar(n, top[0][1])}</button>`).join('')}
      <h3>How old the positions are · buses</h3>
      ${bins.map(x => `<div class="row" title="${num(x.n)} buses, ${pct(x.n, all.length)}"><span>${x.name}</span>${bar(x.n, most)}</div>`).join('')}
      <h3>The feed</h3><div class="facts">
      Written at ${ist(feed.time)} · asked every ${LIVE_CFG.every} s<br>
      New positions per minute: ${perMin === null ? 'measuring…' : num(perMin)}<br>
      Waiting or parked: ${num(all.length - trip.length)} · outside the map: ${num(all.filter(b => !onMap(b)).length)}<br>
      Route number known: ${pct(all.filter(routeNo).length, all.length)} of buses<br>
      Requests: ${feed.ok} good, ${feed.failed} failed · about ${(feed.bytes / 1e6).toFixed(1)} MB used</div>`;
  }

  /** Show one route (or every route that starts with what was typed). */
  function find(text) {
    const want = plain(text), el = $('lvFound');
    if (!want) { shown = null; oneRoute = false; el.textContent = ''; return; }
    const ids = test => Object.keys(routes).filter(id => test(plain(routes[id][0])));
    let hit = ids(no => no === want);
    const exact = hit.length > 0;
    if (!exact) hit = ids(no => no.startsWith(want));
    shown = new Set(hit); oneRoute = exact;
    const on = [...buses.values()].filter(b => shown.has(b.route)), n = on.length, out = n - on.filter(onMap).length;
    el.textContent = !hit.length ? 'No BMTC route with that number' : `${num(n)} bus${n === 1 ? '' : 'es'} on ${exact ? 'this route' : 'routes starting like this'}, ${num(on.filter(b => b.onTrip).length)} on a trip${out ? `, ${num(out)} outside the map` : ''}`;
    if (picked && !(buses.has(picked) && visible(buses.get(picked)))) { picked = null; renderPick(); }
  }
  $('lvFind').addEventListener('input', e => find(e.target.value));
  $('live').addEventListener('click', e => {
    const btn = e.target.closest('[data-route]');
    if (!btn) return;
    const again = plain($('lvFind').value) === plain(btn.dataset.route);      // a second click shows all routes again
    $('lvFind').value = again ? '' : btn.dataset.route; find($('lvFind').value); renderPick();
  });
  document.addEventListener('visibilitychange', () => { if (isOpen && !document.hidden) resume(); });

  let named = null;               // route names are read once, when first needed
  const loadNames = () => named ??= fetch('data/bmtc_routes.json').then(r => r.json())
    .then(d => { routes = d.routes; if (buses.size) renderStats(); }).catch(() => { named = null; });

  return {
    area, needsDraw, draw, busAt, pick,
    open() {
      isOpen = true; loadNames(); renderStatus(); clearInterval(clock);
      clock = setInterval(() => { renderStatus(); if ($('lvFind').value) find($('lvFind').value); }, 1000);
      resume();
    },
    close() { isOpen = false; clearTimeout(timer); clearInterval(clock); if (ctl) { ctl.abort(); ctl = null; feed.asked = 0; } },
    state: { buses, feed, get shown() { return shown; }, get picked() { return picked; } },   // for checking from the console
  };
}
