# Harbor Lights Grand Prix

[![Best Racing Game](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/kai0x3/racing-game/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/kai0x3/racing-game/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

An original top-down 2D circuit racer. Six cars, three laps around a harbour
circuit: a long start straight with boost pads, a right hairpin, a top
straight with an S-chicane, a tight left hairpin, and a bridge over a harbour
inlet. Brake early, drift the hairpins, and mind the grass — it is slow.

## How to play

Serve the game and open it in a desktop browser:

```sh
node serve.ts
# open http://localhost:8080/
```

- **↑ / W** accelerate, **↓ / S** brake and reverse, **← → / A D** steer
- **P** pause, **R** restart, **M** mute, **Enter** or click to start
- Mouse: click the canvas to start the race

You start 6th on the grid. The HUD (kept off the road, along the top) shows
your position out of 6, the lap, race time, last and best lap, and a speed
readout in km/h. A minimap in the bottom-right corner tracks the whole field.

## Features

- A closed circuit with a memorable shape: hairpins, an S-curve chicane, a
  long straight and a bridge section, with curbs, grass and sand runoff,
  grandstands, trees and tyre stacks
- 3 laps against 5 AI rivals, each with its own colour, nose silhouette and
  pace, with rubber-banding so the pack stays close
- Car physics: acceleration, braking, steering that rewards braking early
  into corners, drift with tyre smoke and skid marks, off-track slowdown,
  boost pads, wall scrapes with sparks and car-to-car bumps
- Countdown start with lights (3-2-1-GO), pause, restart, mute
- Synthesised WebAudio engine, skid, scrape and boost sounds — no audio files
- Title screen with a live attract-mode race, lap times, best lap, position
  tower and a results table with the full finishing order
- Deterministic staged screenshots: `?shot=start|play|drift|end&seed=1`
  plays the real rules forward from a fresh world with an autopilot, so every
  screenshot is a genuine render of the game

## How the screenshots were staged

The four screenshots are real renders of the game's own code, taken in a
headless browser from the `?shot=` scenes in `game/src/shots.js`:

1. `1-start.jpg` — the grid at the countdown, second light lit
2. `2-play.jpg` — mid-race, 14 seconds in, the pack through the chicane
3. `3-drift.jpg` — the player car drifting through the right hairpin, with
   smoke and fresh skid marks
4. `4-finish.jpg` — the results screen after a full 3-lap race

Each scene is produced by running the game's own physics and AI forward from
a fresh world with a fixed seed — nothing is posed by hand.

## Structure

- `game/index.html`, `game/style.css` — page shell
- `game/src/config.js` — track shape, drivers, race rules
- `game/src/track.js` — circuit spline, distance queries, decorations
- `game/src/physics.js` — car motion, drift, collisions, laps
- `game/src/ai.js` — rival drivers and the autopilot
- `game/src/input.js` — keyboard and mouse
- `game/src/audio.js` — synthesised WebAudio sounds
- `game/src/render.js` — all drawing: track, cars, HUD, screens
- `game/src/shots.js` — deterministic staged screenshot scenes
- `game/src/main.js` — game loop and state machine
- `main.ts` — builds the entry dossier (`node main.ts`)
- `serve.ts` — static file server for local play

MIT licensed. All names, art, sounds and code are original.
