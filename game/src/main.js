// main.js — game entry: world state, the loop, state machine (title,
// countdown, race, paused, finished) and the shot-mode hook for screenshots.

import { DRIVERS, DRIVER_PACE, LAPS, clamp } from './config.js';
import { buildTrack, buildDecor } from './track.js';
import { createCar, placeOnGrid, updateCar, collideCars } from './physics.js';
import { driveCar, autopilot } from './ai.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { setupShot } from './shots.js';

const canvas = document.getElementById('game');
const renderer = createRenderer(canvas);
const input = createInput();
input.attach(canvas);
const audio = createAudio();

const DT = 1 / 60;

function createWorld() {
  const track = buildTrack();
  const cars = DRIVERS.map((d, i) => createCar(d, DRIVER_PACE[i], i));
  const world = {
    track,
    decor: buildDecor(track),
    cars,
    player: cars[0],
    attractCar: cars[0],
    laps: LAPS,
    state: 'title',        // title | countdown | race | paused | finished
    time: 0,
    countdown: 3,
    countdownT: 0,
    message: '',
    messageColor: '#ffd21f',
    messageT: 0,
    muted: false,
    smoke: [], sparks: [], skids: [],
    shotMode: null,

    spawnSmoke(x, y) {
      if (this.smoke.length > 120) this.smoke.shift();
      this.smoke.push({ x, y, r: 9 + Math.random() * 8, alpha: 0.7, life: 1.1 });
    },
    spawnSparks(x, y, n) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        this.sparks.push({ x, y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, life: 0.4 });
      }
      audio.thud();
    },
    addSkid(x, y, angle, strength) {
      const dx = Math.cos(angle) * 14, dy = Math.sin(angle) * 14;
      this.skids.push({ x1: x - dx, y1: y - dy, x2: x + dx, y2: y + dy, alpha: 0.68 });
      if (this.skids.length > 700) this.skids.splice(0, this.skids.length - 700);
    },
    updateParticles(dt) {
      for (const p of this.smoke) { p.r += dt * 26; p.alpha -= dt * 0.55; }
      this.smoke = this.smoke.filter((p) => p.alpha > 0);
      for (const p of this.sparks) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
      this.sparks = this.sparks.filter((p) => p.life > 0);
      for (const s of this.skids) s.alpha -= dt * 0.012;
      this.skids = this.skids.filter((s) => s.alpha > 0.06);
      if (this.messageT > 0) this.messageT -= dt;
    },
    updatePlaces() {
      const order = [...this.cars].sort((a, b) => b.progress - a.progress);
      order.forEach((car, i) => { car.place = i + 1; });
      const leader = order[0];
      this.attractCar = leader;
      // Final-lap callout, once.
      if (this.state === 'race' && this.player.lap === LAPS && !this.player.finished && !this._finalCalled) {
        this._finalCalled = true;
        this.message = 'FINAL LAP!';
        this.messageColor = '#ffd21f';
        this.messageT = 2.5;
      }
      // Everyone home: close the race.
      if (this.state === 'race' && this.player.finished) {
        this.state = 'finished';
        this.message = '';
      }
    },
    showMessage(text, color, seconds) {
      this.message = text;
      this.messageColor = color || '#ffd21f';
      this.messageT = seconds || 2;
    },
  };
  placeOnGrid(cars, track);
  return world;
}

let world = createWorld();

// --- shot mode: ?shot=start|play|drift|end&seed=1 -----------------------
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  world.shotMode = shot;
  // Screenshots show the bare canvas, exactly 1280x800, no page chrome.
  const hint = document.querySelector('.hint');
  if (hint) hint.style.display = 'none';
  const stage = document.querySelector('.stage');
  if (stage) stage.style.padding = '0';
  canvas.style.width = '1280px';
  canvas.style.height = '800px';
  world.state = 'race';
  world.time = 0;
  for (const car of world.cars) { car.lapStart = 0; }
  setupShot(world, shot);
  // Render one frame immediately so the first paint is already the scene.
  renderer.drawWorld(world);
  if (world.state === 'race' || world.state === 'countdown') renderer.drawHUD(world);
  if (world.state === 'countdown') renderer.drawCountdown(world);
  if (world.state === 'finished') renderer.drawResults(world);
}

// --- race control --------------------------------------------------------
function startRace() {
  world = createWorld();
  world.state = 'countdown';
  world.countdown = 3;
  world.countdownT = 1;
  audio.ensure();
  audio.beep(false);
}

function togglePause() {
  if (world.state === 'race') world.state = 'paused';
  else if (world.state === 'paused') world.state = 'race';
}

// --- main loop -----------------------------------------------------------
let last = performance.now();
let acc = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.25) dt = 0.25;

  // Shot mode: frozen scene, just keep painting it.
  if (world.shotMode) {
    renderer.drawWorld(world);
    if (world.state === 'race' || world.state === 'countdown') renderer.drawHUD(world);
    if (world.state === 'countdown') renderer.drawCountdown(world);
    if (world.state === 'finished') renderer.drawResults(world);
    return;
  }

  // Global keys.
  if (input.pressed('m') && !frame._mHeld) { world.muted = audio.toggleMute(); frame._mHeld = true; }
  if (!input.pressed('m')) frame._mHeld = false;
  if (input.pressed('p') && !frame._pHeld) { togglePause(); frame._pHeld = true; }
  if (!input.pressed('p')) frame._pHeld = false;
  if (input.pressed('r') && !frame._rHeld) { startRace(); frame._rHeld = true; }
  if (!input.pressed('r')) frame._rHeld = false;

  const clicked = input.consumeClick();
  const wantStart = input.pressed('enter') || clicked;

  if (world.state === 'title') {
    // Attract mode: the field circulates on autopilot behind the title.
    acc += dt;
    while (acc >= DT) {
      acc -= DT;
      world.time += DT;
      for (const car of world.cars) updateCar(car, autopilot(car, world.track), DT, world);
      for (let a = 0; a < world.cars.length; a++) {
        for (let b = a + 1; b < world.cars.length; b++) collideCars(world.cars[a], world.cars[b], world);
      }
      world.updateParticles(DT);
      world.updatePlaces();
      // Loop the demo forever.
      for (const car of world.cars) {
        if (car.lap > 1) {
          car.lap = 1; car.lapTimes = []; car.bestLap = 0;
          car.progress = car.s - world.track.length;
        }
      }
    }
    if (wantStart) startRace();
    renderer.drawWorld(world);
    renderer.drawTitle(world);
    return;
  }

  if (world.state === 'countdown') {
    acc += dt;
    while (acc >= DT) {
      acc -= DT;
      world.countdownT -= DT;
      if (world.countdownT <= 0) {
        world.countdown -= 1;
        if (world.countdown <= 0) {
          world.state = 'race';
          world.time = 0;
          for (const car of world.cars) car.lapStart = 0;
          world.showMessage('GO!', '#46c26a', 1.2);
          audio.beep(true);
        } else {
          world.countdownT = 1;
          audio.beep(false);
        }
      }
    }
    renderer.drawWorld(world);
    renderer.drawHUD(world);
    renderer.drawCountdown(world);
    return;
  }

  if (world.state === 'paused') {
    renderer.drawWorld(world);
    renderer.drawHUD(world);
    renderer.drawPaused();
    return;
  }

  if (world.state === 'finished') {
    if (wantStart || input.pressed('r')) startRace();
    renderer.drawWorld(world);
    renderer.drawResults(world);
    return;
  }

  // Racing.
  acc += dt;
  let steps = 0;
  while (acc >= DT && steps < 5) {
    acc -= DT;
    steps += 1;
    world.time += DT;
    const p = world.player;
    const wasBoost = p.boost > 0;
    updateCar(p, input.drive(), DT, world);
    if (!wasBoost && p.boost > 0) { audio.whoosh(); world.showMessage('BOOST!', '#40e0d0', 1); }
    for (const car of world.cars) {
      if (car === p) continue;
      updateCar(car, driveCar(car, world.track, world.time, p.progress, false), DT, world);
    }
    for (let a = 0; a < world.cars.length; a++) {
      for (let b = a + 1; b < world.cars.length; b++) collideCars(world.cars[a], world.cars[b], world);
    }
    world.updateParticles(DT);
    world.updatePlaces();
    audio.engine(clamp(Math.abs(p.speed) / 640, 0, 1), p.drift);
  }
  renderer.drawWorld(world);
  renderer.drawHUD(world);
}

requestAnimationFrame(frame);
