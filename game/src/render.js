// render.js — everything drawn: the harbour circuit, the cars, particles,
// HUD, minimap, title/countdown/pause/results screens. All canvas 2D.

import { WORLD_W, WORLD_H, TRACK_HALF, TRACK_WIDTH, CAR_LENGTH, CAR_WIDTH,
  BOOST_PADS, BRIDGE_S, BRIDGE_LEN, LAPS, kmh, formatTime, ordinal, clamp } from './config.js';
import { pointAt, curvatureAhead } from './track.js';

const ZOOM = 0.62;
const VIEW_W = 1280, VIEW_H = 800;

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const r = {
    camX: 1300, camY: 850, camInit: false,

    // --- world -------------------------------------------------------
    drawWorld(world) {
      const { track, decor, cars, player } = world;
      const focus = world.state === 'title' ? world.attractCar : player;
      const tx = focus ? focus.x : WORLD_W / 2;
      const ty = focus ? focus.y : WORLD_H / 2;
      if (!this.camInit) { this.camX = tx; this.camY = ty; this.camInit = true; }
      this.camX += (tx - this.camX) * 0.08;
      this.camY += (ty - this.camY) * 0.08;
      const vw = VIEW_W / ZOOM, vh = VIEW_H / ZOOM;
      this.camX = clamp(this.camX, vw / 2 - 200, WORLD_W - vw / 2 + 200);
      this.camY = clamp(this.camY, vh / 2 - 200, WORLD_H - vh / 2 + 200);

      ctx.clearRect(0, 0, VIEW_W, VIEW_H);
      ctx.save();
      ctx.scale(ZOOM, ZOOM);
      ctx.translate(-this.camX + vw / 2, -this.camY + vh / 2);
      this.drawGrass(world);
      this.drawWater(world);
      this.drawTrack(world);
      this.drawDecor(world);
      this.drawSkids(world);
      for (const car of cars) this.drawCar(world, car);
      this.drawParticles(world);
      ctx.restore();
    },

    drawGrass(world) {
      ctx.fillStyle = '#4d8a3f';
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
      // Mown stripes for texture.
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      for (let y = 0; y < WORLD_H; y += 120) ctx.fillRect(0, y, WORLD_W, 60);
      // Sandy runoff outside the two hairpins.
      ctx.fillStyle = '#c9b183';
      for (const [x, y, rad] of [[2280, 950, 190], [700, 850, 170], [1300, 560, 130]]) {
        ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
      }
    },

    drawWater(world) {
      const { track } = world;
      // Harbour inlet the bridge crosses, bottom-right of the circuit.
      const bp = pointAt(track, BRIDGE_S);
      ctx.save();
      ctx.translate(bp.x, bp.y);
      ctx.rotate(bp.angle + Math.PI / 2);
      ctx.fillStyle = '#2e6fb0';
      ctx.fillRect(-BRIDGE_LEN / 2 - 30, -260, BRIDGE_LEN + 60, 520);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      for (let i = -2; i <= 2; i++) ctx.fillRect(-BRIDGE_LEN / 2 - 10, i * 95, BRIDGE_LEN + 20, 5);
      ctx.restore();
      // Marina pond in the corner, with little moored boats.
      ctx.fillStyle = '#2e6fb0';
      ctx.beginPath(); ctx.ellipse(2400, 1560, 190, 110, 0, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.translate(2280 + i * 55, 1520 + (i % 2) * 70);
        ctx.rotate(0.5);
        ctx.fillStyle = '#f5f0dc';
        ctx.beginPath(); ctx.ellipse(0, 0, 20, 7, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, -22); ctx.lineTo(12, -4); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    },

    trackPath(track) {
      ctx.beginPath();
      const s = track.samples;
      ctx.moveTo(s[0].x, s[0].y);
      for (let i = 1; i < s.length; i++) ctx.lineTo(s[i].x, s[i].y);
      ctx.closePath();
    },

    drawTrack(world) {
      const { track } = world;
      // White edge, then asphalt, then a pale centre line.
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      this.trackPath(track);
      ctx.strokeStyle = '#e8e4d8'; ctx.lineWidth = TRACK_WIDTH + 12; ctx.stroke();
      this.trackPath(track);
      ctx.strokeStyle = '#3b404b'; ctx.lineWidth = TRACK_WIDTH; ctx.stroke();
      this.trackPath(track);
      ctx.strokeStyle = '#4a505e'; ctx.lineWidth = TRACK_WIDTH - 34; ctx.stroke();
      this.trackPath(track);
      ctx.strokeStyle = 'rgba(240,240,230,0.55)'; ctx.lineWidth = 4;
      ctx.setLineDash([26, 34]); ctx.stroke();
      ctx.setLineDash([]);
      this.drawCurbs(world);
      this.drawBoostPads(world);
      this.drawStartLine(world);
      this.drawBridgeRails(world);
    },

    drawCurbs(world) {
      const { track } = world;
      const s = track.samples;
      // Red/white curbs on the edges where the road bends hard.
      for (const side of [-1, 1]) {
        let run = [];
        const flush = () => {
          if (run.length < 3) { run = []; return; }
          for (let i = 0; i < run.length; i++) {
            const p = run[i];
            const nx = -Math.sin(p.angle), ny = Math.cos(p.angle);
            const ex = p.x + nx * side * (TRACK_HALF + 2);
            const ey = p.y + ny * side * (TRACK_HALF + 2);
            ctx.fillStyle = (Math.floor(p.s / 34) % 2 === 0) ? '#d33' : '#f2f2f2';
            ctx.beginPath(); ctx.arc(ex, ey, 7, 0, Math.PI * 2); ctx.fill();
          }
          run = [];
        };
        for (let i = 0; i < s.length; i++) {
          const bend = curvatureAhead(track, s[i].s, 120);
          if (bend > 0.16) run.push(s[i]); else flush();
        }
        flush();
      }
    },

    drawBoostPads(world) {
      const { track } = world;
      for (const pad of BOOST_PADS) {
        const p = pointAt(track, pad.s);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = 'rgba(64,224,208,0.85)';
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(-pad.len / 2 + i * 46, -TRACK_HALF + 14);
          ctx.lineTo(-pad.len / 2 + i * 46 + 22, 0);
          ctx.lineTo(-pad.len / 2 + i * 46, TRACK_HALF - 14);
          ctx.lineTo(-pad.len / 2 + i * 46 + 14, 0);
          ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      }
    },

    drawStartLine(world) {
      const { track } = world;
      const p = pointAt(track, 0);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle + Math.PI / 2);
      const cols = 8, rows = 2, cw = TRACK_WIDTH / cols, ch = 13;
      for (let cx = 0; cx < cols; cx++) {
        for (let cy = 0; cy < rows; cy++) {
          ctx.fillStyle = (cx + cy) % 2 === 0 ? '#111' : '#fff';
          ctx.fillRect(-TRACK_WIDTH / 2 + cx * cw, -ch + cy * ch, cw, ch);
        }
      }
      ctx.restore();
    },

    drawBridgeRails(world) {
      const { track } = world;
      const p = pointAt(track, BRIDGE_S);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.strokeStyle = '#c8a24a'; ctx.lineWidth = 6;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-BRIDGE_LEN / 2, side * (TRACK_HALF + 8));
        ctx.lineTo(BRIDGE_LEN / 2, side * (TRACK_HALF + 8));
        ctx.stroke();
      }
      ctx.restore();
    },

    drawDecor(world) {
      const { decor } = world;
      // Grandstands with a crowd of dots.
      for (const st of decor.stands) {
        ctx.fillStyle = '#5a6270';
        rr(ctx, st.x, st.y, st.w, st.h, 6); ctx.fill();
        ctx.fillStyle = '#39404d';
        rr(ctx, st.x + 6, st.y + 6, st.w - 12, st.h - 12, 4); ctx.fill();
        const cols = ['#ffd21f', '#e5484d', '#3e8ef7', '#46c26a', '#fff'];
        for (let i = 0; i < 90; i++) {
          ctx.fillStyle = cols[i % cols.length];
          ctx.fillRect(st.x + 12 + (i % 15) * 17, st.y + 12 + Math.floor(i / 15) * 11, 6, 6);
        }
      }
      // Trees.
      for (const t of decor.trees) {
        ctx.fillStyle = '#2f6b2a';
        ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = t.hue > 0.5 ? '#3f8a35' : '#35702e';
        ctx.beginPath(); ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.62, 0, Math.PI * 2); ctx.fill();
      }
      // Tyre stacks.
      for (const t of decor.tyres) {
        ctx.fillStyle = '#222';
        ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#888'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(t.x, t.y, t.r - 5, 0, Math.PI * 2); ctx.stroke();
      }
      // Cones at the chicane.
      for (const c of decor.cones) {
        ctx.fillStyle = '#ff6a00';
        ctx.beginPath(); ctx.moveTo(c.x, c.y - 9); ctx.lineTo(c.x + 8, c.y + 7); ctx.lineTo(c.x - 8, c.y + 7);
        ctx.closePath(); ctx.fill();
      }
    },

    drawSkids(world) {
      ctx.strokeStyle = 'rgba(15,15,15,0.5)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      for (const sk of world.skids) {
        ctx.globalAlpha = sk.alpha;
        ctx.beginPath(); ctx.moveTo(sk.x1, sk.y1); ctx.lineTo(sk.x2, sk.y2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },

    drawCar(world, car) {
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.rotate(car.angle);
      const d = car.driver;
      // Boost glow.
      if (car.boost > 0) {
        ctx.fillStyle = 'rgba(64,224,208,0.35)';
        ctx.beginPath(); ctx.arc(-CAR_LENGTH / 2, 0, 34, 0, Math.PI * 2); ctx.fill();
      }
      // Shadow.
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      rr(ctx, -CAR_LENGTH / 2 + 3, -CAR_WIDTH / 2 + 4, CAR_LENGTH, CAR_WIDTH, 7); ctx.fill();
      // Body with a nose shape per driver.
      ctx.fillStyle = d.color;
      ctx.beginPath();
      const hl = CAR_LENGTH / 2, hw = CAR_WIDTH / 2;
      if (d.nose === 'wedge') {
        ctx.moveTo(-hl, -hw + 3); ctx.lineTo(hl - 12, -hw); ctx.lineTo(hl + 4, 0);
        ctx.lineTo(hl - 12, hw); ctx.lineTo(-hl, hw - 3); ctx.closePath();
      } else if (d.nose === 'round') {
        ctx.moveTo(-hl, -hw + 4);
        ctx.quadraticCurveTo(hl, -hw - 2, hl + 2, 0);
        ctx.quadraticCurveTo(hl, hw + 2, -hl, hw - 4);
        ctx.closePath();
      } else {
        rr(ctx, -hl, -hw, CAR_LENGTH + 2, CAR_WIDTH, 4);
      }
      ctx.fill();
      ctx.strokeStyle = d.dark; ctx.lineWidth = 2; ctx.stroke();
      // Cockpit + windshield.
      ctx.fillStyle = '#20242e';
      rr(ctx, -6, -8, 16, 16, 4); ctx.fill();
      ctx.fillStyle = 'rgba(180,220,255,0.7)';
      ctx.fillRect(8, -7, 5, 14);
      // Rear wing.
      ctx.fillStyle = d.dark;
      ctx.fillRect(-hl - 1, -hw - 3, 5, CAR_WIDTH + 6);
      // Headlights.
      ctx.fillStyle = '#fff8c0';
      ctx.fillRect(hl - 3, -hw + 3, 4, 4);
      ctx.fillRect(hl - 3, hw - 7, 4, 4);
      // Race number on the roof.
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(world.cars.indexOf(car) + 1), 2, 0);
      ctx.restore();
      // Player tag + off-track puff.
      if (car.driver.player) {
        ctx.save();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(car.x, car.y, 32, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('YOU', car.x, car.y - 42);
        ctx.restore();
      }
    },

    drawParticles(world) {
      for (const p of world.smoke) {
        ctx.fillStyle = `rgba(230,230,230,${p.alpha})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
      for (const p of world.sparks) {
        ctx.fillStyle = `rgba(255,${140 + Math.floor(p.life * 200)},40,${p.life})`;
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      }
    },

    // --- screens -----------------------------------------------------
    drawHUD(world) {
      const p = world.player;
      // Top bar, kept off the road.
      ctx.fillStyle = 'rgba(12,16,24,0.82)';
      ctx.fillRect(0, 0, VIEW_W, 64);
      ctx.fillStyle = '#ffd21f';
      ctx.fillRect(0, 64, VIEW_W, 3);
      ctx.textBaseline = 'middle';
      // Position + lap.
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(ordinal(p.place) + ' / 6', 18, 30);
      ctx.font = 'bold 16px sans-serif';
      ctx.fillStyle = '#ffd21f';
      ctx.fillText('LAP ' + Math.min(p.lap, LAPS) + '/' + LAPS, 18, 54);
      // Times, centred.
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(formatTime(world.time), VIEW_W / 2, 26);
      ctx.font = '15px sans-serif';
      ctx.fillStyle = '#c8d0dc';
      const last = p.lapTimes.length ? formatTime(p.lapTimes[p.lapTimes.length - 1]) : '--:--.-';
      const best = p.bestLap ? formatTime(p.bestLap) : '--:--.-';
      ctx.fillText('LAST ' + last + '   BEST ' + best, VIEW_W / 2, 52);
      // Speed, right.
      ctx.textAlign = 'right';
      ctx.fillStyle = p.boost > 0 ? '#40e0d0' : '#fff';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText(String(kmh(p.speed)), VIEW_W - 76, 30);
      ctx.font = 'bold 14px sans-serif';
      ctx.fillStyle = '#c8d0dc';
      ctx.fillText('km/h', VIEW_W - 18, 30);
      // Speed bar.
      ctx.fillStyle = '#2a3140';
      ctx.fillRect(VIEW_W - 250, 50, 170, 8);
      ctx.fillStyle = p.boost > 0 ? '#40e0d0' : '#ffd21f';
      ctx.fillRect(VIEW_W - 250, 50, 170 * clamp(Math.abs(p.speed) / 640, 0, 1), 8);
      // Lap times, bottom-left.
      ctx.textAlign = 'left';
      ctx.font = '14px sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      const shown = p.lapTimes.slice(-3);
      const firstLap = p.lapTimes.length - shown.length + 1;
      shown.forEach((t, i) => {
        ctx.fillText('LAP ' + (firstLap + i) + '  ' + formatTime(t), 16, VIEW_H - 66 + i * 20);
      });
      // Messages.
      if (world.message && world.messageT > 0) {
        ctx.textAlign = 'center';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillStyle = world.messageColor || '#ffd21f';
        ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 6;
        ctx.strokeText(world.message, VIEW_W / 2, 130);
        ctx.fillText(world.message, VIEW_W / 2, 130);
      }
      if (p.wrongWay) {
        ctx.textAlign = 'center';
        ctx.font = 'bold 30px sans-serif';
        ctx.fillStyle = '#ff5a5a';
        ctx.fillText('WRONG WAY!', VIEW_W / 2, 170);
      }
      if (world.muted) {
        ctx.textAlign = 'right';
        ctx.font = '14px sans-serif';
        ctx.fillStyle = '#c8d0dc';
        ctx.fillText('MUTED (M)', VIEW_W - 16, VIEW_H - 16);
      }
      this.drawMinimap(world);
    },

    drawMinimap(world) {
      const { track, cars } = world;
      const mw = 230, mh = 150, mx = VIEW_W - mw - 14, my = VIEW_H - mh - 14;
      ctx.fillStyle = 'rgba(12,16,24,0.78)';
      rr(ctx, mx, my, mw, mh, 8); ctx.fill();
      const sx = mw / (WORLD_W + 120), sy = mh / (WORLD_H + 120);
      const k = Math.min(sx, sy);
      const ox = mx + (mw - WORLD_W * k) / 2, oy = my + (mh - WORLD_H * k) / 2;
      ctx.strokeStyle = '#8a93a5'; ctx.lineWidth = 5; ctx.lineJoin = 'round';
      ctx.beginPath();
      track.samples.forEach((s, i) => {
        const x = ox + s.x * k, y = oy + s.y * k;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.closePath(); ctx.stroke();
      // Start line tick.
      const p0 = track.samples[0];
      ctx.fillStyle = '#fff';
      ctx.fillRect(ox + p0.x * k - 3, oy + p0.y * k - 3, 6, 6);
      for (const car of cars) {
        ctx.fillStyle = car.driver.color;
        ctx.beginPath();
        ctx.arc(ox + car.x * k, oy + car.y * k, car.driver.player ? 6 : 4, 0, Math.PI * 2);
        ctx.fill();
        if (car.driver.player) {
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
        }
      }
    },

    drawCountdown(world) {
      const n = world.countdown; // 3, 2, 1, 0 = GO
      const cx = VIEW_W / 2, cy = 150;
      ctx.fillStyle = 'rgba(12,16,24,0.75)';
      rr(ctx, cx - 130, cy - 42, 260, 84, 12); ctx.fill();
      for (let i = 0; i < 3; i++) {
        const on = (n === 3 && i === 0) || (n === 2 && i <= 1) || (n === 1 && i <= 2);
        ctx.fillStyle = on ? '#ff2e2e' : '#3a2020';
        ctx.beginPath(); ctx.arc(cx - 64 + i * 64, cy, 24, 0, Math.PI * 2); ctx.fill();
        if (on) { ctx.strokeStyle = '#ff8080'; ctx.lineWidth = 3; ctx.stroke(); }
      }
      if (n === 0) {
        ctx.font = 'bold 56px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#46c26a';
        ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 8;
        ctx.strokeText('GO!', cx, cy + 130);
        ctx.fillText('GO!', cx, cy + 130);
      }
    },

    drawTitle(world) {
      ctx.fillStyle = 'rgba(8,12,20,0.55)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd21f';
      ctx.font = 'bold 62px sans-serif';
      ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 10;
      ctx.strokeText('HARBOR LIGHTS', VIEW_W / 2, 190);
      ctx.fillText('HARBOR LIGHTS', VIEW_W / 2, 190);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 62px sans-serif';
      ctx.strokeText('GRAND PRIX', VIEW_W / 2, 262);
      ctx.fillText('GRAND PRIX', VIEW_W / 2, 262);
      ctx.font = '20px sans-serif';
      ctx.fillStyle = '#c8d0dc';
      ctx.fillText('3 laps · 6 cars · hairpins, an S-chicane and a harbour bridge', VIEW_W / 2, 310);
      ctx.fillStyle = '#ffd21f';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('PRESS ENTER OR CLICK TO RACE', VIEW_W / 2, 380);
      ctx.fillStyle = '#fff';
      ctx.font = '17px sans-serif';
      ctx.fillText('↑ / W accelerate    ↓ / S brake & reverse    ← → / A D steer', VIEW_W / 2, 440);
      ctx.fillText('Drift with hard steering · teal pads boost · P pause · R restart · M mute', VIEW_W / 2, 472);
      ctx.fillStyle = '#8a93a5';
      ctx.font = '15px sans-serif';
      ctx.fillText('An original top-down circuit racer. No commercial names, art or music.', VIEW_W / 2, 540);
    },

    drawPaused() {
      ctx.fillStyle = 'rgba(8,12,20,0.6)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 48px sans-serif';
      ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 10);
      ctx.font = '20px sans-serif';
      ctx.fillStyle = '#c8d0dc';
      ctx.fillText('P to resume · R to restart', VIEW_W / 2, VIEW_H / 2 + 34);
    },

    drawResults(world) {
      ctx.fillStyle = 'rgba(8,12,20,0.72)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      const pw = 620, ph = 430, px = (VIEW_W - pw) / 2, py = (VIEW_H - ph) / 2;
      ctx.fillStyle = 'rgba(16,22,34,0.95)';
      rr(ctx, px, py, pw, ph, 14); ctx.fill();
      ctx.strokeStyle = '#ffd21f'; ctx.lineWidth = 3;
      rr(ctx, px, py, pw, ph, 14); ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd21f';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('RACE COMPLETE', VIEW_W / 2, py + 52);
      ctx.font = 'bold 20px sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText('You finished ' + ordinal(world.player.place) + ' of 6', VIEW_W / 2, py + 88);
      const rows = [...world.cars].sort((a, b) => a.place - b.place);
      const winner = rows[0];
      ctx.textAlign = 'left';
      ctx.font = '17px sans-serif';
      rows.forEach((car, i) => {
        const y = py + 128 + i * 36;
        if (car.driver.player) {
          ctx.fillStyle = 'rgba(255,210,31,0.18)';
          ctx.fillRect(px + 18, y - 20, pw - 36, 30);
        }
        ctx.fillStyle = car.driver.color;
        ctx.beginPath(); ctx.arc(px + 44, y - 6, 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillText(ordinal(car.place) + '   ' + car.driver.name, px + 64, y);
        ctx.textAlign = 'right';
        // Finished cars show their total time; cars still out show the gap
        // to the winner, estimated from the distance left to cover.
        const t = car.finished ? formatTime(car.finishTime)
          : '+' + (((winner.progress - car.progress) / 500) || 0).toFixed(1) + 's';
        ctx.fillText(t + '   BEST ' + formatTime(car.bestLap), px + pw - 30, y);
        ctx.textAlign = 'left';
      });
      ctx.textAlign = 'center';
      ctx.fillStyle = '#c8d0dc';
      ctx.font = '18px sans-serif';
      ctx.fillText('Your best lap: ' + formatTime(world.player.bestLap) + '   ·   Press R to race again', VIEW_W / 2, py + ph - 28);
    },
  };
  return r;
}
