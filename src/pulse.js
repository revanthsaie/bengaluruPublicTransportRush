'use strict';
/*
 * The Pulse tab: how fast Bengaluru's buses move, on the game's map, in three scenes.
 *
 * Loaded by index.html the first time the tab is opened, and uses its map, camera and
 * helpers (W2S, LANDMARKS, cam, camT, clamp, hyp, $). The game never depends on this file.
 *
 * Typical (the start view) covers up to the last 8 weeks. The source only ever gives its last 7
 * days, so this tab saves one 7-day copy a week in the browser (IndexedDB) and shows the median of
 * the saved copies. data/pulse.json, made by src/pipeline/bus_pulse.py, is the first copy.
 *   Speed  roads coloured by the typical bus speed at each hour. The moving dashes travel at that
 *          measured speed, but they are NOT recorded buses.
 *   Reach  the same roads placed by riding time from one stop instead of by distance.
 *   Jams   how often traffic police found a jam at 558 places, for each hour of the week.
 *
 * Live asks reclaim.city's traffic API for the last 60 minutes, and again every 5 minutes while
 * the tab is open. "Now" is kept as a 25th hour (column NOW) beside the 24 typical ones, so the
 * scenes draw it like any other hour. In Live, Jams shows the traffic police's current alerts.
 */
const PULSE_CFG = {
  api: 'https://api.reclaim.city/traffic/v1/bengaluru',
  weekDays: 7, windowDays: 56,       // one copy a week; typical is the median of the copies this recent
  weekHours: [1, 5, 8, 12, 15, 18, 21],   // one answer only has roads with a bus in that hour, so ask for a few (as in bus_pulse.py)
  refreshSecs: 300, retrySecs: 60,   // the API asks callers not to poll faster than every 5 minutes
  firmBuses: 3,         // compare a road with its usual speed only if this many buses drove it
  farOff: 1.5,          // full colour when a road is this many times faster or slower than usual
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
  const FONT = '-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';

  const W = 25, NOW = 24;         // speeds per road: 24 typical hours, then the live one
  let D = null, M = null;         // the history file, and its roads in flat arrays
  let live = false, compare = false, L = null;   // Live on; colour by "than usual"; the newest live answer
  let loading = null;
  let scene = 'speed', clock = 8, playing = !calm;
  const reach = { from: null, mins: [], now: null, blend: 0, share: [], nowMins: null, nowShare: 0, metresPerMin: 250 };

  // Aim so the city sits in the free space: beside the panel on wide screens, between panel and timeline on phones.
  const fit = () => scaleFor(C.reveal);
  const area = {
    get centre() { return { x: -(VW > 640 ? clamp(VW - (VH - 150), 0, 300) / 2 / fit() : 0), y: (VW > 640 ? 34 : -50) / fit() }; },
    reveal: C.reveal, revealShown: C.reveal, zoomed: false,
  };

  const [LON0, LAT0] = DATA.origin, M_LAT = 110574, M_LON = 111320 * Math.cos(LAT0 * Math.PI / 180);   // as in build_city.py
  const toX = lon => (lon - LON0) * M_LON, toY = lat => (LAT0 - lat) * M_LAT;
  const lerp = (a, b, f) => a + (b - a) * f, smooth = f => f * f * (3 - 2 * f);
  const num = n => n.toLocaleString('en-IN');
  const hourText = h => `${h % 12 || 12} ${h < 12 ? 'am' : 'pm'}`;
  /** The column of speeds on screen: the live one, or the typical hour under the clock. */
  const column = () => live ? NOW : Math.floor(clock) % 24;
  /** Hours since Monday 0:00 in Bengaluru, whatever this computer's time zone is. */
  const weekNow = () => (Date.now() / 36e5 + 5.5 + 72) % 168;   // 1 Jan 1970 was a Thursday

  // ---------- Colour: slow is red, the usual speed is grey, fast is blue ----------
  const SLOW = [[233, 116, 74], [196, 42, 22]], MID = [170, 165, 156], FAST = [[86, 144, 220], [18, 84, 186]];
  const mix = (a, b, f) => a.map((v, i) => Math.round(lerp(v, b[i], f)));
  /** Position on the colour scale, -1 (slowest) to 1 (fastest). */
  const tone = kmph => { const u = clamp(Math.log(kmph / C.midKmph) / Math.log(2), -1, 1); return Math.sign(u) * Math.abs(u) ** 0.8; };
  const toneRgb = u => { const side = u < 0 ? SLOW : FAST, a = Math.abs(u); return a < 0.5 ? mix(MID, side[0], a * 2) : mix(side[0], side[1], a * 2 - 1); };
  const bucketOf = kmph => Math.round((tone(kmph) + 1) / 2 * (C.buckets - 1));
  const bucketOfRatio = f => Math.round((clamp(Math.log(f) / Math.log(C.farOff), -1, 1) + 1) / 2 * (C.buckets - 1));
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

  /** Tells one stop-to-stop road from another: its two end points and its length. */
  const endsKey = (flat, len) => [flat[0], flat[1], flat[flat.length - 2], flat[flat.length - 1], len].join();
  /** Turn the file's roads into flat arrays that are quick to draw and to walk along. */
  function buildNetwork() {
    const n = D.roads.length, X = [], Y = [], F = [], start = new Int32Array(n + 1), from = new Int32Array(n), to = new Int32Array(n);
    const metres = new Float32Array(n), speed = new Float32Array(n * W), filled = new Float32Array(n * W);
    const usual = new Float32Array(n), buses = new Uint16Array(n), byEnds = new Map();
    const stopX = new Float32Array(D.stops.length).fill(NaN), stopY = new Float32Array(D.stops.length).fill(NaN), out = D.stops.map(() => []);
    D.roads.forEach(([a, b, len, kmph, flat], r) => {
      const xs = [], ys = [], along = [0];
      for (let i = 0; i < flat.length; i += 2) { xs.push(toX(flat[i] / 1e5)); ys.push(toY(flat[i + 1] / 1e5)); }
      for (let i = 1; i < xs.length; i++) along.push(along[i - 1] + hyp(xs[i], ys[i], xs[i - 1], ys[i - 1]));
      const keep = thin(xs, ys, 10), total = along[along.length - 1] || 1;
      for (let i = 0; i < xs.length; i++) if (keep[i]) { X.push(xs[i]); Y.push(ys[i]); F.push(along[i] / total); }
      byEnds.set(endsKey(flat, len), r);
      start[r + 1] = X.length; from[r] = a; to[r] = b; metres[r] = len; out[a].push(r);
      if (isNaN(stopX[a])) { stopX[a] = xs[0]; stopY[a] = ys[0]; }
      if (isNaN(stopX[b])) { stopX[b] = xs[xs.length - 1]; stopY[b] = ys[ys.length - 1]; }
      // For hours without a bus, Reach uses the road's own speed shifted by how the whole city changes.
      let sum = 0, count = 0;
      kmph.forEach((v, h) => { if (v) { sum += v / D.cityKmph[h]; count++; } });
      for (let h = 0; h < 24; h++) { speed[r * W + h] = kmph[h]; filled[r * W + h] = kmph[h] || (count ? sum / count : 1) * D.cityKmph[h]; }
    });
    // Sideways direction at each point: traffic keeps left, so the two directions sit side by side.
    const NX = new Float32Array(X.length), NY = new Float32Array(X.length);
    for (let r = 0; r < n; r++) for (let i = start[r]; i < start[r + 1]; i++) {
      const a = Math.max(start[r], i - 1), b = Math.min(start[r + 1] - 1, i + 1), dx = X[b] - X[a], dy = Y[b] - Y[a], l = Math.hypot(dx, dy) || 1;
      NX[i] = dy / l; NY[i] = -dx / l;
    }
    return { n, X: Float32Array.from(X), Y: Float32Array.from(Y), F: Float32Array.from(F), NX, NY, start, from, to, metres, speed, filled, usual, buses, byEnds, stopX, stopY, out, walks: walkingLinks(stopX, stopY) };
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
      for (const r of M.out[st]) offer(M.to[r], mins + M.metres[r] / 1000 / M.filled[r * W + hour] * 60);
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
      reach.mins[h] = ridingMinutes(st, h); reach.share[h] = within(reach.mins[h]);
    }
    // One scale for all hours, chosen so the redrawn city is about as big as the real one.
    reach.mins[12].forEach((m, i) => { if (m > 5 && m < Infinity) pace.push(hyp(M.stopX[i], M.stopY[i], M.stopX[st], M.stopY[st]) / m); });
    reach.metresPerMin = pace.sort((a, b) => a - b)[pace.length >> 1] || 250;
    reachNow();
    reach.now ??= Float32Array.from(live && reach.nowMins || reach.mins[clamp(Math.round(clock), h0, h1)]);
  }
  const within = mins => mins.reduce((n, m) => n + (m <= C.reachMins), 0) / mins.length * 100;
  /** The same for the live speeds. */
  function reachNow() {
    if (!L) return;
    reach.nowMins = ridingMinutes(reach.from, NOW); reach.nowShare = within(reach.nowMins);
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
    for (let r = 0; r < M.n; r++) {
      const v = M.speed[r * W + hour];
      if (!v) continue;
      if (!(hour === NOW && compare)) groups[bucketOf(v)].push(r);
      else if (M.usual[r] && M.buses[r] >= C.firmBuses) groups[bucketOfRatio(v / M.usual[r])].push(r);
    }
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
    const h = column(), f = live ? 0 : clock - Math.floor(clock), busy = performance.now() - movedAt < 160, old = layers.findLast(l => l.done);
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
    for (let r = 0; r < M.n; r++) if (M.speed[r * W + hour] && M.start[r + 1] - M.start[r] > 1) { pool.total += M.metres[r]; pool.roads.push(r); pool.sum.push(pool.total); }
  }
  function spawn(d) {
    const want = Math.random() * pool.total; let lo = 0, hi = pool.sum.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (pool.sum[m] < want) lo = m + 1; else hi = m; }
    return Object.assign(d, { road: pool.roads[lo], f: Math.random(), i: -1, life: 1.5 + Math.random() * 4, px: NaN });
  }
  function drawDashes(g, dt, busy) {
    if (!trail || trail.view.VW !== VW || trail.view.VH !== VH || trail.view.dpr !== dpr) trail = blank();
    const c = trail.c, hour = column();
    if (busy) { c.clearRect(-C.margin, -C.margin, VW + 2 * C.margin, VH + 2 * C.margin); for (const d of dashes) d.px = NaN; return; }
    trail.view = viewOf();
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = `rgba(0,0,0,${1 - 0.8 ** (dt * 60)})`; c.fillRect(-C.margin, -C.margin, VW + 2 * C.margin, VH + 2 * C.margin);
    choosePool(hour);
    if (!pool.roads.length) { dashes = []; return; }
    const want = Math.round(C.dashes * (VW <= 640 ? 0.45 : 1) * Math.min(1, pool.total / fullMetres)), path = new Path2D(), off = offset();
    while (dashes.length < want) dashes.push(spawn({}));
    if (dashes.length > want) dashes.length = Math.max(want, dashes.length - 60);
    for (const d of dashes) {
      const v = M.speed[d.road * W + hour];
      d.life -= dt;
      if (!v || d.life < 0) { spawn(d); continue; }
      d.f += v / 3.6 * C.speedUp * dt / M.metres[d.road];
      if (d.f >= 1) {
        const ways = M.out[M.to[d.road]].filter(r => M.speed[r * W + hour] && M.to[r] !== M.from[d.road]);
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
    const [h0, h1] = C.reachHours, now24 = live && reach.nowMins, t = clamp(clock % 24, h0, h1), f = now24 ? 0 : t - Math.floor(t);
    const a = now24 || reach.mins[Math.floor(t)], b = now24 || reach.mins[Math.min(h1, Math.floor(t) + 1)];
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
    const k = smooth(reach.blend), hour = live && L ? NOW : clamp(Math.round(clock), ...C.reachHours), [cx, cy] = W2S(M.stopX[reach.from], M.stopY[reach.from]), ring = mins => mins * reach.metresPerMin * cam.s;
    // The real map fades away: once roads are placed by time, parks and lakes would be in the wrong place.
    g.globalAlpha = k; g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, VW, VH);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, ring(C.reachMins), 0, Math.PI * 2); g.fill();
    const paths = BUCKET.map(() => new Path2D());
    for (let r = 0; r < M.n; r++) {
      const ta = reach.now[M.from[r]], tb = reach.now[M.to[r]];
      if (ta === Infinity || tb === Infinity) continue;
      const p = paths[bucketOf(M.filled[r * W + hour])];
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
    if (live) { drawAlerts(g); return; }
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

  // ---------- Live: the newest hour, and the police's alerts ----------
  const ALERTS = { breakdown: ['🔧', 'Breakdown'], accident: ['💥', 'Accident'], congestion: ['🚗', 'Slow traffic'], diversion: ['↪️', 'Diversion'], closure: ['⛔', 'Road closed'], works: ['🚧', 'Road works'],
    waterlogging: ['💧', 'Waterlogging'], tree_fall: ['🌳', 'Fallen tree'], event: ['🎪', 'Event'], u_turn_change: ['↩️', 'U-turn change'], other: ['⚠️', 'Alert'] };
  /** The spot and the road lines of a GeoJSON shape, in map metres. */
  function shapeOf(geometry) {
    const parts = !geometry ? [] : geometry.type === 'GeometryCollection' ? geometry.geometries : [geometry], flat = ([lon, lat]) => [toX(lon), toY(lat)];
    const lines = parts.flatMap(p => p.type === 'LineString' ? [p.coordinates.map(flat)] : p.type === 'MultiLineString' ? p.coordinates.map(l => l.map(flat)) : []);
    const at = parts.find(p => p.type === 'Point');
    return { lines, at: at ? flat(at.coordinates) : lines[0]?.[lines[0].length >> 1] };
  }
  /** Put a live answer into column NOW and work out what depends on it. */
  function useLive(roads, city, alerts) {
    const { speed, filled, usual, buses } = M, at = city.freshness.source_updated * 1000, pace = []; let matched = 0;
    // Compare with the hour most of these 60 minutes fall in, not the hour it is now: around 8 am one hour makes a big difference.
    const h = Math.floor((at / 36e5 - 0.5 + 5.5) % 24);
    for (let r = 0; r < M.n; r++) speed[r * W + NOW] = usual[r] = buses[r] = 0;
    for (const f of roads.features) {
      if (!f?.geometry) continue;
      const p = f.properties, r = M.byEnds.get(endsKey(f.geometry.coordinates.flat().map(v => Math.round(v * 1e5)), p.length_m));
      if (r === undefined || !(p.speed_kmph_now > 0)) continue;
      matched++; speed[r * W + NOW] = p.speed_kmph_now; buses[r] = p.buses_last_hour; usual[r] = speed[r * W + h];
      if (usual[r] && buses[r] >= C.firmBuses) pace.push(p.speed_kmph_now / usual[r]);
    }
    // Reach needs every road: those without a bus now get their typical speed, shifted by how today differs.
    const shift = pace.sort((a, b) => a - b)[pace.length >> 1] || 1;
    for (let r = 0; r < M.n; r++) filled[r * W + NOW] = speed[r * W + NOW] || filled[r * W + h] * shift;
    L = {
      hour: h, kmph: city.median_kmph_now || null, matched, total: roads.features.length,
      firm: pace.length, slower: pace.filter(f => f < 0.9).length, faster: pace.filter(f => f > 1.1).length, at, got: Date.now(),
      noAlerts: !alerts, alerts: (alerts?.features || []).map(f => ({ ...f?.properties, ...shapeOf(f?.geometry), kind: Object.hasOwn(ALERTS, f?.properties?.type) ? ALERTS[f.properties.type] : ALERTS.other })).filter(a => a.at).sort((a, b) => b.start - a.start),
    };
    layers = layers.filter(l => l.hour !== NOW); pool = { hour: -1 }; dashes = [];
    if (reach.mins.length) reachNow();
  }
  let asking = false, askAt = 0, failed = false, shown = false;
  /** One answer from the API. */
  const ask = path => fetch(C.api + path, { signal: AbortSignal.timeout(60000) }).then(r => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); });
  /** Ask for the newest hour if Live is on screen and the last answer is old enough. */
  async function refresh() {
    if (!live || !shown || !D || asking || document.hidden || Date.now() < askAt) return;
    asking = true;
    try {
      const [roads, city, alerts] = await Promise.all([ask('/speeds?when=now&limit=20000'), ask('/speeds/city'), ask('/alerts').catch(() => null)]);   // speeds and Reach work without the alerts
      useLive(roads, city, alerts);
      failed = false; askAt = Date.now() + C.refreshSecs * 1000;
    } catch (err) { console.warn('live speeds', err); failed = true; askAt = Date.now() + C.retrySecs * 1000; }
    asking = false; told = look = '';
    if ($('puMore').open) fillTable();
  }
  setInterval(() => { if (live && shown) { clock = liveClock(); refresh(); } }, 5000);
  const liveClock = () => scene === 'jams' ? weekNow() : weekNow() % 24;
  /** Switch between Typical and Live. Typical carries on from the hour on screen. */
  function setLive(on) {
    if (on !== live) { live = on; if (on) setPlaying(false); setScene(scene); }
    refresh();
  }
  const sizeOfPin = () => clamp(cam.s * 260, 11, 17);
  function drawAlerts(g) {
    if (!L) return;
    const size = sizeOfPin(), path = new Path2D();
    for (const a of L.alerts) for (const line of a.lines) line.forEach((p, i) => i ? path.lineTo(...W2S(...p)) : path.moveTo(...W2S(...p)));
    g.lineJoin = g.lineCap = 'round'; g.strokeStyle = '#fff'; g.lineWidth = thick() + 4; g.stroke(path); g.strokeStyle = BUCKET[1]; g.lineWidth = thick() + 1; g.stroke(path);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // Long-running works first and smaller, so today's news lies on top.
    for (const a of [...L.alerts].reverse().sort((a, b) => isNews(a) - isNews(b))) {
      const [x, y] = W2S(...a.at), r = isNews(a) ? size : size * 0.75;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.lineWidth = isNews(a) ? 2.5 : 1.5; g.strokeStyle = isNews(a) ? BUCKET[1] : '#8e8a80'; g.stroke();
      g.font = `${r}px ${FONT}`; g.fillStyle = '#1d1d1f'; g.fillText(a.kind[0], x, y + 1);
    }
  }
  /** Happening now, rather than a works site or rule that has been there for weeks. */
  const isNews = a => L.got - a.start * 1000 < 3 * 864e5;
  const since = a => new Date(a.start * 1000).toLocaleString('en-IN', { day: 'numeric', month: 'short', ...(isNews(a) ? { hour: 'numeric', minute: '2-digit' } : { year: 'numeric' }), timeZone: 'Asia/Kolkata' });
  const placeOf = a => a.place && !/^no junction$/i.test(a.place) ? a.place.replace(/^BTP\d+ - /, '') : a.kind[1];
  const timeOf = t => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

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
      drawLandmark(g, p.name, ...W2S(x, y), taken);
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
    const now = live && L ? scene === 'reach' ? reach.nowShare : L.kmph : null;
    const hi = Math.max(...list, now ?? 0), top = Math.max(...list), lo = Math.min(...list), yOf = v => floor - 2 - v / hi * (floor - 22), ink = tg.createLinearGradient(hourX(h0), 0, hourX(h1), 0);
    for (let i = h0; i <= h1; i++) ink.addColorStop((i - h0) / (h1 - h0), scene === 'speed' ? `rgb(${toneRgb(tone(at(i)))})` : '#1a73e8');
    const trace = () => { tg.beginPath(); for (let i = h0; i <= h1; i++) tg.lineTo(hourX(i), yOf(at(i))); };
    trace(); tg.lineTo(hourX(h1), floor); tg.lineTo(hourX(h0), floor); tg.globalAlpha = 0.16; tg.fillStyle = ink; tg.fill(); tg.globalAlpha = 1;
    trace(); tg.strokeStyle = ink; tg.lineWidth = 2; tg.lineJoin = 'round'; tg.stroke();
    tg.strokeStyle = '#d9d5cb'; tg.lineWidth = 1; tg.beginPath(); tg.moveTo(hourX(0), floor); tg.lineTo(hourX(24), floor); tg.stroke();
    const t = clamp(live ? clock % 24 : clock, h0, h1), i = Math.floor(t), v = lerp(at(i), at(Math.min(h1, i + 1)), t - i), x = hourX(t), unit = scene === 'speed' ? ' km/h' : '%';
    tg.fillStyle = '#6e6e73'; tg.textAlign = 'center';
    for (const end of [top, lo]) { const ex = clamp(hourX(h0 + list.indexOf(end)), 24, TW - 24); if (Math.abs(ex - x) > 70) tg.fillText(Math.round(end) + unit, ex, yOf(end) - 6); }
    tg.strokeStyle = '#1d1d1f'; tg.beginPath(); tg.moveTo(x, 14); tg.lineTo(x, floor); tg.stroke(); tg.fillStyle = '#1d1d1f';
    tg.beginPath(); tg.arc(x, yOf(v), 4.5, 0, Math.PI * 2); tg.fill(); tg.strokeStyle = '#fff'; tg.lineWidth = 1.5; tg.stroke();
    tg.font = `600 12px ${FONT}`; tg.textAlign = x > TW - 40 ? 'right' : x < 40 ? 'left' : 'center'; const figure = now ?? at(i);
    if (now !== null) {   // the big dot is now; the curve stays the usual day
      tg.fillStyle = '#1a73e8'; tg.beginPath(); tg.arc(x, yOf(now), 5.5, 0, Math.PI * 2); tg.fill(); tg.strokeStyle = '#fff'; tg.lineWidth = 2; tg.stroke();
    }
    tg.fillText((now !== null ? 'Now ' : live ? 'Usually ' : '') + (scene === 'speed' ? figure.toFixed(1) : Math.round(figure)) + unit, x, 10);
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
    if (!D || live) return;         // Live is this one hour: only the Typical button leaves it
    const box = bar.getBoundingClientRect(), f = clamp((e.clientX - box.left - padL()) / (TW - padL() - 4), 0, 0.9999);
    clock = scene === 'jams' ? clamp(Math.floor((e.clientY - box.top) / (TH - 16) * 7), 0, 6) * 24 + Math.floor(f * 24) : clamp(f * 24, ...span());
  }
  bar.addEventListener('pointerdown', e => { bar.setPointerCapture(e.pointerId); setPlaying(false); scrub(e); });
  bar.addEventListener('pointermove', e => { if (e.buttons) scrub(e); });
  $('puPlay').onclick = () => { if (!live) setPlaying(!playing); };   // hidden in Live, where there is nothing to play yet
  /** Space plays and pauses, arrows step by an hour (or a day). True if the key was used. */
  function key(e) {
    if (!D || e.metaKey || e.ctrlKey || e.altKey) return false;
    if (e.code === 'Space') { if (e.target.closest?.('button:focus-visible, summary:focus-visible')) return false; $('puPlay').onclick(); return true; }
    // In the week grid, up and down change the day.
    const by = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: scene === 'jams' ? -24 : 1, ArrowDown: scene === 'jams' ? 24 : -1 }[e.key];
    if (!by) return false;
    if (live) return true;
    const [a, b] = span().map(Math.floor), size = b - a + 1;
    setPlaying(false); clock = a + ((Math.floor(clock) - a + by) % size + size) % size;
    return true;
  }

  // ---------- Panel ----------
  $('pulse').innerHTML = `<div class="btns seg" id="puMode"><button data-live="">Typical</button><button data-live="1">Live</button></div>
    <div class="btns seg"><button data-scene="speed">Speed</button><button data-scene="reach">Reach</button><button data-scene="jams">Jams</button></div>
    <div class="big" id="puClock">Loading…</div><div class="head" id="puFigure"></div><div class="sub" id="puSays"></div>
    <div class="btns seg" id="puCompare"><button data-compare="">km/h</button><button data-compare="1">Against usual</button></div>
    <div id="puKey"></div><div id="puWorst"></div>
    <div class="sub" id="puWeeks"></div>
    <details id="puMore"><summary>Numbers and method</summary><div id="puTable"></div></details>`;
  let told = '';
  const stopNamePlain = st => (D.stops[st] || 'this stop').replace(/\(.*/, '').trim(), stopName = st => esc(stopNamePlain(st));
  /** Say what this hour shows. Only touches the page when the hour or scene changes. */
  function tell() {
    const now = [scene, Math.floor(clock), reach.from, live, compare, L?.got, failed].join();
    if (now === told) return; told = now;
    const h = Math.floor(clock) % 24, i = Math.floor(clock) % 168; let title = hourText(h), figure, says, worst = '';
    if (live) [title, figure, says, worst] = tellLive();
    else if (scene === 'speed') {
      const v = D.cityKmph[h], roads = num(D.roadsAt[h]);
      figure = `${v.toFixed(1)} km/h`;
      says = v === Math.min(...D.cityKmph) ? 'The slowest hour of the day for buses, stops and signals included.'
        : v === Math.max(...D.cityKmph) ? `The fastest hour, but only ${roads} stretches of road had a bus.` : `Typical bus speed, stops and signals included. Buses ran on ${roads} stretches of road.`;
    } else if (scene === 'reach') {
      const share = reach.share[clamp(h, ...C.reachHours)], best = Math.max(...reach.share.filter(v => v !== undefined)), bestAt = reach.share.indexOf(best);
      figure = `${Math.round(share)}% of stops`;
      says = `within ${C.reachMins} minutes on a bus from ${stopNamePlain(reach.from)}. ${h === bestAt ? 'This is when the city is at its smallest.' : `At ${hourText(bestAt)} it is ${Math.round(best)}%.`} Tap the map to start from there.`;
    } else {
      const mean = D.jamMean[i];
      title = `${DAYS[Math.floor(i / 24)]} ${title}`; figure = `${mean.toFixed(mean < 10 ? 1 : 0)}% jammed`;
      says = mean === D.jamTop ? 'The worst hour of the week, on average across 558 places.' : 'How often a traffic police check found a jam, on average across 558 places.';
      const top = mean < 1 ? [] : [...D.jams].sort((a, b) => b[3][i] - a[3][i]).slice(0, 4);
      worst = top.map(j => `<div class="row two"><span title="${esc(j[0])}">${esc(j[0])}</span><em>${j[3][i]}%</em></div>`).join('');
    }
    $('puClock').textContent = title; $('puFigure').textContent = figure; $('puSays').innerHTML = live ? says : esc(says); $('puWorst').innerHTML = worst;
    for (const [k, v] of Object.entries({ min: Math.floor(span()[0]), max: Math.floor(span()[1]), now: Math.floor(clock), text: `${title}, ${figure}` })) bar.setAttribute('aria-value' + k, v);
  }
  /** The same for Live: [title, figure, sentence, list]. */
  function tellLive() {
    const trouble = failed ? ` <span class="warn">Can't reach the live source. Trying again every minute.</span>` : '';
    if (!L) return ['Now', failed ? '' : 'Asking for the last hour…', trouble, ''];
    const old = Date.now() - L.at > 30 * 60e3, end = `${old ? '<span class="warn">Old figures:</span> measured' : 'Measured'} up to ${timeOf(L.at)}.${trouble}`;
    if (scene === 'speed') {
      const usual = D.cityKmph[L.hour], hour = hourText(L.hour), gap = L.kmph ? Math.round((L.kmph / usual - 1) * 100) : null;
      const words = gap === null ? `The source gives no city-wide speed right now; usually ${usual.toFixed(1)} km/h at ${hour}` : Math.abs(gap) < 3 ? `About as fast as usual for ${hour}` : `${Math.abs(gap)}% ${gap < 0 ? 'slower' : 'faster'} than usual for ${hour} (${usual.toFixed(1)})`;
      const roads = compare ? `Of ${num(L.firm)} stretches with ${C.firmBuses} or more buses, ${num(L.slower)} are over 10% slower than usual and ${num(L.faster)} over 10% faster.` : `Buses ran on ${num(L.matched)} stretches in the last 60 minutes.`;
      return ['Now', gap === null ? 'No city speed' : `${L.kmph.toFixed(1)} km/h`, `${words}. ${roads} ${end}`, ''];
    }
    if (scene === 'reach') {
      const usual = reach.share[L.hour];
      return ['Now', `${Math.round(reach.nowShare)}% of stops`, `within ${C.reachMins} minutes on a bus from ${stopName(reach.from)}${usual === undefined ? '' : `, usually ${Math.round(usual)}% at ${hourText(L.hour)}`}. ${Math.round(L.matched / M.n * 100)}% of roads are measured live, the rest estimated. Tap the map to start from there. ${end}`, ''];
    }
    if (L.noAlerts) return ['Now', '', `<span class="warn">Can't reach the police alerts.</span> Trying again every 5 minutes.`, ''];
    const news = L.alerts.filter(isNews), rows = (news.length ? news : L.alerts).slice(0, 5);
    return ['Now', L.alerts.length === 1 ? '1 police alert' : `${L.alerts.length} police alerts`, L.alerts.length ? `${news.length ? `${news.length} from the last 3 days` : 'None from the last 3 days'}; the rest are long-running works and rules. Tap a pin for details.${trouble}` : `Bengaluru Traffic Police have no alert in force.${trouble}`,
      rows.map(a => `<div class="row alert"><span>${a.kind[0]} ${esc(placeOf(a))}</span></div>`).join('')];
  }
  function setScene(name) {
    const hour = clock % 24; scene = name; told = '';
    if (live) clock = liveClock();
    else clock = name === 'jams' ? (hour + 48) % 168 : name === 'reach' ? clamp(hour, ...C.reachHours) : hour;
    for (const b of $('pulse').querySelectorAll('[data-scene]')) { b.classList.toggle('on', b.dataset.scene === name); b.setAttribute('aria-pressed', b.dataset.scene === name); }
    for (const [attr, on] of [['live', live], ['compare', compare]]) for (const b of $('pulse').querySelectorAll(`[data-${attr}]`)) { const is = !!b.dataset[attr] === on; b.classList.toggle('on', is); b.setAttribute('aria-pressed', is); }
    $('pulse').querySelector('[data-scene=jams]').textContent = live ? 'Alerts' : 'Jams';
    $('puPlay').hidden = live; bar.classList.toggle('still', live); bar.setAttribute('aria-disabled', live);
    $('puCompare').hidden = !(live && name === 'speed');
    if (name === 'reach') { if (!reach.mins.length) reachFrom(reach.from ?? D.places[0].stop); reach.blend = 0; }
    dashes = []; trail = null; hideTip();
    const ramp = f => Array.from({ length: 9 }, (_, i) => `rgb(${f(i / 8)})`).join();
    $('puKey').innerHTML = live && name === 'jams' ? '' : live && compare && name === 'speed' ? `<i style="background:linear-gradient(90deg,${ramp(f => toneRgb(f * 2 - 1))})"></i><div><span>⅓ slower</span><span>as usual</span><span>½ faster</span></div>`
      : name === 'jams' ? `<i style="background:linear-gradient(90deg,${ramp(f => jamRgb(0.45 + 0.55 * f))})"></i><div><span>rarely jammed</span><span>always</span></div>`
      : `<i style="background:linear-gradient(90deg,${ramp(f => toneRgb(f * 2 - 1))})"></i><div><span>10</span><span>21</span><span>42+ km/h</span></div>`;
    if ($('puMore').open) fillTable();
  }
  $('pulse').addEventListener('click', e => { const b = e.target.closest('button');
    if (!b || !D) return;
    if (b.dataset.live !== undefined) setLive(!!b.dataset.live);
    else if (b.dataset.compare !== undefined) { compare = !!b.dataset.compare; layers = layers.filter(l => l.hour !== NOW); setScene(scene); }
    else if (b.dataset.scene) setScene(b.dataset.scene);
  });
  $('puMore').addEventListener('toggle', () => { if ($('puMore').open && D) fillTable(); });

  /** The same numbers as a table, plus how they were made. */
  function fillTable() {
    if (!reach.mins.length) reachFrom(reach.from ?? D.places[0].stop);
    const date = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
    const week = h => ([0, 1, 2, 3, 4].reduce((n, d) => n + D.jamMean[d * 24 + h], 0) / 5).toFixed(1) + '%';
    $('puTable').innerHTML = `<div class="facts">
      <b>Speed:</b> typical BMTC bus speed between two stops, from bus GPS between ${date(D.since * 1000)} and ${date(D.until * 1000)}. The source only keeps its last 7 days, so this tab saves a copy every week while you use it, and shows the median of the copies from the last ${C.windowDays / 7} weeks (${D.weeks} so far). They are kept in this browser only. The white dashes move at that speed, ${C.speedUp} times faster than real life. They are not recorded buses.<br>
      <b>Reach:</b> the quickest chain of those roads, with short walks between stops. Waiting is not counted, and a chain may need several buses, so real trips take longer. Roads without a bus in an hour are estimated.<br>
      <b>Jams:</b> share of Bengaluru Traffic Police's 15-minute checks that found a jam, ${date(D.jamPeriod[0])} to ${date(D.jamPeriod[1])}. In the week grid, the darkest hour is ${Math.round(D.jamTop)}%.<br>
      <b>Live:</b> BMTC bus speeds over the last 60 minutes, asked for every 5 minutes; the source updates them about every 10. "Usual" is the typical speed for the hour they were measured in. All days of the week count together, so Sundays often look faster. ${L ? `${num(L.total - L.matched)} of ${num(L.total)} live stretches are missing here, because the history file doesn't have them. ` : ''}Alerts are Bengaluru Traffic Police's own.</div>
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
    for (let r = 0; r < M.n; r++) if (M.speed[r * W + hour]) for (let i = M.start[r]; i < M.start[r + 1] - 1; i++) {
      const dx = M.X[i + 1] - M.X[i], dy = M.Y[i + 1] - M.Y[i], f = clamp(((wx - M.X[i]) * dx + (wy - M.Y[i]) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = hyp(M.X[i] + dx * f, M.Y[i] + dy * f, wx, wy);
      if (d < best) { best = d; at = r; }
    }
    return at;
  }
  /** Explain what is under the pointer. Returns the mouse cursor to use. */
  function hover(p) {
    let html = '';
    if (p && D && live && scene === 'jams') {
      let best = sizeOfPin() + 4, hit = null; for (const a of L?.alerts || []) { const [x, y] = W2S(...a.at), d = hyp(x, y, p.x, p.y); if (d < best) { best = d; hit = a; } }
      if (hit) { const text = (hit.text || '').trim(); html = `<b>${hit.kind[0]} ${esc(placeOf(hit))}</b><br>${hit.kind[1]}, since ${since(hit)}<br>${esc(text.length > 220 ? text.slice(0, 220) + '…' : text)}`; }
    } else if (p && D && scene === 'jams') {
      let best = 16, hit = null; for (const j of D.jams) { const [x, y] = W2S(j.x, j.y), d = hyp(x, y, p.x, p.y); if (d < best) { best = d; hit = j; } }
      if (hit) { const i = Math.floor(clock) % 168, peak = hit[3].indexOf(Math.max(...hit[3])); html = `<b>${esc(hit[0])}</b><br>Jammed in ${hit[3][i]}% of checks at this hour.<br>Worst: ${DAYS[Math.floor(peak / 24)]} ${hourText(peak % 24)}, ${hit[3][peak]}%.`; }
    } else if (p && D && scene === 'reach') {
      const s = nearestStop(p); if (s >= 0) html = `<b>${esc(D.stops[s])}</b><br>${Math.round(reach.now[s])} min on a bus`;
    } else if (p && D) {
      const h = column(), r = nearestStretch(p, h);
      if (r >= 0 && live) html = `<b>${esc(D.stops[M.from[r]] || 'Unnamed stop')} → ${esc(D.stops[M.to[r]] || 'unnamed stop')}</b><br>${M.speed[r * W + NOW].toFixed(1)} km/h in the last hour (${M.buses[r]} ${M.buses[r] === 1 ? 'bus' : 'buses'}).${M.usual[r] ? `<br>Usually ${M.usual[r].toFixed(1)} km/h at ${hourText(L.hour)}.` : ''}`;
      else if (r >= 0) { const all = [...M.speed.subarray(r * W, r * W + 24)], slow = Math.min(...all.filter(Boolean)); html = `<b>${esc(D.stops[M.from[r]] || 'Unnamed stop')} → ${esc(D.stops[M.to[r]] || 'unnamed stop')}</b><br>${all[h].toFixed(1)} km/h at ${hourText(h)}.<br>Slowest: ${slow.toFixed(1)} km/h at ${hourText(all.indexOf(slow))}.`; }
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
    const t = performance.now(), here = [cam.s, cam.cx, cam.cy, VW, VH, dpr].join(), now = [here, camT.s, scene, clock, reach.from, live, compare, L?.got].join();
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

  // ---------- The rolling window: one 7-day copy a week, kept in the browser ----------
  let jamsFile = null, newest = 0, canSave = true, adding = false, addAgainAt = 0;
  /** Do one thing with the saved copies; resolves once it is safely stored. */
  const saved = (mode, act) => new Promise((ok, fail) => {
    const ask = indexedDB.open('rush-hour-pulse', 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore('weeks', { keyPath: 'until' });
    ask.onerror = () => fail(ask.error);
    ask.onsuccess = () => {
      const db = ask.result; let t, result;
      try { t = db.transaction('weeks', mode); result = act(t.objectStore('weeks')); } catch (err) { db.close(); fail(err); return; }
      t.oncomplete = () => { db.close(); ok(result.result); };
      t.onabort = () => { db.close(); fail(t.error); };
    };
  });
  /** The copies that count: newest first, none older than the window, and none that share days with a newer one. */
  function inWindow(weeks) {
    const DAY = 86400, out = [];
    for (const w of [...weeks].sort((a, b) => b.until - a.until)) {
      if (!out.length || (out[0].until - w.until < (C.windowDays - 0.5) * DAY && out.at(-1).until - w.until > (C.weekDays - 0.5) * DAY)) out.push(w);
    }
    return out;
  }
  const median = list => { if (!list.length) return 0; list.sort((a, b) => a - b); const m = list.length >> 1; return list.length % 2 ? list[m] : (list[m - 1] + list[m]) / 2; };
  /** One history from several copies. Roads and stops are the newest copy's; every speed is the median over the copies that have it. */
  function combine(weeks) {
    const [first, ...older] = weeks, days = C.weekDays * 86400, about = { weeks: weeks.length, until: first.until, since: weeks.at(-1).until - days };
    if (!older.length) return { ...first, ...about };
    const byHour = lists => Array.from({ length: 24 }, (_, h) => median(lists.map(l => l[h]).filter(Boolean)));
    const past = older.map(w => new Map(w.roads.map(r => [endsKey(r[4], r[2]), r[3]])));
    return {
      ...first, ...about, cityKmph: byHour(weeks.map(w => w.cityKmph)),
      roads: first.roads.map(r => { const key = endsKey(r[4], r[2]); return [r[0], r[1], r[2], byHour([r[3], ...past.map(m => m.get(key)).filter(Boolean)]), r[4]]; }),
    };
  }

  /** Put a history on screen, and prepare everything that does not depend on the hour. */
  function prepare(weeks) {
    const before = D && reach.from !== null ? [M.stopX[reach.from], M.stopY[reach.from]] : null;
    D = { ...combine(weeks), jams: jamsFile.jams, jamPeriod: jamsFile.jamPeriod }; newest = D.until;
    D.roadsAt = D.cityKmph.map((_, h) => D.roads.reduce((n, r) => n + (r[3][h] > 0), 0));
    D.jamMean = Array.from({ length: 168 }, (_, i) => D.jams.reduce((n, j) => n + j[3][i], 0) / D.jams.length); D.jamTop = Math.max(...D.jamMean);
    for (const j of D.jams) { j.x = toX(j[1] / 1e5); j.y = toY(j[2] / 1e5); }
    M = buildNetwork();
    const stopAt = (x, y) => { let best = Infinity, at = 0; M.stopX.forEach((sx, i) => { const d = hyp(sx, M.stopY[i], x, y); if (d < best) { best = d; at = i; } }); return at; };
    D.places = LANDMARKS.map(([name, lon, lat]) => ({ name, stop: stopAt(toX(lon), toY(lat)) }));
    // Roads and stops are numbered anew, so forget everything that used the old numbers.
    layers = []; quiet = null; dashes = []; L = null; askAt = 0; fullMetres = 1; pool = { hour: -1 };
    Object.assign(reach, { from: before && stopAt(...before), mins: [], share: [], now: null, nowMins: null });
    for (let h = 0; h < 24; h++) { choosePool(h); fullMetres = Math.max(fullMetres, pool.total); }
    setScene(scene); tellWeeks();
    if ($('puMore').open) fillTable();
  }
  function tellWeeks(note = '') {
    const day = t => new Date(t * 1000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
    $('puWeeks').textContent = `Typical: ${day(D.since)} to ${day(D.until)}, ${D.weeks} of ${C.windowDays / 7} weeks.${note}`;
  }

  /** Read the first copy and the saved ones, show them, then look for a new week. */
  async function load() {
    const reply = await fetch('data/pulse.json', { cache: 'no-cache' });
    if (!reply.ok) throw new Error(`pulse: ${reply.status}`);
    jamsFile = await reply.json();
    const { cityKmph, stops, roads, speedsUntil: until } = jamsFile;
    let weeks = [{ until, cityKmph, stops, roads }];
    try {
      const kept = await saved('readonly', t => t.getAll());
      if (!kept.some(w => w.until === until)) { await saved('readwrite', t => t.put(weeks[0])); weeks.push(...kept); } else weeks = kept;
    } catch (err) { console.warn('cannot keep weekly copies in this browser', err); canSave = false; }
    prepare(inWindow(weeks));
    addWeek();
  }

  /** Once the newest copy is a week old, fetch the next one (about 8 MB), save it and show the longer history. */
  async function addWeek() {
    // Without storage there is nothing to build up, and the same 8 MB would be fetched at every visit.
    if (!D || !canSave || adding || Date.now() < addAgainAt || Date.now() / 1000 - newest < C.weekDays * 86400) return;
    adding = true; tellWeeks(' Adding the newest week…');
    try {
      const week = await fetchWeek();
      await saved('readwrite', t => t.put(week));
      navigator.storage?.persist?.().catch(() => {});       // ask the browser not to clear the copies when space runs low
      const all = await saved('readonly', t => t.getAll());
      await saved('readwrite', t => { let last = t.count(); for (const w of all) if (week.until - w.until > (C.windowDays + 14) * 86400) last = t.delete(w.until); return last; });
      prepare(inWindow(all)); if (live) refresh();
    } catch (err) {
      console.warn('weekly copy', err); addAgainAt = Date.now() + 10 * 60e3;
      tellWeeks(" Couldn't add the newest week; it will try again when you next open this tab.");
    }
    adding = false;
  }
  /** Ask for the source's last 7 days, in the same shape as data/pulse.json (see bus_pulse.py). */
  async function fetchWeek() {
    const found = new Map(), number = new Map(), stops = [], roads = [];
    for (const hour of C.weekHours) {
      for (const f of (await ask(`/speeds?when=typical&hour=${hour}&profile=1&limit=20000`)).features) found.set(f.properties.id, f);
      await new Promise(go => setTimeout(go, 1000));      // a small volunteer-run server: one request at a time
    }
    const city = await ask('/speeds/city');
    for (const [id, f] of found) {
      const p = f.properties, line = f.geometry.coordinates;
      if (p.length_m < 30 || line.length < 2) continue;
      const ends = id.split(':')[1].split('|').map((stop, i) => {
        if (!number.has(stop)) { number.set(stop, stops.length); stops.push((i ? p.to_stop : p.from_stop) || ''); }
        return number.get(stop);
      });
      roads.push([...ends, p.length_m, p.typical_kmph_by_hour.map(v => v || 0), line.flat().map(v => Math.round(v * 1e5))]);
    }
    // A thin answer would replace the whole road network, so refuse it.
    if (roads.length < D.roads.length * 0.7 || city.window_days !== C.weekDays || city.median_kmph_by_hour.some(v => !v)) throw new Error(`incomplete: ${roads.length} roads`);
    return { until: city.freshness.source_updated, cityKmph: city.median_kmph_by_hour, stops, roads };
  }

  setPlaying(playing);
  return {
    area, needsDraw, draw, hover, pick, key, quiet: true,
    open() {
      lastAt = performance.now(); shown = true; if (D) { setLive(live); addWeek(); }
      loading ??= load().catch(err => {
        console.error(err); D = null; loading = null;
        $('puClock').textContent = 'No bus history yet'; $('puSays').innerHTML = 'Fetch it with <code>python src/pipeline/bus_pulse.py</code>, then open this tab again.';
      });
    },
    close() { shown = false; hideTip(); layers = []; trail = quiet = null; dashes = []; },
    state: { reach, setScene, setPlaying, setLive, inWindow, combine, get live() { return L; }, get data() { return D; }, get net() { return M; }, get clock() { return clock; }, set clock(v) { clock = v; }, get scene() { return scene; }, get playing() { return playing; } },   // for checking from the console
  };
}
