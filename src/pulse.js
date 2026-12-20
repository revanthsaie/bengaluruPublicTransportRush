'use strict';
/*
 * The Pulse tab: a day of measured bus history on the game's map, in three scenes.
 *
 * Loaded by index.html the first time the tab is opened, and uses its map, camera and
 * helpers (W2S, BOUNDS, cam, camT, clamp, hyp, $). The game never depends on this file.
 *
 * Data: data/pulse.json, made by src/pipeline/bus_pulse.py. Nothing here is live.
 *   Speed  roads coloured by the typical bus speed at each hour. The moving dashes travel at that
 *          measured speed, but they are NOT recorded buses.
 *   Reach  the same roads placed by riding time from one stop instead of by distance.
 *   Jams   how often traffic police found a jam at 558 places, for each hour of the week.
 */
const PULSE_CFG = {
  midKmph: 21,          // neutral colour: the median over every road and hour
  buckets: 17,          // colour steps, so roads can be drawn in a few strokes
  hourSecs: { speed: 1.7, reach: 1.7, jams: 0.42 },
  speedUp: 300,         // dashes cover a real minute of driving in 0.2 s
  dashes: 2400,         // at the busiest hour; fewer when fewer roads had buses
  reachHours: [6, 21],  // outside these, under half of the roads had a bus to measure
  reachMins: 45,
  walkM: 200, sameStopM: 600,  // change buses on foot between stops this close, or with the same name
  walkMperMin: 58,      // walking pace in a straight line, allowing for corners
  reveal: 21500,        // metres shown around the centre: as far as the airport
  margin: 160,          // px painted beyond each screen edge, so panning shows no blank strips
};

/** Build the Pulse tab. Returns the few things index.html needs. */
function makePulse() {
  const C = PULSE_CFG, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const PLACES = [['Majestic', 77.5733, 12.9774], ['Silk Board', 77.6238, 12.9175], ['Hebbal', 77.5893, 13.0385], ['Electronic City', 77.6707, 12.8476],
    ['Airport', 77.7135, 13.1987], ['Marathahalli', 77.7013, 12.9604], ['Yeshwanthpur', 77.5566, 13.0177], ['Kengeri', 77.4814, 12.9101], ['Yelahanka', 77.5973, 13.0992], ['Whitefield', 77.75, 12.9698]];
  const FONT = '-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';

  let D = null, M = null;         // the history file, and its roads in flat arrays
  let loading = null;
  let scene = 'speed', clock = 8, playing = !calm;
  const reach = { from: 0, mins: [], now: null, blend: 0, share: [], metresPerMin: 250 };

  // Aim so the city sits in the free space: beside the panel on wide screens, between panel and timeline on phones.
  const fit = () => Math.min(VW, VH - 150) / (2 * C.reveal * 1.06);
  const area = {
    get centre() { return { x: -(VW > 640 ? clamp(VW - (VH - 150), 0, 300) / 2 / fit() : 0), y: (VW > 640 ? 34 : -50) / fit() }; },
    reveal: C.reveal, revealShown: C.reveal, zoomed: false,
  };

  const [LON0, LAT0] = DATA.origin, M_LAT = 110574, M_LON = 111320 * Math.cos(LAT0 * Math.PI / 180);   // as in build_city.py
  const toX = lon => (lon - LON0) * M_LON, toY = lat => (LAT0 - lat) * M_LAT;
  const lerp = (a, b, f) => a + (b - a) * f, smooth = f => f * f * (3 - 2 * f);
  const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const num = n => n.toLocaleString('en-IN');
  const hourText = h => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;

  // ---------- Colour: slow is red, the usual speed is grey, fast is blue ----------
  const SLOW = [[233, 116, 74], [196, 42, 22]], MID = [170, 165, 156], FAST = [[86, 144, 220], [18, 84, 186]];
  const mix = (a, b, f) => a.map((v, i) => Math.round(lerp(v, b[i], f)));
  /** Position on the colour scale, -1 (slowest) to 1 (fastest). */
  const tone = kmph => { const u = clamp(Math.log(kmph / C.midKmph) / Math.log(2), -1, 1); return Math.sign(u) * Math.abs(u) ** 0.8; };
  const toneRgb = u => { const side = u < 0 ? SLOW : FAST, a = Math.abs(u); return a < 0.5 ? mix(MID, side[0], a * 2) : mix(side[0], side[1], a * 2 - 1); };
  const bucketOf = kmph => Math.round((tone(kmph) + 1) / 2 * (C.buckets - 1));
  const strength = b => Math.abs(b / (C.buckets - 1) * 2 - 1);
  const BUCKET = Array.from({ length: C.buckets }, (_, i) => `rgb(${toneRgb(i / (C.buckets - 1) * 2 - 1)})`);
  /** One warm hue, pale to deep, for a share of 0 to 1. */
  const jamRgb = f => f < 0.5 ? mix([240, 234, 224], [238, 146, 102], f * 2) : mix([238, 146, 102], [184, 36, 18], f * 2 - 1);

  // ---------- The road network ----------
  /** Which points matter: drops those within `tol` metres of a straight line. */
  function thin(xs, ys, tol) {
    const keep = new Uint8Array(xs.length), todo = [[0, xs.length - 1]]; keep[0] = keep[xs.length - 1] = 1;
    while (todo.length) {
      const [a, b] = todo.pop(), dx = xs[b] - xs[a], dy = ys[b] - ys[a], len2 = dx * dx + dy * dy || 1;
      let worst = tol, at = -1;
      for (let i = a + 1; i < b; i++) {
        const f = clamp(((xs[i] - xs[a]) * dx + (ys[i] - ys[a]) * dy) / len2, 0, 1), off = hyp(xs[i], ys[i], xs[a] + f * dx, ys[a] + f * dy);
        if (off > worst) { worst = off; at = i; }
      }
      if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
    }
    return keep;
  }

  /** Turn the file's roads into flat arrays that are quick to draw and to walk along. */
  function buildNetwork() {
    const n = D.roads.length, X = [], Y = [], F = [], start = new Int32Array(n + 1), from = new Int32Array(n), to = new Int32Array(n);
    const metres = new Float32Array(n), speed = new Float32Array(n * 24), filled = new Float32Array(n * 24);
    const stopX = new Float32Array(D.stops.length).fill(NaN), stopY = new Float32Array(D.stops.length).fill(NaN), out = D.stops.map(() => []);
    D.roads.forEach(([a, b, len, kmph, flat], r) => {
      const xs = [], ys = [], along = [0];
      for (let i = 0; i < flat.length; i += 2) { xs.push(toX(flat[i] / 1e5)); ys.push(toY(flat[i + 1] / 1e5)); }
      for (let i = 1; i < xs.length; i++) along.push(along[i - 1] + hyp(xs[i], ys[i], xs[i - 1], ys[i - 1]));
      const keep = thin(xs, ys, 10), total = along[along.length - 1] || 1;
      for (let i = 0; i < xs.length; i++) if (keep[i]) { X.push(xs[i]); Y.push(ys[i]); F.push(along[i] / total); }
      start[r + 1] = X.length; from[r] = a; to[r] = b; metres[r] = len; out[a].push(r);
      if (isNaN(stopX[a])) { stopX[a] = xs[0]; stopY[a] = ys[0]; }
      if (isNaN(stopX[b])) { stopX[b] = xs[xs.length - 1]; stopY[b] = ys[ys.length - 1]; }
      // For hours without a bus, Reach uses the road's own speed shifted by how the whole city changes.
      let sum = 0, count = 0;
      kmph.forEach((v, h) => { if (v) { sum += v / D.cityKmph[h]; count++; } });
      for (let h = 0; h < 24; h++) { speed[r * 24 + h] = kmph[h]; filled[r * 24 + h] = kmph[h] || (count ? sum / count : 1) * D.cityKmph[h]; }
    });
    // Sideways direction at each point: traffic keeps left, so the two directions sit side by side.
    const NX = new Float32Array(X.length), NY = new Float32Array(X.length);
    for (let r = 0; r < n; r++) for (let i = start[r]; i < start[r + 1]; i++) {
      const a = Math.max(start[r], i - 1), b = Math.min(start[r + 1] - 1, i + 1), dx = X[b] - X[a], dy = Y[b] - Y[a], l = Math.hypot(dx, dy) || 1;
      NX[i] = dy / l; NY[i] = -dx / l;
    }
    return { n, X: Float32Array.from(X), Y: Float32Array.from(Y), F: Float32Array.from(F), NX, NY, start, from, to, metres, speed, filled, stopX, stopY, out, walks: walkingLinks(stopX, stopY) };
  }

  /** Pairs of stops close enough to change buses on foot: for each stop, [other, minutes, ...]. */
  function walkingLinks(xs, ys) {
    // Big bus stations are several stops with one name, further apart than people would otherwise walk.
    const size = C.sameStopM, cells = new Map(), key = (x, y) => Math.floor(x / size) * 100003 + Math.floor(y / size);
    xs.forEach((x, i) => { const k = key(x, ys[i]); cells.has(k) ? cells.get(k).push(i) : cells.set(k, [i]); });
    return Array.from(xs, (x, i) => {
      const links = [];
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of cells.get(key(x + dx * size, ys[i] + dy * size)) || []) {
        const d = hyp(xs[j], ys[j], x, ys[i]);
        if (j !== i && (d <= C.walkM || (d <= size && D.stops[i] && D.stops[i] === D.stops[j]))) links.push(j, d / C.walkMperMin);
      }
      return links;
    });
  }

  /** Fewest riding minutes from one stop to every other at one hour (Dijkstra with a binary heap). */
  function ridingMinutes(source, hour) {
    // Full precision matters: a rounded time would look slower than itself and loop for ever.
    const best = new Float64Array(D.stops.length).fill(Infinity), heap = [[0, source]];
    best[source] = 0;
    const push = item => { let i = heap.push(item) - 1; while (i && heap[(i - 1) >> 1][0] > item[0]) { heap[i] = heap[(i - 1) >> 1]; i = (i - 1) >> 1; } heap[i] = item; };
    const pop = () => {
      const top = heap[0], item = heap.pop();
      if (!heap.length) return top;
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= item[0]) break;
        heap[i] = heap[c]; i = c;
      }
      heap[i] = item;
      return top;
    };
    const offer = (st, mins) => { if (mins < best[st]) { best[st] = mins; push([mins, st]); } };
    while (heap.length) {
      const [mins, st] = pop();
      if (mins > best[st]) continue;
      for (const r of M.out[st]) offer(M.to[r], mins + M.metres[r] / 1000 / M.filled[r * 24 + hour] * 60);
      const walk = M.walks[st];
      for (let i = 0; i < walk.length; i += 2) offer(walk[i], mins + walk[i + 1]);
    }
    return best;
  }

  /** Work out every hour's riding times from a stop, and how many stops are within reach. */
  function reachFrom(st) {
    const [h0, h1] = C.reachHours, pace = [];
    reach.from = st; reach.mins = []; reach.share = [];
    for (let h = h0; h <= h1; h++) {
      const mins = reach.mins[h] = ridingMinutes(st, h);
      reach.share[h] = mins.reduce((n, m) => n + (m <= C.reachMins), 0) / mins.length * 100;
    }
    // One scale for all hours, chosen so the redrawn city is about as big as the real one.
    reach.mins[12].forEach((m, i) => { if (m > 5 && m < Infinity) pace.push(hyp(M.stopX[i], M.stopY[i], M.stopX[st], M.stopY[st]) / m); });
    reach.metresPerMin = pace.sort((a, b) => a - b)[pace.length >> 1] || 250;
    reach.now ??= Float32Array.from(reach.mins[clamp(Math.round(clock), h0, h1)]);
  }

  // ---------- Scene: speed ----------
  const viewOf = () => ({ cx: cam.cx, cy: cam.cy, s: cam.s, VW, VH, dpr });
  const sameView = v => v.cx === cam.cx && v.cy === cam.cy && v.s === cam.s && v.VW === VW && v.VH === VH && v.dpr === dpr;
  /** An empty picture a bit larger than the screen, drawn in screen pixels. */
  function blank() {
    const el = document.createElement('canvas'); el.width = Math.round((VW + 2 * C.margin) * dpr); el.height = Math.round((VH + 2 * C.margin) * dpr);
    const c = el.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, C.margin * dpr, C.margin * dpr); c.lineJoin = c.lineCap = 'round';
    return { el, c, view: viewOf() };
  }
  /** Put a picture on the map, stretched to the camera if that has moved since. */
  function put(g, pic, alpha = 1) {
    const v = pic.view, k = cam.s / v.s, m = C.margin;
    g.globalAlpha = alpha;
    g.drawImage(pic.el, scx() + (v.cx - cam.cx) * cam.s - (v.VW / 2 + m) * k, scy() + (v.cy - cam.cy) * cam.s - (v.VH / 2 + 8 + m) * k, (v.VW + 2 * m) * k, (v.VH + 2 * m) * k);
    g.globalAlpha = 1;
  }
  function tracePath(path, r, off) {
    for (let i = M.start[r]; i < M.start[r + 1]; i++) {
      const [px, py] = W2S(M.X[i], M.Y[i]), x = px + M.NX[i] * off, y = py + M.NY[i] * off;
      i === M.start[r] ? path.moveTo(x, y) : path.lineTo(x, y);
    }
  }
  const offset = () => clamp(cam.s * 18, 0.6, 4), thick = () => clamp(cam.s * 70, 2, 6);
  // Ordinary roads first, the unusually slow and fast ones on top.
  const ORDER = [...BUCKET.keys()].sort((a, b) => strength(a) - strength(b));
  /** A picture of all roads at one hour, painted a few colours per frame so nothing stutters. */
  function makeLayer(hour) {
    const groups = BUCKET.map(() => []);
    for (let r = 0; r < M.n; r++) { const v = M.speed[r * 24 + hour]; if (v) groups[bucketOf(v)].push(r); }
    return { ...blank(), hour, step: 0, done: false, paint(steps) {
      for (; steps > 0 && this.step < ORDER.length; steps--, this.step++) {
        const b = ORDER[this.step], path = new Path2D(), w = thick();
        for (const r of groups[b]) tracePath(path, r, offset());
        this.c.globalAlpha = 0.8; this.c.strokeStyle = '#fff'; this.c.lineWidth = w + 1.6; this.c.stroke(path);
        this.c.globalAlpha = 0.75 + 0.25 * strength(b); this.c.strokeStyle = BUCKET[b]; this.c.lineWidth = w; this.c.stroke(path);
      }
      this.done = this.step >= ORDER.length;
    } };
  }
  let layers = [], movedAt = 0, camKey = '';
  function layerFor(hour, whole) {
    let l = layers.find(k => k.hour === hour && sameView(k.view));
    if (!l) { l = makeLayer(hour); layers.push(l); if (layers.length > 3) layers.shift(); }
    if (!l.done) l.paint(whole ? 99 : 2);
    return l;
  }
  function drawSpeed(g, dt) {
    const h = Math.floor(clock) % 24, f = clock - Math.floor(clock), busy = performance.now() - movedAt < 160, old = layers.findLast(l => l.done);
    if (busy && old) put(g, old);                   // while the map moves, stretch the last picture instead of repainting
    else {
      const a = layerFor(h, true), b = playing || f > 0.5 ? layerFor((h + 1) % 24, f > 0.7) : null, fade = b && b.done ? clamp((f - 0.5) * 2, 0, 1) : 0;
      put(g, a, 1 - fade * fade); if (fade) put(g, b, fade);
    }
    if (!calm) drawDashes(g, dt, busy);
  }

  // Dashes: each rides one road at its measured speed, then takes another road from the next stop.
  let dashes = [], trail = null, pool = { hour: -1 }, fullMetres = 1;
  function choosePool(hour) {
    if (pool.hour === hour) return;
    pool = { hour, roads: [], sum: [], total: 0 };
    for (let r = 0; r < M.n; r++) if (M.speed[r * 24 + hour] && M.start[r + 1] - M.start[r] > 1) { pool.total += M.metres[r]; pool.roads.push(r); pool.sum.push(pool.total); }
  }
  function spawn(d) {
    const want = Math.random() * pool.total; let lo = 0, hi = pool.sum.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (pool.sum[m] < want) lo = m + 1; else hi = m; }
    return Object.assign(d, { road: pool.roads[lo], f: Math.random(), i: -1, life: 1.5 + Math.random() * 4, px: NaN });
  }
  function drawDashes(g, dt, busy) {
    if (!trail || trail.view.VW !== VW || trail.view.VH !== VH || trail.view.dpr !== dpr) trail = blank();
    const c = trail.c, hour = Math.floor(clock) % 24;
    if (busy) { c.clearRect(-C.margin, -C.margin, VW + 2 * C.margin, VH + 2 * C.margin); for (const d of dashes) d.px = NaN; return; }
    trail.view = viewOf();
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = `rgba(0,0,0,${1 - 0.8 ** (dt * 60)})`; c.fillRect(-C.margin, -C.margin, VW + 2 * C.margin, VH + 2 * C.margin);
    choosePool(hour);
    const want = Math.round(C.dashes * (VW <= 640 ? 0.45 : 1) * Math.min(1, pool.total / fullMetres)), path = new Path2D(), off = offset();
    while (dashes.length < want) dashes.push(spawn({}));
    if (dashes.length > want) dashes.length = Math.max(want, dashes.length - 60);
    for (const d of dashes) {
      const v = M.speed[d.road * 24 + hour];
      d.life -= dt;
      if (!v || d.life < 0) { spawn(d); continue; }
      d.f += v / 3.6 * C.speedUp * dt / M.metres[d.road];
      if (d.f >= 1) {
        const ways = M.out[M.to[d.road]].filter(r => M.speed[r * 24 + hour] && M.to[r] !== M.from[d.road]);
        if (!ways.length) { spawn(d); continue; }
        d.road = ways[Math.random() * ways.length | 0]; d.f = 0; d.i = -1;
      }
      const a = M.start[d.road], z = M.start[d.road + 1] - 1;
      let i = Math.max(a, d.i); while (i < z - 1 && M.F[i + 1] < d.f) i++; d.i = i;
      const k = clamp((d.f - M.F[i]) / (M.F[i + 1] - M.F[i] || 1), 0, 1), [px, py] = W2S(lerp(M.X[i], M.X[i + 1], k), lerp(M.Y[i], M.Y[i + 1], k));
      const x = px + M.NX[i] * off, y = py + M.NY[i] * off;
      if (d.px === d.px && hyp(x, y, d.px, d.py) < 60) { path.moveTo(d.px, d.py); path.lineTo(x, y); }
      d.px = x; d.py = y;
    }
    c.globalCompositeOperation = 'source-over'; c.strokeStyle = '#fff'; c.lineWidth = thick() * 0.6; c.stroke(path);
    put(g, trail);
  }

  // ---------- Scene: reach ----------
  function stepReach(dt) {
    const [h0, h1] = C.reachHours, t = clamp(clock, h0, h1), a = reach.mins[Math.floor(t)], b = reach.mins[Math.min(h1, Math.floor(t) + 1)], f = t - Math.floor(t);
    const ease = calm ? 1 : 1 - Math.exp(-dt * 7), now = reach.now;
    for (let i = 0; i < now.length; i++) { const want = lerp(a[i], b[i], f); now[i] = want < Infinity && now[i] < Infinity ? lerp(now[i], want, ease) : want; }
    reach.blend = calm ? 1 : Math.min(1, reach.blend + dt / 1.8);
  }
  /** Where a point that takes `mins` to reach is drawn: same direction, distance set by time. */
  function warp(x, y, mins, k) {
    const cx = M.stopX[reach.from], cy = M.stopY[reach.from], far = mins * reach.metresPerMin / (hyp(x, y, cx, cy) || 1);
    return [lerp(x, cx + (x - cx) * far, k), lerp(y, cy + (y - cy) * far, k)];
  }
  function drawReach(g, dt) {
    stepReach(dt);
    const k = smooth(reach.blend), hour = clamp(Math.round(clock), ...C.reachHours), [cx, cy] = W2S(M.stopX[reach.from], M.stopY[reach.from]), ring = mins => mins * reach.metresPerMin * cam.s;
    // The real map fades away: once roads are placed by time, parks and lakes would be in the wrong place.
    g.globalAlpha = k; g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, VW, VH);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, ring(C.reachMins), 0, Math.PI * 2); g.fill();
    const paths = BUCKET.map(() => new Path2D());
    for (let r = 0; r < M.n; r++) {
      const ta = reach.now[M.from[r]], tb = reach.now[M.to[r]];
      if (ta === Infinity || tb === Infinity) continue;
      const p = paths[bucketOf(M.filled[r * 24 + hour])];
      for (let i = M.start[r]; i < M.start[r + 1]; i++) {
        const [x, y] = W2S(...warp(M.X[i], M.Y[i], lerp(ta, tb, M.F[i]), k));
        i === M.start[r] ? p.moveTo(x, y) : p.lineTo(x, y);
      }
    }
    g.lineJoin = 'round'; g.lineWidth = clamp(cam.s * 45, 1.3, 3.6);
    for (const b of ORDER) { g.strokeStyle = BUCKET[b]; g.globalAlpha = 0.6 + 0.35 * strength(b); g.stroke(paths[b]); }
    g.globalAlpha = k; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const mins of [15, 30, 45, 60, 90]) {
      const main = mins === C.reachMins;
      g.strokeStyle = main ? '#1d1d1f' : 'rgba(110,110,115,.45)'; g.lineWidth = main ? 2 : 1;
      g.beginPath(); g.arc(cx, cy, ring(mins), 0, Math.PI * 2); g.stroke();
      label(g, `${mins} min`, cx, cy + ring(mins), main ? '#1d1d1f' : '#6e6e73');
    }
    g.globalAlpha = 1; pin(g, cx, cy, 7);
  }

  // ---------- Scene: jams ----------
  let quiet = null;               // every bus road in the map's own pale colours, so the map does not end in a square
  function drawJams(g) {
    if (!quiet || (!sameView(quiet.view) && performance.now() - movedAt >= 160)) {
      const path = new Path2D(), c = (quiet = blank()).c, w = clamp(cam.s * 60, 1.6, 4);
      for (let r = 0; r < M.n; r++) tracePath(path, r, 0);
      c.strokeStyle = '#dcd7cc'; c.lineWidth = w + 1.5; c.stroke(path); c.strokeStyle = '#fbfaf6'; c.lineWidth = w; c.stroke(path);
    }
    put(g, quiet);
    const a = Math.floor(clock) % 168, b = (a + 1) % 168, f = clock - Math.floor(clock), size = clamp(cam.s * 1500, 13, 64);
    g.save(); g.globalCompositeOperation = 'multiply';
    for (const j of D.jams) {
      const share = lerp(j[3][a], j[3][b], f) / 100, [x, y] = W2S(j.x, j.y);
      // Area, not width, follows the share, so a place jammed twice as often looks twice as big.
      const r = size * Math.sqrt(share);
      if (share < 0.02 || x < -r || y < -r || x > VW + r || y > VH + r) continue;
      const rgb = jamRgb(0.45 + 0.55 * share), glow = g.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, `rgba(${rgb},${0.45 + 0.5 * share})`); glow.addColorStop(0.35, `rgba(${rgb},${0.2 + 0.4 * share})`); glow.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = glow; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }

  // ---------- Names ----------
  function label(g, text, x, y, colour = '#3a3a3c') {
    g.font = `600 11px ${FONT}`; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.95)'; g.strokeText(text, x, y); g.fillStyle = colour; g.fillText(text, x, y);
  }
  function pin(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.lineWidth = r * 0.55; g.strokeStyle = '#1d1d1f'; g.stroke(); }
  function drawNames(g) {
    const taken = [];
    for (const p of D.places) {
      let x = M.stopX[p.stop], y = M.stopY[p.stop];
      if (scene === 'reach') { if (p.stop === reach.from || reach.now[p.stop] === Infinity) continue; [x, y] = warp(x, y, reach.now[p.stop], smooth(reach.blend)); }
      [x, y] = W2S(x, y); g.font = `600 11px ${FONT}`;
      const w = g.measureText(p.name).width;
      if (taken.some(t => Math.abs(t[1] - y) < 16 && x < t[0] + t[2] + 14 && t[0] < x + w + 14)) continue;
      taken.push([x, y, w]); pin(g, x, y, 3);
      g.textAlign = 'left'; g.textBaseline = 'middle'; label(g, p.name, x + 8, y);
    }
  }

  // ---------- The timeline: a chart you can drag ----------
  const bar = $('puTime'), tg = bar.getContext('2d');
  let TW = 0, TH = 0;
  /** Hours the current scene covers, as [first, last]. */
  const span = () => scene === 'jams' ? [0, 167.99] : scene === 'reach' ? C.reachHours : [0, 23.99];
  const padL = () => scene === 'jams' ? 30 : 4;
  const hourX = h => padL() + (TW - padL() - 4) * h / 24;
  function drawTime() {
    TW = bar.clientWidth; TH = bar.clientHeight;
    const w = Math.round(TW * dpr), h = Math.round(TH * dpr);
    if (bar.width !== w || bar.height !== h) { bar.width = w; bar.height = h; }
    tg.setTransform(dpr, 0, 0, dpr, 0, 0); tg.clearRect(0, 0, TW, TH); tg.font = `11px ${FONT}`; tg.textBaseline = 'alphabetic'; tg.fillStyle = '#6e6e73'; tg.textAlign = 'center';
    const floor = TH - 16, every = TW < 480 ? 6 : 3;
    if (scene === 'jams') { drawWeek(floor, every); return; }
    for (let i = 0; i <= 24; i += every) { tg.textAlign = i === 0 ? 'left' : i === 24 ? 'right' : 'center'; tg.fillText(hourText(i % 24), hourX(i), TH - 3); }
    // Speed wraps round midnight; Reach only covers the hours with enough buses.
    const values = scene === 'reach' ? reach.share : D.cityKmph, [h0, h1] = scene === 'reach' ? C.reachHours : [0, 24], at = i => values[i % 24], list = [];
    for (let i = h0; i <= h1; i++) list.push(at(i));
    const hi = Math.max(...list), lo = Math.min(...list), yOf = v => floor - 2 - v / hi * (floor - 22), ink = tg.createLinearGradient(hourX(h0), 0, hourX(h1), 0);
    for (let i = h0; i <= h1; i++) ink.addColorStop((i - h0) / (h1 - h0), scene === 'speed' ? `rgb(${toneRgb(tone(at(i)))})` : '#1a73e8');
    const trace = () => { tg.beginPath(); for (let i = h0; i <= h1; i++) tg.lineTo(hourX(i), yOf(at(i))); };
    trace(); tg.lineTo(hourX(h1), floor); tg.lineTo(hourX(h0), floor); tg.globalAlpha = 0.16; tg.fillStyle = ink; tg.fill(); tg.globalAlpha = 1;
    trace(); tg.strokeStyle = ink; tg.lineWidth = 2; tg.lineJoin = 'round'; tg.stroke();
    tg.strokeStyle = '#d9d5cb'; tg.lineWidth = 1; tg.beginPath(); tg.moveTo(hourX(0), floor); tg.lineTo(hourX(24), floor); tg.stroke();
    const t = clamp(clock, h0, h1), i = Math.floor(t), v = lerp(at(i), at(Math.min(h1, i + 1)), t - i), x = hourX(t), unit = scene === 'speed' ? ' km/h' : '%';
    tg.fillStyle = '#6e6e73'; tg.textAlign = 'center';
    for (const end of [hi, lo]) { const ex = clamp(hourX(h0 + list.indexOf(end)), 24, TW - 24); if (Math.abs(ex - x) > 70) tg.fillText(Math.round(end) + unit, ex, yOf(end) - 6); }
    tg.strokeStyle = '#1d1d1f'; tg.beginPath(); tg.moveTo(x, 14); tg.lineTo(x, floor); tg.stroke(); tg.fillStyle = '#1d1d1f';
    tg.beginPath(); tg.arc(x, yOf(v), 4.5, 0, Math.PI * 2); tg.fill(); tg.strokeStyle = '#fff'; tg.lineWidth = 1.5; tg.stroke();
    tg.font = `600 12px ${FONT}`; tg.textAlign = x > TW - 40 ? 'right' : x < 40 ? 'left' : 'center'; tg.fillText((scene === 'speed' ? at(i).toFixed(1) : Math.round(at(i))) + unit, x, 10);
  }
  /** The week as a grid: one row per day, one cell per hour. */
  function drawWeek(floor, every) {
    const rowH = floor / 7, cw = (TW - padL() - 4) / 24, at = Math.floor(clock) % 168;
    for (let i = 0; i < 168; i++) { tg.fillStyle = `rgb(${jamRgb(D.jamMean[i] / D.jamTop)})`; tg.fillRect(padL() + (i % 24) * cw + 1, Math.floor(i / 24) * rowH + 1, cw - 2, rowH - 2); }
    tg.fillStyle = '#6e6e73'; for (let h = 0; h < 24; h += every) tg.fillText(hourText(h), padL() + (h + 0.5) * cw, TH - 3);
    tg.textAlign = 'left'; DAYS.forEach((d, i) => tg.fillText(d.slice(0, 3), 0, (i + 0.5) * rowH + 4));
    tg.strokeStyle = '#1d1d1f'; tg.lineWidth = 2; tg.strokeRect(padL() + (at % 24) * cw, Math.floor(at / 24) * rowH, cw, rowH);
  }
  function setPlaying(on) { playing = on; $('puPlay').textContent = on ? '⏸' : '▶️'; $('puPlay').title = `${on ? 'Pause' : 'Play'} (Space)`; $('puPlay').setAttribute('aria-label', on ? 'Pause' : 'Play'); }
  function scrub(e) {
    if (!D) return;
    const box = bar.getBoundingClientRect(), f = clamp((e.clientX - box.left - padL()) / (TW - padL() - 4), 0, 0.9999);
    clock = scene === 'jams' ? clamp(Math.floor((e.clientY - box.top) / (TH - 16) * 7), 0, 6) * 24 + Math.floor(f * 24) : clamp(f * 24, ...span());
  }
  bar.addEventListener('pointerdown', e => { bar.setPointerCapture(e.pointerId); setPlaying(false); scrub(e); });
  bar.addEventListener('pointermove', e => { if (e.buttons) scrub(e); });
  $('puPlay').onclick = () => setPlaying(!playing);
  /** Space plays and pauses, arrows step by an hour (or a day). True if the key was used. */
  function key(e) {
    if (!D || e.metaKey || e.ctrlKey || e.altKey) return false;
    if (e.code === 'Space') { if (e.target.closest?.('button:focus-visible, summary:focus-visible')) return false; setPlaying(!playing); return true; }
    // In the week grid, up and down change the day.
    const by = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: scene === 'jams' ? -24 : 1, ArrowDown: scene === 'jams' ? 24 : -1 }[e.key];
    if (!by) return false;
    const [a, b] = span().map(Math.floor), size = b - a + 1;
    setPlaying(false); clock = a + ((Math.floor(clock) - a + by) % size + size) % size;
    return true;
  }

  // ---------- Panel ----------
  $('pulse').innerHTML = `<div class="btns seg"><button data-scene="speed">Speed</button><button data-scene="reach">Reach</button><button data-scene="jams">Jams</button></div>
    <div class="big" id="puClock">Loading…</div><div class="head" id="puFigure"></div><div class="sub" id="puSays"></div>
    <div id="puKey"></div><div id="puWorst"></div>
    <details id="puMore"><summary>Numbers and method</summary><div id="puTable"></div></details>`;
  let told = '';
  /** Say what this hour shows. Only touches the page when the hour or scene changes. */
  function tell() {
    const now = [scene, Math.floor(clock), reach.from].join();
    if (now === told) return; told = now;
    const h = Math.floor(clock) % 24, i = Math.floor(clock) % 168; let title = hourText(h), figure, says, worst = '';
    if (scene === 'speed') {
      const v = D.cityKmph[h], roads = num(D.roadsAt[h]);
      figure = `${v.toFixed(1)} km/h`;
      says = v === Math.min(...D.cityKmph) ? 'The slowest hour of the day for buses, stops and signals included.'
        : v === Math.max(...D.cityKmph) ? `The fastest hour, but only ${roads} stretches of road had a bus.` : `Typical bus speed, stops and signals included. Buses ran on ${roads} stretches of road.`;
    } else if (scene === 'reach') {
      const share = reach.share[clamp(h, ...C.reachHours)], best = Math.max(...reach.share.filter(v => v !== undefined)), bestAt = reach.share.indexOf(best);
      figure = `${Math.round(share)}% of stops`;
      says = `within ${C.reachMins} minutes on a bus from ${(D.stops[reach.from] || 'this stop').replace(/\(.*/, '')}. ${h === bestAt ? 'This is when the city is at its smallest.' : `At ${hourText(bestAt)} it is ${Math.round(best)}%.`} Tap the map to start from there.`;
    } else {
      const mean = D.jamMean[i];
      title = `${DAYS[Math.floor(i / 24)]} ${title}`; figure = `${mean.toFixed(mean < 10 ? 1 : 0)}% jammed`;
      says = mean === D.jamTop ? 'The worst hour of the week, on average across 558 places.' : 'How often a traffic police check found a jam, on average across 558 places.';
      const top = mean < 1 ? [] : [...D.jams].sort((a, b) => b[3][i] - a[3][i]).slice(0, 4);
      worst = top.map(j => `<div class="row two"><span title="${esc(j[0])}">${esc(j[0])}</span><em>${j[3][i]}%</em></div>`).join('');
    }
    $('puClock').textContent = title; $('puFigure').textContent = figure; $('puSays').textContent = says; $('puWorst').innerHTML = worst;
    for (const [k, v] of Object.entries({ min: Math.floor(span()[0]), max: Math.floor(span()[1]), now: Math.floor(clock), text: `${title}, ${figure}` })) bar.setAttribute('aria-value' + k, v);
  }
  function setScene(name) {
    const hour = clock % 24; scene = name; told = '';
    clock = name === 'jams' ? (hour + 48) % 168 : name === 'reach' ? clamp(hour, ...C.reachHours) : hour;
    for (const b of $('pulse').querySelectorAll('[data-scene]')) { b.classList.toggle('on', b.dataset.scene === name); b.setAttribute('aria-pressed', b.dataset.scene === name); }
    if (name === 'reach') { if (!reach.mins.length) reachFrom(D.places[0].stop); reach.blend = 0; }
    dashes = []; trail = null; hideTip();
    const ramp = f => Array.from({ length: 9 }, (_, i) => `rgb(${f(i / 8)})`).join();
    $('puKey').innerHTML = name === 'jams' ? `<i style="background:linear-gradient(90deg,${ramp(f => jamRgb(0.45 + 0.55 * f))})"></i><div><span>rarely jammed</span><span>always</span></div>`
      : `<i style="background:linear-gradient(90deg,${ramp(f => toneRgb(f * 2 - 1))})"></i><div><span>10</span><span>21</span><span>42+ km/h</span></div>`;
    if ($('puMore').open) fillTable();
  }
  $('pulse').addEventListener('click', e => { const b = e.target.closest('[data-scene]'); if (b && D) setScene(b.dataset.scene); });
  $('puMore').addEventListener('toggle', () => { if ($('puMore').open && D) fillTable(); });

  /** The same numbers as a table, plus how they were made. */
  function fillTable() {
    if (!reach.mins.length) reachFrom(D.places[0].stop);
    const date = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
    const week = h => ([0, 1, 2, 3, 4].reduce((n, d) => n + D.jamMean[d * 24 + h], 0) / 5).toFixed(1) + '%';
    $('puTable').innerHTML = `<div class="facts">
      <b>Speed:</b> typical BMTC bus speed between two stops, from ${D.speedsDays} days of GPS up to ${date(D.speedsUntil * 1000)}. The white dashes move at that speed, ${C.speedUp} times faster than real life. They are not recorded buses.<br>
      <b>Reach:</b> the quickest chain of those roads, with short walks between stops. Waiting is not counted, and a chain may need several buses, so real trips take longer. Roads without a bus in an hour are estimated.<br>
      <b>Jams:</b> share of Bengaluru Traffic Police's 15-minute checks that found a jam, ${date(D.jamPeriod[0])} to ${date(D.jamPeriod[1])}. In the week grid, the darkest hour is ${Math.round(D.jamTop)}%.</div>
      <table><thead><tr><th>Hour</th><th>Speed km/h</th><th>Stops in ${C.reachMins} min</th><th>Jams, Mon–Fri</th></tr></thead><tbody>
      ${D.cityKmph.map((v, h) => `<tr><th scope="row">${hourText(h)}</th><td>${v.toFixed(1)}</td><td>${reach.share[h] === undefined ? '–' : Math.round(reach.share[h]) + '%'}</td><td>${week(h)}</td></tr>`).join('')}</tbody></table>`;
  }

  // ---------- Pointer ----------
  const tip = $('puTip');
  function hideTip() { tip.style.display = 'none'; }
  /** The stop drawn nearest to a screen point in Reach, or -1. */
  function nearestStop(p) {
    let best = 60, at = -1;
    for (let i = 0; i < D.stops.length; i++) {
      if (reach.now[i] === Infinity || !D.stops[i]) continue;
      const [x, y] = W2S(...warp(M.stopX[i], M.stopY[i], reach.now[i], smooth(reach.blend))), d = hyp(x, y, p.x, p.y);
      if (d < best) { best = d; at = i; }
    }
    return at;
  }
  /** The road nearest to a screen point that had a bus at this hour, or -1. */
  function nearestStretch(p, hour) {
    const [wx, wy] = S2W(p.x, p.y); let best = 10 / cam.s, at = -1;
    for (let r = 0; r < M.n; r++) if (M.speed[r * 24 + hour]) for (let i = M.start[r]; i < M.start[r + 1] - 1; i++) {
      const dx = M.X[i + 1] - M.X[i], dy = M.Y[i + 1] - M.Y[i], f = clamp(((wx - M.X[i]) * dx + (wy - M.Y[i]) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = hyp(M.X[i] + dx * f, M.Y[i] + dy * f, wx, wy);
      if (d < best) { best = d; at = r; }
    }
    return at;
  }
  /** Explain what is under the pointer. Returns the mouse cursor to use. */
  function hover(p) {
    let html = '';
    if (p && D && scene === 'jams') {
      let best = 16, hit = null; for (const j of D.jams) { const [x, y] = W2S(j.x, j.y), d = hyp(x, y, p.x, p.y); if (d < best) { best = d; hit = j; } }
      if (hit) { const i = Math.floor(clock) % 168, peak = hit[3].indexOf(Math.max(...hit[3])); html = `<b>${esc(hit[0])}</b><br>Jammed in ${hit[3][i]}% of checks at this hour.<br>Worst: ${DAYS[Math.floor(peak / 24)]} ${hourText(peak % 24)}, ${hit[3][peak]}%.`; }
    } else if (p && D && scene === 'reach') {
      const s = nearestStop(p); if (s >= 0) html = `<b>${esc(D.stops[s])}</b><br>${Math.round(reach.now[s])} min on a bus`;
    } else if (p && D) {
      const h = Math.floor(clock) % 24, r = nearestStretch(p, h);
      if (r >= 0) { const all = [...M.speed.subarray(r * 24, r * 24 + 24)], slow = Math.min(...all.filter(Boolean)); html = `<b>${esc(D.stops[M.from[r]] || 'Unnamed stop')} → ${esc(D.stops[M.to[r]] || 'unnamed stop')}</b><br>${all[h].toFixed(1)} km/h at ${hourText(h)}.<br>Slowest: ${slow.toFixed(1)} km/h at ${hourText(all.indexOf(slow))}.`; }
    }
    if (!html) { hideTip(); return ''; }
    tip.innerHTML = html; tip.style.display = 'block';
    tip.style.left = clamp(p.x + 14, 8, VW - tip.offsetWidth - 8) + 'px'; tip.style.top = clamp(p.y + 16, 8, VH - tip.offsetHeight - 8) + 'px';
    return 'pointer';
  }
  /** A click or tap: Reach starts from that stop, the other scenes explain what is there. */
  function pick(p) {
    if (!D) return;
    if (scene !== 'reach') { hover(p); return; }
    const s = nearestStop(p); hideTip();
    if (s >= 0) { reachFrom(s); if ($('puMore').open) fillTable(); }
  }

  // ---------- Frame ----------
  let look = '', busyUntil = 0;
  /** False when the picture would not change, to save battery. */
  function needsDraw() {
    const t = performance.now(), here = [cam.s, cam.cx, cam.cy, VW, VH, dpr].join(), now = [here, camT.s, scene, clock, reach.from].join();
    if (here !== camKey) { camKey = here; movedAt = t; hideTip(); }
    if (now !== look) { look = now; busyUntil = t + 1500; }
    return !D || playing || t < busyUntil || (scene === 'speed' && !calm) || (scene === 'reach' && reach.blend < 1);
  }
  let lastAt = 0;
  function draw(g) {
    const t = performance.now(), dt = Math.min(0.1, (t - lastAt) / 1000); lastAt = t;
    if (!D) return;
    if (playing) { const [a, b] = span(); clock += dt / C.hourSecs[scene]; if (clock >= (scene === 'speed' ? 24 : scene === 'jams' ? 168 : b + 0.7)) clock = a; }
    if (scene === 'speed') drawSpeed(g, dt); else if (scene === 'reach') drawReach(g, dt); else drawJams(g);
    drawNames(g); drawTime(); tell();
  }

  /** Read the history file once, and prepare everything that does not depend on the hour. */
  async function load() {
    const reply = await fetch('data/pulse.json');
    if (!reply.ok) throw new Error(`pulse: ${reply.status}`);
    D = await reply.json();
    D.roadsAt = D.cityKmph.map((_, h) => D.roads.reduce((n, r) => n + (r[3][h] > 0), 0));
    D.jamMean = Array.from({ length: 168 }, (_, i) => D.jams.reduce((n, j) => n + j[3][i], 0) / D.jams.length); D.jamTop = Math.max(...D.jamMean);
    for (const j of D.jams) { j.x = toX(j[1] / 1e5); j.y = toY(j[2] / 1e5); }
    M = buildNetwork();
    D.places = PLACES.map(([name, lon, lat]) => {
      let best = Infinity, at = 0; M.stopX.forEach((x, i) => { const d = hyp(x, M.stopY[i], toX(lon), toY(lat)); if (d < best) { best = d; at = i; } });
      return { name, stop: at };
    });
    for (let h = 0; h < 24; h++) { choosePool(h); fullMetres = Math.max(fullMetres, pool.total); }
    setScene(scene);
  }

  setPlaying(playing);
  return {
    area, needsDraw, draw, hover, pick, key, quiet: true,
    open() {
      lastAt = performance.now();
      loading ??= load().catch(err => {
        console.error(err); D = null; loading = null;
        $('puClock').textContent = 'No bus history yet'; $('puSays').innerHTML = 'Fetch it with <code>python src/pipeline/bus_pulse.py</code>, then open this tab again.';
      });
    },
    close() { hideTip(); layers = []; trail = quiet = null; dashes = []; },
    state: { reach, setScene, setPlaying, get data() { return D; }, get net() { return M; }, get clock() { return clock; }, set clock(v) { clock = v; }, get scene() { return scene; }, get playing() { return playing; } },   // for checking from the console
  };
}
