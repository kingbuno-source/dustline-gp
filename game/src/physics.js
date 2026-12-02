// Dustline GP — physics.js: one car. Velocity is a vector; heading is where the
// nose points. Grip drags velocity toward heading, and when the driver steers
// hard at speed the rear steps out into a drift: low grip, smoke, skid marks,
// and a little nitro earned back for holding it.
//
// Lap timing is event-based (crossing the start line), while race position uses
// totalS, the wrapped distance driven since the green light — the grid sits
// behind the line, so a raw loop distance would rank a car still on the grid
// ahead of one that already crossed it.
import { PHYSICS, LAPS } from './config.js';

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function angDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export class Car {
  constructor(spec, track, slot) {
    this.spec = spec;
    this.track = track;
    this.x = slot.x; this.y = slot.y;
    this.heading = slot.heading;
    this.vx = 0; this.vy = 0;
    this.speed = 0;
    this.s = slot.s;               // distance along the loop at the last fix
    this.lastS = slot.s;
    this.totalS = 0;               // distance driven since the green light
    this.progress = 0;             // = totalS, used for race positions
    this.lap = 1;
    this.started = false;          // crossed the line once since the green
    this.raceTime = 0;             // time since lights out
    this.lapStart = 0;             // race time at the current lap's start
    this.lapTimes = [];
    this.bestLap = null;
    this.finished = false;
    this.finishTime = null;
    this.position = 1;
    this.gapToLeader = 0;
    this.nitro = PHYSICS.nitroCharges;
    this.boosting = false;
    this.boostTime = 0;
    this.drifting = false;
    this.driftTime = 0;
    this.offTrack = false;
    this.wrongWay = false;
    this.wrongWayTime = 0;
    this.skid = [];                // skid-mark segments [{x1,y1,x2,y2,a}]
    this.smoke = [];               // drift smoke puffs [{x,y,r,a}]
    this.finishedLapCount = 0;
  }

  get kmh() { return Math.round(Math.abs(this.speed) * 4.2); }

  // One fixed step (dt seconds). steer: -1..1, throttle: 0..1, brake: 0..1,
  // nitro: true while the boost button is held.
  step(dt, steer, throttle, brake, nitro) {
    if (this.finished) { this.coast(dt); return; }
    const track = this.track;
    const near = track.nearest(this.x, this.y, Math.round(this.s / 2));
    this.s = near.s;
    this.offTrack = Math.abs(near.lat) > 48;
    // Wrapped distance step: forward crossings wrap s from ~length to ~0.
    let ds = this.s - this.lastS;
    if (ds < -track.length * 0.5) { ds += track.length; this.crossStart(); }
    else if (ds > track.length * 0.5) { ds -= track.length; this.crossStartBackwards(); }
    this.lastS = this.s;
    this.totalS += ds;
    this.progress = this.totalS;

    // Wrong way: moving against the track direction for a while.
    const along = this.vx * Math.cos(this.heading) + this.vy * Math.sin(this.heading);
    const movingBack = along < -6 && this.speed > 8;
    this.wrongWayTime = movingBack ? this.wrongWayTime + dt : 0;
    this.wrongWay = this.wrongWayTime > 0.8;

    // Nitro.
    this.boosting = false;
    if (nitro && this.nitro > 0 && throttle > 0 && !this.offTrack) {
      this.boosting = true;
      this.boostTime += dt;
      if (this.boostTime >= PHYSICS.nitroTime) {
        this.nitro -= 1;
        this.boostTime = 0;
      }
    } else this.boostTime = 0;

    // Longitudinal forces.
    const top = this.spec.topSpeed * (this.boosting ? PHYSICS.nitroBoost : 1) * (this.offTrack ? PHYSICS.grassTop / this.spec.topSpeed : 1);
    let a = 0;
    if (throttle > 0) a += this.spec.accel * throttle * (1 - Math.max(0, this.speed) / top);
    if (brake > 0) a -= PHYSICS.brake * brake * Math.sign(this.speed || 1);
    if (throttle <= 0 && brake <= 0) a -= Math.sign(this.speed) * 6; // rolling drag
    this.speed = clamp(this.speed + a * dt, -PHYSICS.reverseTop, top + 8);

    // Steering: less lock at speed, and a drift when the lock is hard.
    const spd = Math.abs(this.speed);
    const steerAuthority = 1 / (1 + spd * 0.022);
    const wantTurn = steer * PHYSICS.steerRate * steerAuthority;
    const velHeading = spd > 0.5 ? Math.atan2(this.vy, this.vx) : this.heading;
    const slip = Math.abs(angDiff(this.heading, velHeading));
    this.drifting = spd > 26 && Math.abs(steer) > 0.72 && slip > PHYSICS.driftSlip * 0.55;
    if (this.drifting) {
      this.driftTime += dt;
      this.nitro = Math.min(PHYSICS.nitroCharges, this.nitro + PHYSICS.driftRegen * dt);
    } else this.driftTime = 0;
    this.heading += wantTurn * dt * Math.sign(this.speed || 1);

    // Grip pulls velocity toward the nose; drift loosens it.
    const grip = this.drifting ? PHYSICS.driftGrip : this.spec.grip * (this.offTrack ? PHYSICS.grassDrag : 1);
    const hx = Math.cos(this.heading), hy = Math.sin(this.heading);
    const fwd = this.vx * hx + this.vy * hy;
    const latX = this.vx - fwd * hx, latY = this.vy - fwd * hy;
    const decay = Math.exp(-grip * dt);
    // The scalar speed is the authority (accel, brake and drag all act on
    // it), so the forward velocity component takes it directly; the lateral
    // part decays at the grip rate, which is what makes a hard turn step the
    // tail out and then catch again.
    const newFwd = this.speed;
    this.vx = newFwd * hx + latX * decay;
    this.vy = newFwd * hy + latY * decay;
    this.speed = Math.hypot(this.vx, this.vy) * Math.sign(newFwd || 1);

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    // Soft wall: the track edge pushes the car back and scrubs speed.
    const after = track.nearest(this.x, this.y, Math.round(this.s / 2));
    if (Math.abs(after.lat) > 52) {
      const push = (Math.abs(after.lat) - 52) * 0.9;
      const nx = -Math.sin(after.heading) * Math.sign(after.lat);
      const ny = Math.cos(after.heading) * Math.sign(after.lat);
      this.x -= nx * push; this.y -= ny * push;
      this.vx *= 0.86; this.vy *= 0.86;
      this.speed *= 0.86;
    }

    // Skid marks + smoke while drifting.
    if (this.drifting && spd > 20) {
      const bx = this.x - Math.cos(this.heading) * 12, by = this.y - Math.sin(this.heading) * 12;
      const px = -Math.sin(this.heading), py = Math.cos(this.heading);
      this.skid.push({ x1: bx + px * 6, y1: by + py * 6, x2: bx - px * 6, y2: by - py * 6, a: 0.55 });
      if (this.skid.length > 900) this.skid.splice(0, this.skid.length - 900);
      this.smoke.push({ x: bx, y: by, r: 5 + Math.random() * 6, a: 0.5 });
    }
    for (const p of this.smoke) { p.r += 14 * dt; p.a -= 0.55 * dt; }
    this.smoke = this.smoke.filter((p) => p.a > 0);
    for (const m of this.skid) m.a *= 1 - 0.004;
  }

  coast(dt) {
    this.vx *= Math.exp(-2 * dt); this.vy *= Math.exp(-2 * dt);
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.speed = Math.hypot(this.vx, this.vy);
  }

  crossStart() {
    // The first forward crossing is the race start, not a completed lap.
    if (!this.started) {
      this.started = true;
      this.lapStart = this.raceTime;
      return;
    }
    if (this.lap > LAPS) return;
    const lapTime = this.raceTime - this.lapStart;
    this.lapTimes.push(lapTime);
    if (this.bestLap === null || lapTime < this.bestLap) this.bestLap = lapTime;
    this.lap += 1;
    this.lapStart = this.raceTime;
    this.nitro = Math.min(PHYSICS.nitroCharges, this.nitro + 1);
    this.finishedLapCount += 1;
    if (this.lap > LAPS) {
      this.finished = true;
      this.finishTime = this.raceTime;
    }
  }

  crossStartBackwards() {
    // Drove over the line backwards: undo the lap if we just counted one.
    if (this.started && this.finishedLapCount > 0 && this.lapTimes.length > 0) {
      this.lapTimes.pop();
      this.lap -= 1;
      this.finishedLapCount -= 1;
      this.finished = false;
      this.finishTime = null;
    }
  }

  // Soft car-car collision: push apart along the line between centres.
  static collide(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    const min = 30;
    if (d === 0 || d >= min) return;
    const nx = dx / d, ny = dy / d;
    const push = (min - d) / 2;
    a.x -= nx * push; a.y -= ny * push;
    b.x += nx * push; b.y += ny * push;
    const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (rel < 0) {
      const j = -rel * PHYSICS.collideRest;
      a.vx -= j * nx; a.vy -= j * ny;
      b.vx += j * nx; b.vy += j * ny;
    }
  }
}
