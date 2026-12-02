// ai.js — rival drivers and the autopilot used by staged screenshots.
// Every driver steers toward a point ahead on the centreline and brakes
// for corners; rivals get a small rubber-band so the pack stays close.

import { pointAt, curvatureAhead } from './track.js';
import { angleDiff, clamp } from './config.js';
import { cornerSpeed } from './physics.js';

function steerToward(car, track, lookAhead) {
  const target = pointAt(track, car.s + lookAhead);
  // Aim at the driver's own line, offset from the centreline.
  const nx = -Math.sin(target.angle), ny = Math.cos(target.angle);
  const tx = target.x + nx * car.lineOffset, ty = target.y + ny * car.lineOffset;
  const want = Math.atan2(ty - car.y, tx - car.x);
  return clamp(angleDiff(want, car.angle) * 1.9, -1, 1);
}

// One driver step: returns {throttle, brake, steer}.
export function driveCar(car, track, raceTime, playerProgress, isPlayer) {
  const look = 90 + Math.abs(car.speed) * 0.42;
  const steer = steerToward(car, track, look);
  let target = cornerSpeed(car, track);
  // Rubber-band: rivals behind the player push a little, leaders ease off.
  if (!isPlayer && playerProgress !== null) {
    const gap = playerProgress - car.progress;
    if (gap > 700) target *= 1.03;
    else if (gap < -900) target *= 0.98;
  }
  const brake = car.speed > target ? 1 : 0;
  const throttle = car.speed < target ? 1 : 0;
  return { throttle, brake, steer };
}

// The player's autopilot (used for staged screenshots and the attract mode):
// same driving, no rubber-band, slightly braver on the brakes.
export function autopilot(car, track) {
  const look = 100 + Math.abs(car.speed) * 0.45;
  const steer = steerToward(car, track, look);
  const target = cornerSpeed(car, track) * 1.02;
  return {
    throttle: car.speed < target ? 1 : 0,
    brake: car.speed > target ? 1 : 0,
    steer,
  };
}
