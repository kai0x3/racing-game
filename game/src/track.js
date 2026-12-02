// track.js — the circuit: a smoothed closed centreline, distance queries,
// lap/progress maths, and the decoration layout (trees, stands, tyre stacks).

import { TRACK_POINTS, TRACK_HALF, mulberry32, clamp } from './config.js';

// Catmull-Rom spline through the control points, closed loop.
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const samples = [];
  const PER_SEG = 18;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let k = 0; k < PER_SEG; k++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, k / PER_SEG);
      samples.push({ x, y, angle: 0, s: 0 });
    }
  }
  // Heading per sample, then arc length.
  let length = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i], b = samples[(i + 1) % samples.length];
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
    a.s = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return { samples, length, count: samples.length };
}

// Nearest centreline sample to a point. Coarse scan then local refine.
export function nearestOnTrack(track, x, y, hint = -1) {
  const { samples, count } = track;
  let best = -1, bestD = Infinity;
  if (hint >= 0) {
    // Search a window around the previous answer first (cars move little).
    for (let o = -24; o <= 24; o++) {
      const i = (hint + o + count) % count;
      const dx = samples[i].x - x, dy = samples[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    if (bestD < 90 * 90) return finish(track, best, x, y, bestD);
  }
  for (let i = 0; i < count; i += 2) {
    const dx = samples[i].x - x, dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return finish(track, best, x, y, bestD);
}

function finish(track, best, x, y, bestD) {
  const { samples, count } = track;
  // Refine between neighbours for a smoother lateral offset.
  for (const i of [(best - 1 + count) % count, (best + 1) % count]) {
    const dx = samples[i].x - x, dy = samples[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  const smp = samples[best];
  const nx = -Math.sin(smp.angle), ny = Math.cos(smp.angle); // left normal
  const lateral = (x - smp.x) * nx + (y - smp.y) * ny;
  return { index: best, s: smp.s, dist: Math.sqrt(bestD), lateral, angle: smp.angle };
}

// Point on the centreline at arc distance s (wraps).
export function pointAt(track, s) {
  const { samples, length, count } = track;
  s = ((s % length) + length) % length;
  let lo = 0, hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= s) lo = mid; else hi = mid - 1;
  }
  const a = samples[lo], b = samples[(lo + 1) % count];
  const seg = (b.s - a.s + length) % length || 1;
  const t = clamp((s - a.s) / seg, 0, 1);
  return {
    x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
    angle: a.angle + ((b.angle - a.angle + Math.PI * 3) % (Math.PI * 2) - Math.PI) * t,
  };
}

// How sharply the road bends ahead of arc distance s (0 = straight).
export function curvatureAhead(track, s, look) {
  const a = pointAt(track, s + 10).angle;
  const b = pointAt(track, s + look).angle;
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

// Decorations placed once, kept off the asphalt: trees, tyre stacks,
// grandstands along the start straight, and the harbour water + bridge.
export function buildDecor(track) {
  const rng = mulberry32(20261203);
  const trees = [], tyres = [], stands = [], cones = [];
  const clear = (x, y, margin) => {
    if (x < 40 || y < 40 || x > 2560 || y > 1660) return false;
    const n = nearestOnTrack(track, x, y);
    return n.dist > TRACK_HALF + margin;
  };
  // Trees scattered around the infield and outside the circuit.
  for (let i = 0; i < 260; i++) {
    const x = 60 + rng() * 2480, y = 60 + rng() * 1580;
    if (clear(x, y, 26)) trees.push({ x, y, r: 12 + rng() * 14, hue: rng() });
  }
  // Tyre stacks guard the outside of the two hairpins.
  const hairpins = [560, 1560, 2050, 2500];
  for (const s of hairpins) {
    for (let k = -2; k <= 2; k++) {
      const p = pointAt(track, s + k * 55);
      const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
      const side = k % 2 === 0 ? 1 : -1;
      const x = p.x + nx * side * (TRACK_HALF + 26);
      const y = p.y + ny * side * (TRACK_HALF + 26);
      if (clear(x, y, 6)) tyres.push({ x, y, r: 13 });
    }
  }
  // Grandstands face the start straight from the infield side.
  for (let i = 0; i < 4; i++) {
    stands.push({ x: 620 + i * 330, y: 1272, w: 280, h: 52 });
  }
  // Cones mark the chicane entry.
  for (const s of [2320, 2380, 2440]) {
    const p = pointAt(track, s);
    const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
    cones.push({ x: p.x + nx * (TRACK_HALF - 8), y: p.y + ny * (TRACK_HALF - 8) });
  }
  return { trees, tyres, stands, cones };
}
