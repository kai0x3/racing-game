// config.js — constants for Harbor Lights Grand Prix: world, track shape,
// drivers, race rules. No logic here, only data other modules share.

// World size in pixels. The camera follows the player; the minimap shows all.
export const WORLD_W = 2600;
export const WORLD_H = 1700;

// Closed-loop centreline control points, in driving order. The start/finish
// straight runs along the bottom, then a right hairpin, a top straight with
// an S-chicane, a tight left hairpin, and a short run back to the line.
export const TRACK_POINTS = [
  [700, 1400], [1200, 1400], [1600, 1400], // start straight
  [1950, 1380], [2200, 1260], [2330, 1060], [2300, 820], // right hairpin
  [2140, 610], [1900, 490], [1550, 440], [1300, 500], // top straight
  [1150, 640], [1000, 560], [850, 460], // S-chicane (dip, then back up)
  [640, 580], [550, 880], [600, 1120], // left hairpin
  [480, 1330], // sweep back onto the start straight
];

export const TRACK_WIDTH = 124;
export const TRACK_HALF = TRACK_WIDTH / 2;
export const LAPS = 3;

// Boost pads sit on the start straight, measured in metres along the track
// from the start line. Driving over one adds a burst of speed.
export const BOOST_PADS = [
  { s: 420, len: 150 },
  { s: 900, len: 150 },
];

// The bridge crosses a harbour inlet on the right-hand side of the circuit.
export const BRIDGE_S = 1980; // track distance where the bridge sits
export const BRIDGE_LEN = 260;

// Six drivers: the player plus five rivals. Colour AND nose shape differ,
// so every car is recognisable at a glance.
export const DRIVERS = [
  { name: 'KAI',   color: '#ffd21f', dark: '#a67c00', nose: 'wedge',  player: true },
  { name: 'MARA',  color: '#e5484d', dark: '#8f1d20', nose: 'round',  player: false },
  { name: 'JUNO',  color: '#3e8ef7', dark: '#17457f', nose: 'flat',   player: false },
  { name: 'PIKE',  color: '#46c26a', dark: '#1d6b34', nose: 'wedge',  player: false },
  { name: 'SABLE', color: '#9b6bff', dark: '#4d2a9e', nose: 'round',  player: false },
  { name: 'ORIN',  color: '#ff7a1a', dark: '#9e4a00', nose: 'flat',   player: false },
];

// Per-driver pace: top speed (px/s), cornering grip and a corner-speed
// factor, so the field spreads out over a race instead of parading.
export const DRIVER_PACE = [
  { top: 640, grip: 1.00, corner: 1.00 },
  { top: 622, grip: 0.98, corner: 0.97 },
  { top: 606, grip: 0.97, corner: 0.95 },
  { top: 592, grip: 0.96, corner: 0.93 },
  { top: 578, grip: 0.95, corner: 0.91 },
  { top: 564, grip: 0.94, corner: 0.89 },
];

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

// Deterministic RNG so staged screenshots reproduce exactly.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }

// Wrap an angle to [-PI, PI].
export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// km/h shown on the speedometer for a speed in px/s.
export function kmh(speed) { return Math.round(Math.abs(speed) * 0.34); }

export function formatTime(seconds) {
  if (!isFinite(seconds) || seconds < 0) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
}

export function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return n + 'th';
}
