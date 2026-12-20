'use strict';
/*
 * The Live tab: Bengaluru's real BMTC buses on the game's map, plus "stats for nerds".
 *
 * Loaded by index.html the first time the tab is opened, and uses its map, camera and
 * helpers (W2S, WIDE, cam, clamp, hyp, $). The game never depends on this file.
 *
 * Data: reclaim.city's open GTFS-Realtime feed (unofficial). Rules kept here:
 *   - a bus travels between its last two real positions, along the roads; never beyond the newest one
 *   - a position within `snap` metres of a road is drawn on that road; one further away is drawn where it is
 *   - the age of the data is always on screen
 *   - a clicked bus shows the official path of its trip, which a diverted bus may not be following
 *   - everything from the feed is escaped before it goes into the page
 */
const FEED = 'https://maps.reclaim.city/bengaluru/rt/';
const LIVE_CFG = {
  every: 30, first: 15,           // seconds between requests (the feed asks for 15-30 s); `first` until buses start moving
  retry: [10, 30, 60, 120, 240],  // seconds to wait after 1, 2, 3... failures in a row
  glide: [40, 90], spare: 8,      // a glide lasts as long as the gap between the two positions, within these limits, plus `spare`
  reveal: 21500,                  // metres shown around the centre at first: as far as the airport
  roadZoom: 0.05,                 // zoomed in closer than this, glides follow the roads (further out you can't tell)
  snap: 45,                       // metres: a position this close to a road is drawn on it
  wide: 150,                      // metres: how far to look for a road when none is that close
  detour: [2.2, 150],             // a road may be this many times the straight line, plus these metres; longer means it is the wrong one
  keepLeft: 3,                    // metres left of the middle of the road, so buses in opposite directions don't overlap
  fresh: 5, old: 15,              // minutes: fully coloured up to `fresh`, faint after `old`
  ahead: 86400,                   // seconds: a feed or position further in the future than this has a broken clock
  stopped: 4,                     // minutes without a new feed before we say it has stopped
  offRoute: 250,                  // metres: further than this from its route, a bus is not following it
  routeColour: '#7c3aed',
  still: 30, bunch: 200,          // metres: "standing still" and "nose to tail"
  maxKmh: 90,                     // faster than this between two positions is a GPS jump
};

/** Build the Live tab. Returns the few things index.html needs. */
function makeLive() {
  const buses = new Map();        // bus id -> bus, as of the newest feed
  let routes = Object.create(null);                // route id -> [number, ends]
  let shown = null;               // Set of route ids to show, or null for all
  let oneRoute = false;           // true when `shown` is a single route number, so labels would only repeat it
  let picked = null;              // id of the clicked bus
  let book = null;                // route paths, read at the first click on a bus: see find_paths in bmtc_routes.py
  let way = null;                 // path of the clicked bus: { key, path, usual }, where `path` is null when BMTC's list has none
  let nextAt = 0;                 // when the next request is due
  let timer = 0, clock = 0, ctl = null, isOpen = false;
  const feed = { time: 0, asked: 0, ok: 0, failed: 0, inRow: 0, bytes: 0, rates: [] };

  const { NX, NY, EDGES, half } = WIDE;                          // the wider map, not the game's
  const R = Math.min(LIVE_CFG.reveal, half);
  // On wide screens the panel covers the left side, so aim a little to the west: the city then sits beside it.
  // On phones it covers the top, so aim north: the city then sits below it.
  const panel = () => VW > 640 ? Math.max(0, Math.min(300, VW - (VH - 150))) / 2 / scaleFor(R) : 0;
  const area = { get centre() { return { x: -panel(), y: VW > 640 ? 0 : -80 / scaleFor(R) }; }, reveal: R, revealShown: R, reach: half, zoomed: false };
  const onMap = b => Math.max(Math.abs(b.x), Math.abs(b.y)) <= half;

  const [LON0, LAT0] = DATA.origin, M_LAT = 110574, M_LON = 111320 * Math.cos(LAT0 * Math.PI / 180);   // as in build_city.py
  const nowS = () => Date.now() / 1000;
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
    nextAt = nowS() + (feed.inRow ? LIVE_CFG.retry[Math.min(feed.inRow, LIVE_CFG.retry.length) - 1] : gliding() ? LIVE_CFG.every : LIVE_CFG.first);
    timer = setTimeout(poll, 1000 * (nextAt - nowS()));
  }
  const gliding = () => feed.rates.some(r => r[0] > 200);          // true once most buses have had a second position

  /** Ask again as soon as it is fair to: quick tab switching must not flood the feed. */
  function resume() {
    if (ctl) return;
    clearTimeout(timer);
    nextAt = Math.max(nowS(), feed.asked + LIVE_CFG.first);
    timer = setTimeout(poll, 1000 * (nextAt - nowS()));
  }

  /** Merge a new feed into what is on the map. */
  function take(pos, info) {
    const list = pos.entity, time = +pos.header?.timestamp;
    // Refuse a time in the far future: every later feed would look older than it and be ignored.
    if (!Array.isArray(list) || !time || time > nowS() + LIVE_CFG.ahead) throw new Error('unexpected feed');
    if (time < feed.time) return;                                  // an older copy from a cache
    const seen = new Set(), t = performance.now() / 1000, first = !buses.size;
    let fresh = 0;
    for (const e of list) {
      const v = e?.vehicle, p = v?.position;
      if (!p || !e.id || !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) continue;
      const x = (p.longitude - LON0) * M_LON, y = (LAT0 - p.latitude) * M_LAT, at = v.timestamp < time + LIVE_CFG.ahead ? +v.timestamp || time : time;
      const extra = info?.[e.id];
      let b = buses.get(e.id);
      if (!b) { buses.set(e.id, b = { id: e.id, x, y, at, fromX: x, fromY: y, fromAt: at, wasX: x, wasY: y, glideAt: -999, glideFor: 1, road: null, rest: null, snap: null, kmh: null, moved: null }); fresh++; }
      else if (at > b.at) {
        const gap = at - b.at, metres = hyp(x, y, b.x, b.y), kmh = metres / gap * 3.6;
        if (gap >= 20 && gap <= 300 && kmh <= LIVE_CFG.maxKmh) { b.kmh = kmh; b.moved = metres; } else b.kmh = b.moved = null;
        const s = spot(b, t), jump = gap > 300 || hyp(x, y, s.x, s.y) > 3000;   // long silence or a GPS repair: don't fly across the city
        // A bus still on its way first finishes the road to its previous position, so it never cuts a corner.
        b.rest = jump || !b.road ? null : restOf(b.road.path, clamp((t - b.glideAt) / b.glideFor, 0, 1));
        b.snap = jump || !b.road ? null : b.road.snap;
        b.wasX = jump ? x : b.x; b.wasY = jump ? y : b.y; b.wasBearing = b.bearing; b.gap = gap;
        b.fromX = jump ? x : s.x; b.fromY = jump ? y : s.y; b.fromAt = jump ? at : s.at;
        b.glideAt = t; b.glideFor = clamp(gap, ...LIVE_CFG.glide) + LIVE_CFG.spare; b.road = null;
        b.x = x; b.y = y; b.at = at; fresh++;
      }
      b.bearing = (p.bearing ?? 0) * Math.PI / 180;
      b.onTrip = !!v.trip;
      if (extra) { b.way = String(extra.working || ''); b.status = extra.status; b.service = extra.service; b.ac = extra.ac; }
      b.trip = String(v.trip?.tripId || '');
      b.route = v.trip?.routeId || (b.way || '').split('~')[0];
      seen.add(e.id);
    }
    for (const id of buses.keys()) if (!seen.has(id)) buses.delete(id);
    if (!first && time > feed.time) { feed.rates.push([fresh, time - feed.time]); if (feed.rates.length > 6) feed.rates.shift(); }
    feed.time = time;
  }

  /**
   * Where a bus is drawn right now: part of the way from where it was to its newest real position.
   * Also gives its direction (dx, dy) and `at`, the moment in real time that this place stands for.
   */
  function spot(b, t) {
    const k = clamp((t - b.glideAt) / b.glideFor, 0, 1), at = b.fromAt + (b.at - b.fromAt) * k;
    if (b.road) {
      const { path } = b.road, p = pointAt(path, path.len * k), still = k === 1 || path.len < LIVE_CFG.still;
      const dx = still ? Math.sin(b.bearing) : Math.cos(p.a), dy = still ? -Math.cos(b.bearing) : Math.sin(p.a);
      const left = b.road.snap ? LIVE_CFG.keepLeft : 0;
      return { x: p.x + dy * left, y: p.y - dx * left, dx, dy, at };
    }
    // No road looked up (yet): a straight line.
    const vx = b.x - b.fromX, vy = b.y - b.fromY, far = Math.hypot(vx, vy), still = k === 1 || far < LIVE_CFG.still;
    return { x: b.fromX + vx * k, y: b.fromY + vy * k, dx: still ? Math.sin(b.bearing) : vx / far, dy: still ? -Math.cos(b.bearing) : vy / far, at };
  }
  /** The points of a path that are still ahead at fraction k, starting with the place at k. */
  function restOf(path, k) {
    const d = path.len * k, p = pointAt(path, d);
    return [[p.x, p.y], ...path.pts.filter((_, i) => path.cum[i] > d)];
  }

  // ---------- Finding the road a bus took ----------
  // Roads are indexed in a grid, as there are 30,000 of them.
  const CELL = 400; let grid = null;
  function roadsNear(x, y) {
    if (!grid) {
      grid = new Map();
      EDGES.forEach((E, e) => {
        for (let i = Math.floor((E.x0 - LIVE_CFG.wide) / CELL); i <= Math.floor((E.x1 + LIVE_CFG.wide) / CELL); i++)
          for (let j = Math.floor((E.y0 - LIVE_CFG.wide) / CELL); j <= Math.floor((E.y1 + LIVE_CFG.wide) / CELL); j++) {
            const key = `${i},${j}`; if (!grid.has(key)) grid.set(key, []);
            grid.get(key).push(e);
          }
      });
    }
    return grid.get(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`) || [];
  }
  /**
   * The few best road points for a position, best first. Roads that cross the direction of travel
   * (dx, dy) count as further away, but are never ruled out: on a bend the direction can be off.
   */
  function snapsAt(x, y, dx, dy) {
    const byRoad = new Map();
    for (const e of roadsNear(x, y)) {
      const c = EDGES[e].coords;
      for (let q = 0; q + 3 < c.length; q += 2) {
        const sx = c[q + 2] - c[q], sy = c[q + 3] - c[q + 1], len = Math.hypot(sx, sy);
        if (!len) continue;
        const t = nearestT(x, y, c[q], c[q + 1], c[q + 2], c[q + 3]), px = c[q] + sx * t, py = c[q + 1] + sy * t;
        const off = hyp(px, py, x, y), cost = off + 30 * Math.abs(sx * dy - sy * dx) / len;
        const rank = cost + (off < LIVE_CFG.snap ? 0 : 1000);        // a piece of the road close by beats a better angle further off
        if (off < LIVE_CFG.wide && rank < (byRoad.get(e)?.rank ?? Infinity)) byRoad.set(e, { e, q, x: px, y: py, off, cost, rank });
      }
    }
    const all = [...byRoad.values()].sort((a, b) => a.cost - b.cost), near = all.filter(r => r.off < LIVE_CFG.snap);
    return (near.length ? near : all).slice(0, 3);
  }
  /** Points along a road from a spot on it to its end `node` (not including the spot). */
  function toEnd(s, node) {
    const { a, coords: c } = EDGES[s.e], out = [];
    if (node === a) for (let q = s.q; q >= 0; q -= 2) out.push([c[q], c[q + 1]]);
    else for (let q = s.q + 2; q < c.length; q += 2) out.push([c[q], c[q + 1]]);
    return out;
  }
  const length = pts => { let l = 0; for (let i = 1; i < pts.length; i++) l += hyp(...pts[i], ...pts[i - 1]); return l; };
  /** The way along the roads from road point A to road point Z, or null if it is longer than `most` metres. */
  function wayBetween(A, Z, most) {
    if (A.e === Z.e) {
      const c = EDGES[A.e].coords, mid = [];
      if (A.q < Z.q) for (let q = A.q + 2; q <= Z.q; q += 2) mid.push([c[q], c[q + 1]]);
      else for (let q = A.q; q > Z.q; q -= 2) mid.push([c[q], c[q + 1]]);
      const way = [[A.x, A.y], ...mid, [Z.x, Z.y]];
      return length(way) <= most ? way : null;
    }
    let best = null;
    for (const s of [EDGES[A.e].a, EDGES[A.e].b]) for (const t of [EDGES[Z.e].a, EDGES[Z.e].b]) {
      if (hyp(A.x, A.y, NX[s], NY[s]) + hyp(NX[s], NY[s], NX[t], NY[t]) + hyp(NX[t], NY[t], Z.x, Z.y) > most) continue;
      const r = routeNodes(s, t, -1, -1, WIDE); if (!r) continue;
      const way = [[A.x, A.y], ...toEnd(A, s)];
      for (const [from, ei] of r.steps) {
        const c = EDGES[ei].coords, m = c.length / 2, fwd = EDGES[ei].a === from;
        for (let q = 1; q < m; q++) { const k = fwd ? q : m - 1 - q; way.push([c[2 * k], c[2 * k + 1]]); }
      }
      way.push(...toEnd(Z, t).reverse(), [Z.x, Z.y]);
      const l = length(way); if (l <= most) { most = l; best = way; }
    }
    return best;
  }
  /**
   * The road a bus took between two real positions: the mix of nearby roads and shortest way that fits best.
   * Positions are { x, y, dir: [dx, dy], snap? }, where `snap` is the road point it was last drawn at.
   * Returns { way, snap }, or null when no sensible road joins them.
   */
  function roadBetween(p, q, gap = 300) {
    const far = hyp(p.x, p.y, q.x, q.y), most = Math.min(LIVE_CFG.detour[0] * far + LIVE_CFG.detour[1], LIVE_CFG.maxKmh / 3.6 * gap + 100);
    const starts = snapsAt(p.x, p.y, ...p.dir), ends = snapsAt(q.x, q.y, ...q.dir);
    if (p.snap) starts.unshift({ ...p.snap, cost: 0 });             // carry on from where it is drawn, if that works out
    let best = null, least = Infinity;
    for (const A of starts) for (const Z of ends) {
      const base = 2 * (A.cost + Z.cost);
      if (base + hyp(A.x, A.y, Z.x, Z.y) >= least) continue;
      const way = wayBetween(A, Z, most); if (!way) continue;
      const cost = base + length(way);
      if (cost < least) { least = cost; best = { way, snap: Z }; }
    }
    return best;
  }
  /** Work out the whole line a bus is drawn along until its next position arrives. */
  function findRoad(b) {
    const dir = a => [Math.sin(a), -Math.cos(a)], moved = hyp(b.x, b.y, b.wasX, b.wasY);
    const to = { x: b.x, y: b.y, dir: dir(b.bearing) }, from = { x: b.wasX, y: b.wasY, dir: dir(b.wasBearing ?? b.bearing), snap: b.snap };
    const found = moved >= LIVE_CFG.still ? roadBetween(from, to, b.gap) : null;
    const snap = found ? found.snap : snapsAt(to.x, to.y, ...to.dir)[0], onRoad = snap && snap.off < LIVE_CFG.snap;
    // Really away from every road we know: go there at the end, but use the roads until then.
    const pts = [...(b.rest || [[b.fromX, b.fromY]]), ...(found ? found.way : []), onRoad ? [snap.x, snap.y] : [b.x, b.y]]
      .filter((p, i, all) => !i || hyp(...p, ...all[i - 1]) > 0.5);
    if (pts.length < 2) pts.push(pts[0]);
    return { path: makePath(pts), snap: onRoad ? snap : null };
  }
  /** Look up the road for buses on screen, a few per frame, so drawing never stutters. */
  function findRoads(list, t) {
    const until = performance.now() + 4;
    for (const b of list) {
      if (b.road || (!b.onTrip && hyp(b.x, b.y, b.wasX, b.wasY) < LIVE_CFG.still)) continue;   // parked: leave it in its depot
      if (performance.now() > until) { roadsLeft = true; return; }
      b.road = findRoad(b);
    }
    roadsLeft = false;
  }
  let roadsLeft = false;

  // ---------- Route of the clicked bus ----------
  /** Unpack a path (Google's encoded polyline format) into map points. */
  function unpack(text) {
    const pts = []; let at = 0, lat = 0, lon = 0;
    const step = () => { let v = 0, shift = 0, c; do { c = text.charCodeAt(at++) - 63; v |= (c & 31) << shift; shift += 5; } while (c >= 32); return v & 1 ? ~(v >> 1) : v >> 1; };
    while (at < text.length) { lat += step(); lon += step(); pts.push([(lon / 1e5 - LON0) * M_LON, (LAT0 - lat / 1e5) * M_LAT]); }
    return pts;
  }
  /**
   * The path of a bus's trip, or null while it is unknown. Remembers only the last one. An extra trip
   * that is not in the timetable gets the usual path of its route, in the direction the bus is heading.
   */
  function wayOf(b) {
    if (!book || !b?.onTrip) return null;
    const key = b.id + b.trip; if (way?.key === key) return way.path;
    const first = b.trip.split(':')[0], load = id => makePath(unpack(book.paths[id]));
    const id = book.paths[first] ? first : book.other[first];
    way = { key, path: id && book.paths[id] ? load(id) : null, usual: false };
    if (!way.path) {
      const s = spot(b, performance.now() / 1000); let least = Infinity;
      for (const path of (book.usual[b.route] || []).filter(i => book.paths[i]).map(load)) {
        const fit = along(path, s)?.cost ?? 1e6;
        if (fit < least) { least = fit; way.path = path; way.usual = true; }
      }
    }
    return way.path;
  }
  /**
   * How far along its path a bus is ({ d: metres, cost: how badly it fits }), or null when it is nowhere near it. Where a route uses a
   * road twice, the stretch that runs the way the bus is heading wins.
   */
  function along(path, s) {
    let best = null;
    for (let i = 1; i < path.pts.length; i++) {
      const [x0, y0] = path.pts[i - 1], [x1, y1] = path.pts[i], len = path.cum[i] - path.cum[i - 1]; if (!len) continue;
      const k = nearestT(s.x, s.y, x0, y0, x1, y1), gap = hyp(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, s.x, s.y);
      if (gap > LIVE_CFG.offRoute) continue;
      const cost = gap + 60 * (1 - ((x1 - x0) * s.dx + (y1 - y0) * s.dy) / len);
      if (cost < (best?.cost ?? Infinity)) best = { cost, d: path.cum[i - 1] + len * k };
    }
    return best;
  }
  /** Draw the route: strong where the bus still has to go, pale where it has been, a dot at each end. */
  function drawWay(g, path, s) {
    const here = along(path, s)?.d ?? null, w = clamp(2.5 + Math.log2(cam.s / 0.02) * 0.9, 3, 8), p = here === null ? null : pointAt(path, here);
    const line = pts => { g.beginPath(); pts.forEach(([x, y], i) => { const [a, b] = W2S(x, y); i ? g.lineTo(a, b) : g.moveTo(a, b); }); };
    const stroke = (pts, colour) => { line(pts); g.lineWidth = w + 3; g.strokeStyle = '#fff'; g.stroke(); line(pts); g.lineWidth = w; g.strokeStyle = colour; g.stroke(); };
    g.lineJoin = g.lineCap = 'round';
    if (p) stroke([...path.pts.filter((_, i) => path.cum[i] < here), [p.x, p.y]], '#d3bdf3');
    stroke(p ? [[p.x, p.y], ...path.pts.filter((_, i) => path.cum[i] > here)] : path.pts, LIVE_CFG.routeColour);
    for (const [end, fill] of [[path.pts[0], '#fff'], [path.pts[path.pts.length - 1], LIVE_CFG.routeColour]]) {
      const [x, y] = W2S(...end);
      g.beginPath(); g.arc(x, y, w * 0.5 + 4, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill();
      g.beginPath(); g.arc(x, y, w * 0.5 + 2, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); g.lineWidth = 2.5; g.strokeStyle = LIVE_CFG.routeColour; g.stroke();
    }
    g.lineCap = 'butt';
  }

  // ---------- Map ----------
  const visible = b => onMap(b) && (!shown || shown.has(b.route));   // beyond our map there are no roads to show them on
  const sizeNow = () => clamp(4 + Math.log2(cam.s / 0.02) * 1.6, 2.8, 13) * (shown ? 1.25 : 1);

  /**
   * Is a new picture needed? Every frame while you move the map; otherwise just often enough for
   * the glide to look smooth, which is rarely when zoomed out. Saves battery.
   */
  let drawnAt = -9, busyUntil = 0, look = '';
  function needsDraw() {
    const t = performance.now() / 1000;
    const now = [cam.s, cam.cx, cam.cy, camT.s, VW, VH, dpr, picked, shown && shown.size, feed.time, $('lvFind').value].join();
    if (now !== look) { look = now; busyUntil = t + 0.6; }
    const fps = clamp(60 * cam.s, 4, 30);
    if (t > busyUntil && !roadsLeft && t - drawnAt < 1 / fps) return false;
    drawnAt = t;
    return true;
  }

  /** Arrows for buses on a trip, dots for waiting ones; faint when the position is old. */
  function draw(g) {
    const t = performance.now() / 1000, now = nowS(), z = sizeNow(), groups = new Map(), labels = [], onScreen = [];
    const chosen = picked && buses.get(picked), path = wayOf(chosen);
    if (path) drawWay(g, path, spot(chosen, t));
    for (const b of buses.values()) {
      if (!visible(b)) continue;
      const s = spot(b, t), [x, y] = W2S(s.x, s.y);
      if (x < -20 || y < -20 || x > VW + 20 || y > VH + 20) continue;
      const age = (now - b.at) / 60, fade = age <= LIVE_CFG.fresh ? 1 : age <= LIVE_CFG.old ? 0.5 : 0.22;
      const other = path && b.route !== chosen.route;               // with a route highlighted, the rest step back
      const key = `${b.onTrip ? 1 : 0}|${other ? Math.min(fade, 0.3) : fade}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push([x, y, s]);
      onScreen.push(b);
      if (b.onTrip && !other) labels.push([x, y, b]);
    }
    if (cam.s >= LIVE_CFG.roadZoom) findRoads(onScreen, t); else roadsLeft = false;
    g.lineJoin = 'round';
    for (const [key, list] of [...groups].sort((a, b) => a[0] < b[0] ? -1 : 1)) {   // waiting below moving, old below fresh
      const [trip, fade] = key.split('|').map(Number);
      g.beginPath();
      for (const [x, y, { dx: s, dy: c }] of list) {
        if (trip) {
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
    const named = [];
    for (const [name, lon, lat] of LANDMARKS) drawLandmark(g, name, ...W2S((lon - LON0) * M_LON, (LAT0 - lat) * M_LAT), named);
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
      const s = spot(b, t), [x, y] = W2S(s.x, s.y), [rx, ry] = W2S(b.x, b.y);
      if (hyp(x, y, rx, ry) > z + 10) {                              // its newest real position, where it is heading
        g.beginPath(); g.arc(rx, ry, 5, 0, Math.PI * 2); g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke();
        g.lineWidth = 2; g.strokeStyle = '#1d1d1f'; g.stroke();
      }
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
  function pick(p) { picked = busAt(p)?.id ?? null; if (picked) loadPaths(); renderPick(); }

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
      : `${gliding() ? `About ${ageText(median(all.filter(b => b.onTrip).map(b => now - spot(b, performance.now() / 1000).at)))} behind` : 'Buses move after the next update'} · ${
        ctl ? 'updating…' : `next in ${Math.max(0, Math.ceil(nextAt - now))} s`}<br>▲ on a trip · ● waiting · faint: old position`;
  }

  /** What the highlighted route shows, or why there is none. */
  function wayText(b) {
    if (!b.onTrip) return '<br>No route to show between trips';
    if (!book) return pathsFailed ? "<br>Can't load the route lines" : '<br>Loading its route…';
    const path = wayOf(b); if (!path) return '<br>No route line for this trip';
    const here = along(path, spot(b, performance.now() / 1000))?.d ?? null, km = m => (m / 1000).toFixed(m < 9950 ? 1 : 0);
    return `<br><span style="color:${LIVE_CFG.routeColour}">━</span> ${way.usual ? 'Usual route' : 'Route'}: ${km(path.len)} km, ${here === null ? 'but this bus is away from it now' : `about ${km(path.len - here)} km to go`}`;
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
      Newest real position: ${ageText(nowS() - b.at)} old${hyp(b.x, b.y, b.fromX, b.fromY) >= LIVE_CFG.still ? ' (small ring)' : ''}${wayText(b)}${r ? `<br><button data-route="${esc(r[0])}" style="margin-top:6px">${only ? 'Show all routes' : `Show only ${esc(r[0])}`}</button>` : ''}</div>`;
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
  const loadNames = () => named ??= fetch('data/bmtc_routes.json', { cache: 'no-cache' }).then(r => r.json())
    .then(d => { routes = Object.assign(Object.create(null), d.routes); if (buses.size) renderStats(); }).catch(() => { named = null; });

  let asking = null, pathsFailed = false;   // route paths are 3.9 MB, so they are read at the first click on a bus
  const loadPaths = () => asking ??= fetch('data/bmtc_paths.json', { cache: 'no-cache' }).then(r => r.json())
    .then(d => { for (const k of ['paths', 'other', 'usual']) d[k] = Object.assign(Object.create(null), d[k]); book = d; pathsFailed = false; }).catch(() => { asking = null; pathsFailed = true; }).then(renderPick);

  return {
    area, needsDraw, draw, pick,
    hover: p => p && busAt(p) ? 'pointer' : '',
    key: () => false,               // no keys of its own
    open() {
      isOpen = true; loadNames(); renderStatus(); clearInterval(clock);
      clock = setInterval(() => { renderStatus(); if ($('lvFind').value) find($('lvFind').value); }, 1000);
      resume();
    },
    close() { isOpen = false; clearTimeout(timer); clearInterval(clock); if (ctl) { ctl.abort(); ctl = null; feed.asked = 0; } },
    state: { wayOf, along, buses, feed, spot, roadBetween, get shown() { return shown; }, get picked() { return picked; } },   // for checking from the console
  };
}
