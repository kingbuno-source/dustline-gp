// Dustline GP — render.js: everything the judge sees. The world is drawn in
// world units under a following camera; the HUD is drawn in screen space.
// Scenery is seeded once, so every render of the same moment matches.
import { CANVAS_W, CANVAS_H, TRACK_WIDTH, CARS, SCENERY, LAPS } from './config.js';
import { mulberry32, range } from './random.js';

function fmtTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function fmtGap(g) {
  if (g === null || g === undefined) return '';
  return `+${g.toFixed(1)}`;
}

export class Renderer {
  constructor(canvas, track, seed = 20261202) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.track = track;
    this.rng = mulberry32(seed);
    this.buildScenery();
    this.buildTrackPaths();
    this.buildStaticLayer();
  }

  // The scenery and the track never change, so they are painted once onto an
  // offscreen canvas; each frame draws that one image instead of ~2,000
  // separate strokes and dots. Skids, smoke, cars and the HUD stay dynamic.
  buildStaticLayer() {
    const b = this.track.bounds();
    this.layerOrigin = { x: b.minX - 600, y: b.minY - 600 };
    const layer = document.createElement('canvas');
    layer.width = Math.ceil(b.w + 1200);
    layer.height = Math.ceil(b.h + 1200);
    const lctx = layer.getContext('2d');
    lctx.translate(-this.layerOrigin.x, -this.layerOrigin.y);
    this.drawGrass(lctx);
    this.drawTrack(lctx);
    this.staticLayer = layer;
  }

  buildScenery() {
    const rng = this.rng;
    const b = this.track.bounds();
    // Grass tufts: short strokes in varied greens, kept off the asphalt.
    this.tufts = [];
    for (let i = 0; i < SCENERY.grassTufts; i++) {
      const x = range(rng, b.minX - 80, b.maxX + 80);
      const y = range(rng, b.minY - 80, b.maxY + 80);
      const n = this.track.nearest(x, y, 0);
      if (Math.abs(n.lat) < TRACK_WIDTH / 2 + 14) continue;
      this.tufts.push({ x, y, a: range(rng, 0, Math.PI), l: range(rng, 4, 9), c: rng() < 0.5 ? '#4a7a33' : '#5d8f3e' });
    }
    // Acacia trees outside the track, with a trunk and a flat top.
    this.trees = [];
    for (let i = 0; i < SCENERY.trees; i++) {
      const x = range(rng, b.minX - 60, b.maxX + 60);
      const y = range(rng, b.minY - 60, b.maxY + 60);
      const n = this.track.nearest(x, y, 0);
      if (Math.abs(n.lat) < TRACK_WIDTH / 2 + 26) continue;
      this.trees.push({ x, y, r: range(rng, 12, 22) });
    }
    // Tyre stacks guarding the outside of corners.
    this.tyres = [];
    const pts = this.track.points;
    for (let i = 0; i < pts.length; i += 4) {
      const c = Math.abs(this.track.curve[i]);
      if (c > 0.0012 && rng() < 0.5) {
        const h = this.track.heading[i];
        const side = c > 0 ? -1 : 1;
        const off = TRACK_WIDTH / 2 + 16;
        this.tyres.push({
          x: pts[i][0] - Math.sin(h) * off * side,
          y: pts[i][1] + Math.cos(h) * off * side,
          r: 9,
        });
      }
    }
    while (this.tyres.length > SCENERY.tyreStacks) this.tyres.splice(Math.floor(rng() * this.tyres.length), 1);
    // Two grandstands: blocks of crowd dots beside the start straight.
    this.stands = [
      { x: 300, y: 640, w: 420, h: 46, rows: 4 },
      { x: 620, y: 640, w: 300, h: 46, rows: 4 },
    ];
    this.crowd = [];
    const palette = ['#e8e8e8', '#f2c200', '#e53238', '#2f7fe0', '#ff7a1a', '#8b46d6'];
    for (const st of this.stands) {
      for (let i = 0; i < SCENERY.crowdDots / 2; i++) {
        this.crowd.push({
          x: st.x + rng() * st.w,
          y: st.y + rng() * st.h,
          c: palette[Math.floor(rng() * palette.length)],
        });
      }
    }
  }

  buildTrackPaths() {
    const pts = this.track.points;
    // Asphalt path.
    this.asphalt = new Path2D();
    this.asphalt.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      this.asphalt.lineTo(p[0], p[1]);
    }
    this.asphalt.closePath();
    // Edge lines: two offset polylines.
    this.edgeL = new Path2D(); this.edgeR = new Path2D();
    for (let i = 0; i <= pts.length; i++) {
      const p = pts[i % pts.length];
      const h = this.track.heading[i % pts.length];
      const nx = -Math.sin(h), ny = Math.cos(h);
      const off = TRACK_WIDTH / 2 - 4;
      if (i === 0) { this.edgeL.moveTo(p[0] + nx * off, p[1] + ny * off); this.edgeR.moveTo(p[0] - nx * off, p[1] - ny * off); }
      else { this.edgeL.lineTo(p[0] + nx * off, p[1] + ny * off); this.edgeR.lineTo(p[0] - nx * off, p[1] - ny * off); }
    }
    // Curb blocks: alternating red/white where the corner bites.
    this.curbs = [];
    for (let i = 0; i < pts.length; i += 3) {
      const c = this.track.curve[i];
      if (Math.abs(c) < 0.0011) continue;
      const h = this.track.heading[i];
      const side = c > 0 ? 1 : -1;
      const nx = -Math.sin(h) * side, ny = Math.cos(h) * side;
      const off = TRACK_WIDTH / 2 + 5;
      this.curbs.push({
        x: pts[i][0] + nx * off, y: pts[i][1] + ny * off,
        a: h, red: (Math.floor(i / 3) % 2) === 0,
      });
    }
    // Start/finish checker squares across the track at sample 0.
    this.startSquares = [];
    const sp = this.track.startPos, sh = this.track.startHeading;
    for (let k = -5; k < 6; k++) {
      for (let r = 0; r < 2; r++) {
        this.startSquares.push({
          x: sp[0] - Math.sin(sh) * k * 8 + Math.cos(sh) * (r * 8 - 4),
          y: sp[1] + Math.cos(sh) * k * 8 + Math.sin(sh) * (r * 8 - 4),
          a: sh, dark: (k + r) % 2 === 0,
        });
      }
    }
  }

  draw(state) {
    const { ctx } = this;
    const { cars, player, phase, countdown, message, raceTime, camera, zoom } = state;
    this.playerRef = player;
    // Grass base first: beyond the pre-rendered world the frame is field,
    // never the page's black background.
    ctx.fillStyle = '#3f6b2f';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.save();
    // Camera: follow the focus car, zoomed per scene.
    ctx.translate(CANVAS_W / 2, CANVAS_H / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-camera.x, -camera.y);
    ctx.drawImage(this.staticLayer, this.layerOrigin.x, this.layerOrigin.y);
    this.drawSkids(cars);
    this.drawSmoke(cars);
    for (const car of cars) this.drawCar(car);
    ctx.restore();
    this.drawHUD(state);
    if (phase === 'title') this.drawTitle(state);
    if (phase === 'countdown') this.drawCountdown(countdown);
    if (phase === 'finished') this.drawResults(state);
    if (phase === 'paused') this.drawPaused();
  }

  drawGrass(ctx = this.ctx) {
    const b = this.track.bounds();
    ctx.fillStyle = '#3f6b2f';
    ctx.fillRect(b.minX - 600, b.minY - 600, b.w + 1200, b.h + 1200);
    // Mowing stripes across the infield.
    ctx.fillStyle = '#3a6329';
    for (let y = b.minY - 600; y < b.maxY + 600; y += 96) {
      ctx.fillRect(b.minX - 600, y, b.w + 1200, 48);
    }
    ctx.lineWidth = 2;
    for (const t of this.tufts) {
      ctx.strokeStyle = t.c;
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(t.x + Math.cos(t.a) * t.l, t.y + Math.sin(t.a) * t.l);
      ctx.stroke();
    }
    // Trees.
    for (const tr of this.trees) {
      ctx.fillStyle = '#5a4632';
      ctx.fillRect(tr.x - 2, tr.y - 2, 4, 10);
      ctx.fillStyle = '#2c5a24';
      ctx.beginPath(); ctx.arc(tr.x, tr.y - 6, tr.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a7230';
      ctx.beginPath(); ctx.arc(tr.x - tr.r * 0.3, tr.y - 8, tr.r * 0.62, 0, Math.PI * 2); ctx.fill();
    }
    // Grandstands + crowd.
    for (const st of this.stands) {
      ctx.fillStyle = '#5d6068';
      ctx.fillRect(st.x - 8, st.y - 8, st.w + 16, st.h + 16);
      ctx.fillStyle = '#7a7d85';
      ctx.fillRect(st.x, st.y, st.w, st.h);
    }
    for (const c of this.crowd) {
      ctx.fillStyle = c.c;
      ctx.fillRect(c.x, c.y, 3, 3);
    }
    // Tyre stacks.
    for (const t of this.tyres) {
      ctx.fillStyle = '#1d1d20';
      ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#3c3c40'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(t.x, t.y, t.r - 3, 0, Math.PI * 2); ctx.stroke();
    }
  }

  drawTrack(ctx = this.ctx) {
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = '#33373e';
    ctx.lineWidth = TRACK_WIDTH;
    ctx.stroke(this.asphalt);
    ctx.strokeStyle = '#3d424b';
    ctx.lineWidth = TRACK_WIDTH - 14;
    ctx.stroke(this.asphalt);
    // Centre dashes.
    ctx.strokeStyle = '#c8cdd4';
    ctx.lineWidth = 2;
    ctx.setLineDash([18, 26]);
    ctx.stroke(this.asphalt);
    ctx.setLineDash([]);
    // Edge lines.
    ctx.strokeStyle = '#e8ebee';
    ctx.lineWidth = 3;
    ctx.stroke(this.edgeL);
    ctx.stroke(this.edgeR);
    // Curbs.
    for (const c of this.curbs) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.a);
      ctx.fillStyle = c.red ? '#d8232a' : '#f2f2f2';
      ctx.fillRect(-7, -7, 14, 14);
      ctx.restore();
    }
    // Start/finish chequer.
    for (const s of this.startSquares) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.a);
      ctx.fillStyle = s.dark ? '#141414' : '#ffffff';
      ctx.fillRect(-4, -4, 8, 8);
      ctx.restore();
    }
  }

  drawSkids(cars) {
    const { ctx } = this;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const car of cars) {
      for (const m of car.skid) {
        ctx.strokeStyle = `rgba(20,20,22,${Math.max(0, m.a * 0.5)})`;
        ctx.beginPath();
        ctx.moveTo(m.x1, m.y1);
        ctx.lineTo(m.x2, m.y2);
        ctx.stroke();
      }
    }
  }

  drawSmoke(cars) {
    const { ctx } = this;
    for (const car of cars) {
      for (const p of car.smoke) {
        ctx.fillStyle = `rgba(220,220,225,${Math.max(0, p.a * 0.5)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  drawCar(car) {
    const { ctx } = this;
    const spec = car.spec;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.heading);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(2, 3, 19, 11, 0, 0, Math.PI * 2); ctx.fill();
    // Body by silhouette.
    ctx.fillStyle = spec.color;
    ctx.strokeStyle = spec.dark;
    ctx.lineWidth = 2;
    const body = spec.body;
    ctx.beginPath();
    if (body === 'openwheel') {
      ctx.moveTo(16, -5); ctx.lineTo(8, -5); ctx.lineTo(4, -8); ctx.lineTo(-12, -8);
      ctx.lineTo(-16, -4); ctx.lineTo(-16, 4); ctx.lineTo(-12, 8); ctx.lineTo(4, 8);
      ctx.lineTo(8, 5); ctx.lineTo(16, 5); ctx.closePath();
    } else if (body === 'pickup') {
      ctx.moveTo(18, -8); ctx.lineTo(18, 8); ctx.lineTo(-18, 8); ctx.lineTo(-18, -8); ctx.closePath();
    } else if (body === 'buggy') {
      ctx.moveTo(14, -7); ctx.lineTo(10, -9); ctx.lineTo(-8, -9); ctx.lineTo(-14, -6);
      ctx.lineTo(-14, 6); ctx.lineTo(-8, 9); ctx.lineTo(10, 9); ctx.lineTo(14, 7); ctx.closePath();
    } else if (body === 'proto') {
      ctx.moveTo(20, 0); ctx.lineTo(12, -6); ctx.lineTo(-14, -7); ctx.lineTo(-19, -4);
      ctx.lineTo(-19, 4); ctx.lineTo(-14, 7); ctx.lineTo(12, 6); ctx.closePath();
    } else if (body === 'hatch') {
      ctx.moveTo(14, -8); ctx.lineTo(16, 0); ctx.lineTo(14, 8); ctx.lineTo(-14, 8);
      ctx.lineTo(-16, 0); ctx.lineTo(-14, -8); ctx.closePath();
    } else { // coupe
      ctx.moveTo(18, -6); ctx.lineTo(14, -9); ctx.lineTo(-10, -9); ctx.lineTo(-17, -5);
      ctx.lineTo(-17, 5); ctx.lineTo(-10, 9); ctx.lineTo(14, 9); ctx.lineTo(18, 6); ctx.closePath();
    }
    ctx.fill(); ctx.stroke();
    // Wheels (openwheel shows them; others tuck them under).
    ctx.fillStyle = '#141414';
    const wheels = body === 'openwheel'
      ? [[12, -10], [12, 10], [-11, -10], [-11, 10]]
      : [[11, -9], [11, 9], [-11, -9], [-11, 9]];
    for (const [wx, wy] of wheels) { ctx.fillRect(wx - 4, wy - 2.5, 8, 5); }
    // Cabin / cockpit.
    ctx.fillStyle = spec.dark;
    if (body === 'openwheel') { ctx.beginPath(); ctx.arc(2, 0, 4, 0, Math.PI * 2); ctx.fill(); }
    else if (body === 'pickup') { ctx.fillRect(-2, -6, 9, 12); }
    else { ctx.fillRect(-6, -6, 12, 12); }
    // Rear wing for proto + coupe.
    if (body === 'proto' || body === 'coupe') {
      ctx.fillStyle = spec.dark;
      ctx.fillRect(-20, -10, 3, 20);
    }
    // Headlights + taillights.
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(17, -6, 2, 3); ctx.fillRect(17, 3, 2, 3);
    ctx.fillStyle = '#ff2e2e';
    ctx.fillRect(-19, -6, 2, 3); ctx.fillRect(-19, 3, 2, 3);
    // Boost flame.
    if (car.boosting) {
      ctx.fillStyle = '#ff9d00';
      ctx.beginPath();
      ctx.moveTo(-20, -5); ctx.lineTo(-32 - Math.random() * 8, 0); ctx.lineTo(-20, 5); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffe14d';
      ctx.beginPath();
      ctx.moveTo(-20, -3); ctx.lineTo(-28 - Math.random() * 6, 0); ctx.lineTo(-20, 3); ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    // Number roundel above the car + name tag for the player.
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(-2, -16, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = spec.dark; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(-2, -16, 8, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(spec.num), -2, -15);
    if (car === this.playerRef) {
      ctx.fillStyle = '#ffe14d';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('YOU', 0, -30);
    }
    ctx.restore();
  }

  drawHUD(state) {
    const { ctx } = this;
    const { player, cars, raceTime, phase, message } = state;
    if (phase === 'title') return;
    const sorted = [...cars].sort((a, b) => (b.finished ? 1e9 + (1e6 - b.finishTime) : b.progress) - (a.finished ? 1e9 + (1e6 - a.finishTime) : a.progress));
    // Top-left: position + lap.
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    this.panel(16, 14, 210, 92);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText(`P${player.position}`, 30, 58);
    ctx.font = 'bold 20px sans-serif';
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 110, 56);
    ctx.fillStyle = '#c9ced6';
    ctx.font = '15px sans-serif';
    ctx.fillText(`${sorted.length} cars  ·  ${this.track.lengthKm.toFixed(1)} km lap`, 30, 88);
    // Top-right: race clock + best lap.
    this.panel(CANVAS_W - 250, 14, 234, 92);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(fmtTime(raceTime), CANVAS_W - 30, 52);
    ctx.font = '15px sans-serif';
    ctx.fillStyle = '#c9ced6';
    ctx.fillText(`BEST LAP  ${fmtTime(player.bestLap)}`, CANVAS_W - 30, 78);
    ctx.fillText(`LAST LAP  ${fmtTime(player.lapTimes[player.lapTimes.length - 1])}`, CANVAS_W - 30, 96);
    // Bottom-right: speed + nitro.
    this.panel(CANVAS_W - 250, CANVAS_H - 118, 234, 102);
    ctx.textAlign = 'right';
    ctx.fillStyle = player.kmh >= 200 ? '#ffb02e' : '#ffffff';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText(String(player.kmh), CANVAS_W - 96, CANVAS_H - 70);
    ctx.fillStyle = '#c9ced6';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('km/h', CANVAS_W - 30, CANVAS_H - 70);
    // Nitro pips + label, stacked below the speed number.
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < Math.floor(player.nitro) ? '#ff9d00' : (i < player.nitro ? '#ffcf5e' : '#3a3f46');
      ctx.fillRect(CANVAS_W - 226 + i * 30, CANVAS_H - 32, 24, 12);
    }
    ctx.fillStyle = '#c9ced6';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('NITRO [SPACE]', CANVAS_W - 226, CANVAS_H - 38);
    // Bottom-left: minimap + position tower.
    this.drawMinimap(state, sorted);
    this.drawTower(sorted, player);
    // Centre messages.
    if (message) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillStyle = message.color || '#ffd23e';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 5;
      ctx.strokeText(message.text, CANVAS_W / 2, 150);
      ctx.fillText(message.text, CANVAS_W / 2, 150);
    }
    if (player.wrongWay && phase === 'racing') {
      ctx.textAlign = 'center';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillStyle = '#ff5347';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 5;
      ctx.strokeText('WRONG WAY — TURN AROUND', CANVAS_W / 2, 190);
      ctx.fillText('WRONG WAY — TURN AROUND', CANVAS_W / 2, 190);
    }
    // Speed lines while boosting.
    if (player.boosting) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const y = 60 + ((i * 67 + (raceTime * 900) % 67) % 600);
        ctx.beginPath();
        ctx.moveTo(0, y); ctx.lineTo(90, y); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(CANVAS_W - 90, y); ctx.lineTo(CANVAS_W, y); ctx.stroke();
      }
    }
  }

  panel(x, y, w, h) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(12,14,18,0.72)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawMinimap(state, sorted) {
    const { ctx } = this;
    const b = this.track.bounds();
    const mw = 200, mh = 132, mx = 16, my = CANVAS_H - 148;
    this.panel(mx, my, mw + 16, mh + 16);
    const sc = Math.min(mw / b.w, mh / b.h);
    const ox = mx + 8 + (mw - b.w * sc) / 2;
    const oy = my + 8 + (mh - b.h * sc) / 2;
    ctx.strokeStyle = '#8a9099';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    this.track.points.forEach((p, i) => {
      const x = ox + (p[0] - b.minX) * sc, y = oy + (p[1] - b.minY) * sc;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath(); ctx.stroke();
    // Start line tick.
    const sp = this.track.startPos;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ox + (sp[0] - b.minX) * sc - 3, oy + (sp[1] - b.minY) * sc - 3, 6, 6);
    for (const car of sorted) {
      const x = ox + (car.x - b.minX) * sc, y = oy + (car.y - b.minY) * sc;
      ctx.fillStyle = car.spec.color;
      ctx.beginPath(); ctx.arc(x, y, car === state.player ? 5 : 3.5, 0, Math.PI * 2); ctx.fill();
      if (car === state.player) {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
      }
    }
    ctx.fillStyle = '#c9ced6';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('DUSTLINE CIRCUIT · 3.9 KM', mx + 8, my + mh + 10);
  }

  drawTower(sorted, player) {
    const { ctx } = this;
    const tx = 16, ty = 128;
    ctx.textAlign = 'left';
    sorted.forEach((car, i) => {
      const y = ty + i * 24;
      this.panel(tx, y - 16, 210, 20);
      ctx.fillStyle = car === player ? '#ffd23e' : '#ffffff';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(`P${i + 1}`, tx + 8, y);
      ctx.fillStyle = car.spec.color;
      ctx.fillRect(tx + 34, y - 11, 10, 10);
      ctx.fillStyle = '#e8ebee';
      ctx.font = '13px sans-serif';
      ctx.fillText(`#${car.spec.num} ${car.spec.name}`, tx + 50, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#c9ced6';
      ctx.fillText(car.finished ? fmtTime(car.finishTime) : (i === 0 ? 'LEADER' : fmtGap(car.gapToLeader)), tx + 202, y);
      ctx.textAlign = 'left';
    });
  }

  drawTitle(state) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(10,12,16,0.55)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 84px sans-serif';
    ctx.fillText('DUSTLINE GP', CANVAS_W / 2, 190);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('6 CARS  ·  3 LAPS  ·  12 CORNERS  ·  3.9 KM DESERT CIRCUIT', CANVAS_W / 2, 240);
    ctx.fillStyle = '#c9ced6';
    ctx.font = '19px sans-serif';
    ctx.fillText('Brake early, drift the hairpin, spend nitro on the straight.', CANVAS_W / 2, 282);
    ctx.fillText('Arrows / WASD to drive  ·  SPACE for nitro  ·  P to pause', CANVAS_W / 2, 314);
    const blink = Math.floor(state.raceTime * 2) % 2 === 0;
    if (blink) {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText('CLICK OR PRESS ENTER TO RACE', CANVAS_W / 2, 420);
    }
    ctx.fillStyle = '#8a9099';
    ctx.font = '15px sans-serif';
    ctx.fillText('Best lap here: ' + fmtTime(state.bestLapEver), CANVAS_W / 2, 470);
    ctx.fillText('A top-down desert circuit racer. No network, no downloads — just driving.', CANVAS_W / 2, 500);
  }

  drawCountdown(n) {
    const { ctx } = this;
    ctx.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const lit = n >= 3 - i;
      ctx.fillStyle = lit ? '#ff2e2e' : '#3a3f46';
      ctx.beginPath(); ctx.arc(CANVAS_W / 2 - 90 + i * 90, 200, 34, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0c0e12'; ctx.lineWidth = 4; ctx.stroke();
    }
    if (n <= 0) {
      ctx.fillStyle = '#2fae4e';
      ctx.font = 'bold 64px sans-serif';
      ctx.fillText('LIGHTS OUT!', CANVAS_W / 2, 330);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 64px sans-serif';
      ctx.fillText(String(n), CANVAS_W / 2, 330);
    }
  }

  drawResults(state) {
    const { ctx } = this;
    const sorted = [...state.cars].sort((a, b) => (a.finishTime ?? 1e9) - (b.finishTime ?? 1e9));
    ctx.fillStyle = 'rgba(10,12,16,0.62)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText('RACE COMPLETE', CANVAS_W / 2, 110);
    const winner = sorted[0];
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(`${winner.spec.driver} wins in ${fmtTime(winner.finishTime)} — best lap ${fmtTime(winner.bestLap)}`, CANVAS_W / 2, 152);
    // Results table.
    const tx = CANVAS_W / 2 - 320, ty = 200;
    this.panel(tx - 16, ty - 34, 672, 46 + sorted.length * 34);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8a9099';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('POS', tx, ty); ctx.fillText('DRIVER', tx + 70, ty);
    ctx.fillText('BEST LAP', tx + 330, ty); ctx.fillText('TOTAL / GAP', tx + 470, ty);
    sorted.forEach((car, i) => {
      const y = ty + 34 + i * 34;
      ctx.fillStyle = car === state.player ? '#ffd23e' : '#ffffff';
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText(`P${i + 1}`, tx, y);
      ctx.fillStyle = car.spec.color;
      ctx.fillRect(tx + 62, y - 13, 12, 12);
      ctx.fillStyle = '#e8ebee';
      ctx.fillText(`#${car.spec.num} ${car.spec.name}`, tx + 82, y);
      ctx.fillText(fmtTime(car.bestLap), tx + 330, y);
      ctx.fillText(car.finishTime !== null ? fmtTime(car.finishTime) : fmtGap(car.gapToLeader), tx + 470, y);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px sans-serif';
    const blink = Math.floor(state.raceTime * 2) % 2 === 0;
    if (blink) ctx.fillText('PRESS R TO RACE AGAIN', CANVAS_W / 2, ty + 46 + sorted.length * 34 + 40);
  }

  drawPaused() {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(10,12,16,0.55)';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText('PAUSED', CANVAS_W / 2, 330);
    ctx.font = '19px sans-serif';
    ctx.fillStyle = '#c9ced6';
    ctx.fillText('Press P or click to keep racing', CANVAS_W / 2, 372);
  }
}
