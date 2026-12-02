// Dustline GP — main.js: the game itself. Boot, the race state machine
// (title → lights → racing → results), the fixed-step loop, positions, the
// camera, and the deterministic fast-forward the screenshot scenes use.
import { CANVAS_W, CANVAS_H, CARS, LAPS } from './config.js';
import { Track } from './track.js';
import { Car } from './physics.js';
import { AIDriver, AutoDriver } from './ai.js';
import { Renderer } from './render.js';
import { AudioSynth } from './audio.js';
import { Input } from './input.js';
import { setupShot, SHOT_NAMES } from './shots.js';

const DT = 1 / 60;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.track = new Track();
    this.renderer = new Renderer(canvas, this.track);
    this.input = new Input(canvas);
    this.audio = new AudioSynth();
    this.phase = 'title';
    this.raceTime = 0;
    this.countdown = 0;
    this.countdownShown = 3;
    this.autoplay = false;
    this.frozen = false;
    this.message = null;
    this.bestLapEver = null;
    this.finishAt = null;
    this.camera = { x: this.track.startPos[0], y: this.track.startPos[1] };
    this.camTarget = { x: this.track.startPos[0], y: this.track.startPos[1] };
    this.zoom = 0.9;
    this.reset();
  }

  reset() {
    const track = this.track;
    // Player starts at the back of the grid (slot 5); the rivals fill 0-4.
    this.cars = CARS.map((spec, i) => {
      const slot = track.gridSlot(i === 0 ? 5 : i - 1);
      return new Car(spec, track, slot);
    });
    this.player = this.cars[0];
    this.drivers = this.cars.map((car, i) => (i === 0 ? new AutoDriver(car, 900 + i) : new AIDriver(car, 100 + i)));
    this.raceTime = 0;
    this.countdown = 0;
    this.finishAt = null;
    this.message = null;
    this.updatePositions();
  }

  // ---- state machine ----

  startCountdown() {
    this.reset();
    this.phase = 'countdown';
    this.countdown = 3.2;
    this.countdownShown = 3;
    this.audio.ensure();
    this.audio.beep(440, 0.12);
  }

  goGreen() {
    this.phase = 'racing';
    this.raceTime = 0;
    this.audio.beep(880, 0.3, 0.16);
    this.showMessage('LIGHTS OUT — GO!', '#2fae4e', 1.6);
  }

  showMessage(text, color, secs) {
    this.message = { text, color, until: this.raceTime + secs };
  }

  // ---- one fixed race step ----

  stepRace(dt, playerOverride) {
    if (this.phase !== 'racing' && !this.fastForwarding) return;
    this.raceTime += dt;
    const leader = this.leader();
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      car.raceTime = this.raceTime;
      let input;
      if (i === 0) {
        input = playerOverride || (this.autoplay
          ? this.drivers[0].drive(dt, leader.progress)
          : { steer: this.input.steer, throttle: this.input.throttle, brake: this.input.brake, nitro: this.input.nitro });
      } else {
        input = this.drivers[i].drive(dt, leader.progress);
      }
      car.step(dt, input.steer, input.throttle, input.brake, input.nitro);
    }
    // Car-car collisions.
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) Car.collide(this.cars[i], this.cars[j]);
    }
    this.updatePositions();
    // Final lap call-out.
    if (this.player.lap === LAPS && !this.finalLapCalled) {
      this.finalLapCalled = true;
      this.showMessage('FINAL LAP', '#ffd23e', 2);
    }
    // Results: 6 s after the player finishes.
    if (this.player.finished && this.finishAt === null) {
      this.finishAt = this.raceTime;
      this.audio.chime();
    }
    if (this.finishAt !== null && this.raceTime > this.finishAt + 6) {
      this.phase = 'finished';
      this.frozen = true;
    }
    if (this.message && this.raceTime > this.message.until) this.message = null;
  }

  leader() {
    let best = this.cars[0];
    for (const c of this.cars) if (c.progress > best.progress) best = c;
    return best;
  }

  updatePositions() {
    const sorted = [...this.cars].sort((a, b) => {
      const pa = a.finished ? 1e9 + (1e6 - (a.finishTime || 0)) : a.progress;
      const pb = b.finished ? 1e9 + (1e6 - (b.finishTime || 0)) : b.progress;
      return pb - pa;
    });
    const lead = sorted[0];
    sorted.forEach((car, i) => {
      car.position = i + 1;
      if (car.finished && lead.finished) car.gapToLeader = car.finishTime - lead.finishTime;
      else if (i === 0) car.gapToLeader = 0;
      else car.gapToLeader = (lead.progress - car.progress) / Math.max(8, Math.abs(lead.speed));
    });
  }

  // ---- camera ----

  focusCar(car) {
    this.camTarget = { x: car.x, y: car.y };
    this.camera = { x: car.x, y: car.y };
  }

  focusPack() {
    const xs = this.cars.map((c) => c.x), ys = this.cars.map((c) => c.y);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    this.camTarget = { x: cx, y: cy };
    this.camera = { x: cx, y: cy };
  }

  focusStart() {
    const p = this.track.startPos;
    this.camTarget = { x: p[0] + 120, y: p[1] };
    this.camera = { x: p[0] + 120, y: p[1] };
  }

  // ---- deterministic fast-forward (screenshots) ----

  fastForward(seconds) {
    this.fastForwarding = true;
    this.phase = 'racing';
    const steps = Math.round(seconds / DT);
    for (let i = 0; i < steps; i++) {
      this.stepRace(DT);
      if (this.phase === 'finished') break;
    }
    this.fastForwarding = false;
  }

  // ---- frame loop ----

  frame(now) {
    const dt = Math.min(0.05, (now - (this.lastNow || now)) / 1000);
    this.lastNow = now;
    if (!this.frozen) this.update(dt);
    // Camera eases toward its target.
    this.camera.x += (this.camTarget.x - this.camera.x) * Math.min(1, dt * 4);
    this.camera.y += (this.camTarget.y - this.camera.y) * Math.min(1, dt * 4);
    // The camera follows the player while racing.
    if (this.phase === 'racing' && !this.frozen) {
      this.camTarget = { x: this.player.x, y: this.player.y };
    }
    this.renderer.draw({
      cars: this.cars,
      player: this.player,
      phase: this.phase,
      countdown: this.countdownShown,
      message: this.message,
      raceTime: this.phase === 'title' ? this.titleTime : this.raceTime,
      camera: this.camera,
      zoom: this.zoom,
      bestLapEver: this.bestLapEver,
    });
    this.audio.update(
      Math.abs(this.player.speed) / this.player.spec.topSpeed,
      this.player.drifting,
      this.phase === 'racing',
    );
  }

  update(dt) {
    if (this.phase === 'title') {
      this.titleTime = (this.titleTime || 0) + dt;
      if (this.input.consumeClick() || this.input.enterPressed) this.startCountdown();
      return;
    }
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n !== this.countdownShown && n >= 0) {
        this.countdownShown = n;
        if (n > 0) this.audio.beep(440, 0.12);
      }
      if (this.countdown <= 0) { this.countdownShown = 0; this.goGreen(); }
      return;
    }
    if (this.phase === 'paused') {
      if (this.input.pausePressed || this.input.consumeClick()) this.phase = 'racing';
      return;
    }
    if (this.phase === 'finished') {
      if (this.input.restartPressed || this.input.consumeClick()) {
        this.frozen = false;
        this.phase = 'title';
        this.reset();
      }
      return;
    }
    // Racing.
    if (this.input.pausePressed) { this.phase = 'paused'; return; }
    if (this.input.restartPressed) { this.reset(); return; }
    this.stepRace(dt);
  }

  snapshot() {
    return {
      phase: this.phase,
      raceTime: +this.raceTime.toFixed(2),
      lap: this.player.lap,
      position: this.player.position,
      speedKmh: this.player.kmh,
      finished: this.player.finished,
      bestLap: this.player.bestLap,
      cars: this.cars.map((c) => ({ num: c.spec.num, pos: c.position, lap: c.lap, prog: Math.round(c.progress), kmh: c.kmh })),
    };
  }
}

// ---- boot ----
const canvas = document.getElementById('game');
canvas.width = CANVAS_W;
canvas.height = CANVAS_H;
const game = new Game(canvas);
window.__race = game;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (params.get('autoplay') === '1') game.autoplay = true;
if (shot && SHOT_NAMES.includes(shot)) setupShot(game, shot);
// The loop always runs: in shot mode the sim is frozen and the loop keeps
// drawing the same frame, so the screenshot is stable.
const loop = (now) => { game.frame(now); requestAnimationFrame(loop); };
requestAnimationFrame(loop);
