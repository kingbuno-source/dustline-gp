// Dustline GP — track.js: the circuit. A closed Catmull-Rom spline through the
// control points is resampled into a dense polyline; every car, the AI and the
// HUD read position, curvature and lap progress from that one polyline.
import { TRACK_POINTS, TRACK_WIDTH, METRES_PER_UNIT } from './config.js';

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Resample the closed spline into evenly spaced points (~2 units apart).
function buildCentreline(points, step = 2) {
  const n = points.length;
  const dense = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n], p1 = points[i];
    const p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
    for (let k = 0; k < 16; k++) dense.push(catmull(p0, p1, p2, p3, k / 16));
  }
  // Walk the dense spline and emit a point every `step` units by linear
  // interpolation between dense points (picking the dense points themselves
  // would leave ~50-unit gaps on the long straight, and the lap/position
  // maths would quantise by that much).
  const out = [dense[0]];
  let acc = 0;
  let prev = dense[0];
  for (let i = 1; i <= dense.length; i++) {
    const b = dense[i % dense.length];
    let seg = Math.hypot(b[0] - prev[0], b[1] - prev[1]);
    let ax = prev[0], ay = prev[1];
    while (acc + seg >= step) {
      const t = (step - acc) / seg;
      ax = ax + (b[0] - ax) * t;
      ay = ay + (b[1] - ay) * t;
      out.push([ax, ay]);
      seg = Math.hypot(b[0] - ax, b[1] - ay);
      acc = 0;
    }
    acc += seg;
    prev = b;
  }
  return out;
}

export class Track {
  constructor() {
    this.points = buildCentreline(TRACK_POINTS);
    this.count = this.points.length;
    // Cumulative distance along the loop, and the heading at each sample.
    this.dist = new Array(this.count + 1).fill(0);
    for (let i = 1; i <= this.count; i++) {
      const a = this.points[i - 1], b = this.points[i % this.count];
      this.dist[i] = this.dist[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    this.length = this.dist[this.count];
    this.lengthKm = (this.length * METRES_PER_UNIT) / 1000;
    this.heading = this.points.map((p, i) => {
      const q = this.points[(i + 1) % this.count];
      return Math.atan2(q[1] - p[1], q[0] - p[0]);
    });
    // Curvature at each sample: heading change per unit of distance, smoothed.
    this.curve = this.points.map((_, i) => {
      const h0 = this.heading[(i - 4 + this.count) % this.count];
      const h1 = this.heading[(i + 4) % this.count];
      let dh = h1 - h0;
      while (dh > Math.PI) dh -= 2 * Math.PI;
      while (dh < -Math.PI) dh += 2 * Math.PI;
      return dh / (this.dist[Math.min(i + 4, this.count)] - this.dist[Math.max(i - 4, 0)] + 0.001);
    });
    // Start/finish: sample 0 sits on the start straight; the grid forms behind it.
    this.startIndex = 0;
    this.startPos = this.points[0];
    this.startHeading = this.heading[0];
  }

  // Point + heading at a distance s along the loop (wraps).
  sample(s) {
    s = ((s % this.length) + this.length) % this.length;
    let lo = 0, hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.dist[mid] < s) lo = mid + 1; else hi = mid;
    }
    const i = Math.max(0, Math.min(this.count - 1, lo - 1));
    const segLen = this.dist[i + 1] - this.dist[i] || 1;
    const t = (s - this.dist[i]) / segLen;
    const a = this.points[i], b = this.points[(i + 1) % this.count];
    return {
      x: a[0] + (b[0] - a[0]) * t,
      y: a[1] + (b[1] - a[1]) * t,
      heading: this.heading[i],
      curve: this.curve[i],
      index: i,
    };
  }

  // Nearest centreline sample to (x, y): returns distance along the loop, the
  // signed lateral offset (positive = left of travel) and the sample itself.
  // Coarse pass over every 8th sample, then a fine pass around the best.
  nearest(x, y, hint = 0) {
    let best = Math.max(0, Math.min(this.count - 1, hint | 0)), bestD = Infinity;
    for (let i = 0; i < this.count; i += 8) {
      const p = this.points[i];
      const d = (p[0] - x) ** 2 + (p[1] - y) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    for (let k = -10; k <= 10; k++) {
      const i = (best + k + this.count) % this.count;
      const p = this.points[i];
      const d = (p[0] - x) ** 2 + (p[1] - y) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    // If nothing was finite (NaN input), fall back to the start line.
    if (!Number.isFinite(bestD) || best < 0 || best >= this.count) best = 0;
    const s = this.points[best];
    const h = this.heading[best];
    // Signed lateral offset: cross product of heading with (point - sample).
    const lat = -(x - s[0]) * Math.sin(h) + (y - s[1]) * Math.cos(h);
    return { s: this.dist[best], index: best, lat, dist: Math.sqrt(bestD), heading: h };
  }

  // Is (x, y) on the asphalt? Half the track width, plus a small margin.
  onTrack(x, y, hint = 0) {
    const n = this.nearest(x, y, hint);
    return { inside: Math.abs(n.lat) < TRACK_WIDTH / 2, ...n };
  }

  // The racing line: centreline shifted toward the inside of the next corner,
  // so the AI brakes late, cuts in and powers out. `ahead` looks forward.
  racingPoint(s, ahead, skill) {
    const p = this.sample(s + ahead);
    const c = p.curve;
    const shift = Math.max(-1, Math.min(1, c * 900)) * TRACK_WIDTH * 0.26 * skill;
    return {
      x: p.x - Math.sin(p.heading) * shift,
      y: p.y + Math.cos(p.heading) * shift,
      heading: p.heading,
      curve: c,
    };
  }

  // A safe cornering speed for the curvature ahead (units/s).
  cornerSpeed(s, lookAhead) {
    let worst = 0;
    for (let d = 0; d < lookAhead; d += 24) {
      worst = Math.max(worst, Math.abs(this.sample(s + d).curve));
    }
    if (worst < 0.0004) return 64;
    return Math.max(24, Math.min(64, Math.sqrt(2.6 / worst)));
  }

  // Grid slot for car i (2 columns, on the start straight just past the
  // line, all pointing down the straight). Rows are 34 apart, more than a
  // car length, so nobody spawns overlapping the car ahead.
  gridSlot(i) {
    const row = Math.floor(i / 2), col = i % 2;
    const s = 40 + row * 34;
    const p = this.sample(s);
    const lat = (col === 0 ? -1 : 1) * TRACK_WIDTH * 0.22;
    return {
      x: p.x - Math.sin(p.heading) * lat,
      y: p.y + Math.cos(p.heading) * lat,
      heading: p.heading,
      s,
    };
  }

  // Bounding box of the whole circuit, for the minimap and camera framing.
  bounds() {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of this.points) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
    }
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }
}
