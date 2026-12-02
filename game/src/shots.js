// shots.js — deterministic staged scenes for the screenshots. Each scene
// plays the real rules forward from a fresh world with an autopilot, so
// every screenshot is a genuine render of the game, not a mock-up.

import { autopilot } from './ai.js';
import { updateCar, collideCars } from './physics.js';
import { pointAt } from './track.js';

const DT = 1 / 60;

// Run the world forward `steps` frames with every car on autopilot.
// `untilAllFinish` keeps going until every car has finished the race.
export function simulate(world, steps, untilAllFinish) {
  for (let i = 0; i < steps; i++) {
    world.time += DT;
    for (const car of world.cars) {
      const input = autopilot(car, world.track);
      updateCar(car, input, DT, world);
    }
    for (let a = 0; a < world.cars.length; a++) {
      for (let b = a + 1; b < world.cars.length; b++) collideCars(world.cars[a], world.cars[b], world);
    }
    world.updateParticles(DT);
    world.updatePlaces();
    if (untilAllFinish ? world.cars.every((c) => c.finished) : world.player.finished) break;
  }
}

// Set up one named scene on a fresh world. Called once at load in shot mode.
export function setupShot(world, scene) {
  const player = world.player;
  if (scene === 'start') {
    // On the grid, countdown showing the second light.
    world.state = 'countdown';
    world.countdown = 2;
    world.countdownT = 0.6;
    return;
  }
  if (scene === 'play') {
    // Mid-race: 14 seconds in, the pack bunched through the S-chicane.
    world.state = 'race';
    simulate(world, 14 * 60);
    world.message = '';
    return;
  }
  if (scene === 'drift') {
    // Drive until the player reaches the right hairpin, then throw the car
    // in hard so it drifts through the corner with smoke and skid marks.
    world.state = 'race';
    let guard = 0;
    while (guard++ < 60 * 40) {
      world.time += DT;
      for (const car of world.cars) updateCar(car, autopilot(car, world.track), DT, world);
      world.updateParticles(DT);
      world.updatePlaces();
      const s = player.s;
      if (s > 1450 && s < 1750 && Math.abs(player.speed) > 350) break;
    }
    // Hard left through the hairpin, throttle on: a real drift.
    for (let i = 0; i < 32; i++) {
      world.time += DT;
      updateCar(player, { throttle: 1, brake: 0, steer: -1 }, DT, world);
      for (const car of world.cars) {
        if (car !== player) updateCar(car, autopilot(car, world.track), DT, world);
      }
      world.updateParticles(DT);
      world.updatePlaces();
    }
    world.message = 'DRIFT!';
    world.messageColor = '#40e0d0';
    world.messageT = 99;
    return;
  }
  if (scene === 'end') {
    // A full 3-lap race, fast-forwarded, ending on the results screen.
    world.state = 'race';
    simulate(world, 60 * 240, true);
    world.state = 'finished';
    world.updatePlaces();
    return;
  }
}
