// physics.js — car motion: acceleration, braking, steering, drift, off-track
// slowdown, boost pads, wall scrapes and car-to-car bumps.

import { TRACK_HALF, CAR_LENGTH, CAR_WIDTH, BOOST_PADS, clamp, angleDiff } from './config.js';
import { nearestOnTrack, pointAt, curvatureAhead } from './track.js';

const ACCEL = 560;       // px/s^2
const BRAKE = 980;
const REVERSE_MAX = 200;
const DRAG = 0.35;       // per-second drag factor
const OFFTRACK_MAX = 250;
const BOOST_ADD = 260;
const BOOST_TIME = 0.9;

export function createCar(driver, pace, gridIndex) {
  return {
    driver, pace,
    x: 0, y: 0, angle: 0,
    speed: 0, steer: 0,            // steer: -1..1 smoothed
    drift: 0,                      // 0..1, how hard the car is sliding
    offTrack: false,
    boost: 0,                      // seconds of boost left
    lap: 1, s: 0, progress: 0,
    lastS: 0, passedHalf: false,
    lapStart: 0, lapTimes: [], bestLap: 0,
    finished: false, finishTime: 0,
    trackIndex: 0,
    smoke: 0,                      // cooldown for smoke spawn
    sparks: 0,
    place: gridIndex + 1,
    wrongWay: false,
    boostFlash: 0,
    // Each driver holds a slightly different line through corners.
    lineOffset: [-28, -14, 0, 14, 28, -7][gridIndex % 6],
  };
}

// Place cars on the grid behind the start line, staggered two abreast.
// The player starts at the back (6th) and fights through the field.
export function placeOnGrid(cars, track) {
  const order = [...cars].sort((a, b) => (a.driver.player ? 1 : 0) - (b.driver.player ? 1 : 0));
  order.forEach((car, i) => {
    const row = Math.floor(i / 2);
    const side = i % 2 === 0 ? -1 : 1;
    const s = track.length - 46 - row * 62;
    const p = pointAt(track, s);
    const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
    car.x = p.x + nx * side * 30;
    car.y = p.y + ny * side * 30;
    car.angle = p.angle;
    car.speed = 0;
    car.s = s;
    car.lastS = s;
    car.trackIndex = 0;
    car.progress = s - track.length; // negative until the line is crossed
    car.place = i + 1;
  });
}

// Input: {throttle 0..1, brake 0..1, steer -1..1}
export function updateCar(car, input, dt, world) {
  const { track } = world;
  const top = car.pace.top * (car.boost > 0 ? 1.28 : 1);
  const onRoad = !car.offTrack;

  // --- longitudinal ---
  if (input.throttle > 0) {
    car.speed += ACCEL * input.throttle * dt * (onRoad ? 1 : 0.55);
  }
  if (input.brake > 0) {
    if (car.speed > 20) car.speed -= BRAKE * input.brake * dt;
    else car.speed -= ACCEL * 0.45 * input.brake * dt; // reverse
  }
  if (input.throttle === 0 && input.brake === 0) {
    car.speed -= car.speed * DRAG * dt;
    if (Math.abs(car.speed) < 4) car.speed = 0;
  }
  car.speed = clamp(car.speed, -REVERSE_MAX, top);
  if (!onRoad && car.speed > OFFTRACK_MAX) {
    car.speed -= (car.speed - OFFTRACK_MAX) * 2.2 * dt; // grass drag
  }

  // --- steering: sharper at low speed, drift when thrown in hard ---
  const spd = Math.abs(car.speed);
  const steerTarget = clamp(input.steer, -1, 1);
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 9);
  const wantDrift = Math.abs(car.steer) > 0.72 && spd > 380 && input.throttle > 0;
  car.drift += ((wantDrift ? 1 : 0) - car.drift) * Math.min(1, dt * (wantDrift ? 6 : 3.5));
  const grip = car.pace.grip * (1 - car.drift * 0.38);
  const turnRate = car.steer * (2.55 * grip) * clamp(spd / 240, 0, 1) * (car.speed < 0 ? -1 : 1);
  car.angle += turnRate * dt;

  // --- integrate: heading plus a sideways slide while drifting ---
  const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
  const slide = car.drift * 0.55 * spd;
  const sx = -fy * car.steer * slide, sy = fx * car.steer * slide;
  car.x += (fx * car.speed + sx * 0.35) * dt;
  car.y += (fy * car.speed + sy * 0.35) * dt;

  // --- track position, walls, boost ---
  const n = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  car.trackIndex = n.index;
  car.s = n.s;
  car.offTrack = n.dist > TRACK_HALF + 4;
  const limit = TRACK_HALF + 8;
  if (n.dist > limit) {
    // Scrape along the edge: push back inside, bleed speed, throw sparks.
    const nx = -Math.sin(n.angle), ny = Math.cos(n.angle);
    const over = n.dist - limit;
    const side = n.lateral >= 0 ? 1 : -1;
    car.x -= nx * side * over;
    car.y -= ny * side * over;
    if (spd > 180) {
      car.speed *= 1 - Math.min(0.5, dt * 2.4);
      if (car.sparks <= 0) { world.spawnSparks(car.x, car.y, 6); car.sparks = 0.12; }
    } else {
      car.speed *= 1 - Math.min(0.4, dt * 1.2);
    }
  }
  if (car.boost > 0) car.boost -= dt;
  if (car.boostFlash > 0) car.boostFlash -= dt;
  for (const pad of BOOST_PADS) {
    if (Math.abs(((car.s - pad.s + track.length * 1.5) % track.length) - track.length / 2) > track.length / 2 - pad.len / 2) continue;
    const ds = Math.abs(car.s - pad.s);
    if (ds < pad.len / 2 && Math.abs(n.lateral) < TRACK_HALF) {
      if (car.boost <= 0) {
        car.boost = BOOST_TIME;
        car.boostFlash = 0.5;
        car.speed = Math.min(car.speed + BOOST_ADD, top * 1.28);
        world.spawnSparks(car.x, car.y, 10);
      }
    }
  }

  // --- smoke + skid marks while drifting or locking up off-road ---
  car.smoke -= dt;
  car.sparks -= dt;
  if (car.drift > 0.45 && spd > 200 && car.smoke <= 0) {
    const bx = car.x - fx * CAR_LENGTH * 0.42, by = car.y - fy * CAR_LENGTH * 0.42;
    world.spawnSmoke(bx, by);
    world.addSkid(bx, by, car.angle, car.drift);
    car.smoke = 0.045;
  }

  // --- lap + progress ---
  const prev = car.lastS;
  car.lastS = car.s;
  if (prev > track.length * 0.75 && car.s < track.length * 0.25) {
    if (car.passedHalf) {
      const now = world.time;
      const lapTime = now - car.lapStart;
      car.lapTimes.push(lapTime);
      if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
      car.lap += 1;
      car.lapStart = now;
      car.passedHalf = false;
      if (car.lap > world.laps) {
        car.finished = true;
        car.finishTime = now;
      }
    }
  }
  if (car.s > track.length * 0.45 && car.s < track.length * 0.55) car.passedHalf = true;
  car.progress = (car.lap - 1) * track.length + car.s + (car.finished ? 0 : 0);
  if (car.finished) car.progress = world.laps * track.length + (car.finishTime || 0) * 0 + 100000 - car.finishTime;
  car.wrongWay = car.speed > 60 && Math.abs(angleDiff(car.angle, n.angle)) > 2.4;
}

// Simple circle bump between two cars.
export function collideCars(a, b, world) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = CAR_WIDTH + 6;
  if (d >= min || d < 0.01) return;
  const nx = dx / d, ny = dy / d;
  const push = (min - d) / 2;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  const rel = Math.abs(a.speed - b.speed);
  const avg = (a.speed + b.speed) / 2;
  a.speed = avg - rel * 0.12;
  b.speed = avg + rel * 0.12;
  if (rel > 120) {
    world.spawnSparks((a.x + b.x) / 2, (a.y + b.y) / 2, 8);
  }
}

// Target speed for a corner: slow when the road bends ahead, scaled by
// the driver's cornering factor so the field spreads out.
export function cornerSpeed(car, track) {
  const bend = curvatureAhead(track, car.s, 320);
  let base;
  if (bend > 1.15) base = 300;
  else if (bend > 0.7) base = 400;
  else if (bend > 0.35) base = 500;
  else return car.pace.top;
  return base * car.pace.corner;
}
