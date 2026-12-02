// Dustline GP — ai.js: the rival driver. It chases a point on the racing line
// ahead of the car, brakes for the corner it is about to reach, and eases off
// when it pulls away (rubber-banding keeps the field close for a whole race).
// Each driver has its own skill, so the same brain drives six different cars.
import { mulberry32 } from './random.js';

function angDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

export class AIDriver {
  constructor(car, seed) {
    this.car = car;
    this.rng = mulberry32(seed);
    // A personal offset from the racing line: each driver takes its own line.
    this.lineBias = (this.rng() - 0.5) * 0.5;
    this.skill = car.spec.skill;
    this.mistakeTimer = 6 + this.rng() * 14; // seconds until a small mistake
    this.mistake = 0;                        // 0 = clean, >0 = running wide
    this.targetSpeed = 0;
  }

  // Returns { steer, throttle, brake, nitro } for one step.
  drive(dt, leaderProgress) {
    const car = this.car;
    const track = car.track;
    const s = car.s;

    // Occasional mistake: run wide for a second, then recover.
    this.mistakeTimer -= dt;
    if (this.mistakeTimer <= 0) {
      this.mistake = 0.9 + this.rng() * 0.8;
      this.mistakeTimer = 9 + this.rng() * 16;
    }
    if (this.mistake > 0) this.mistake -= dt;

    // Look ahead further when fast; aim at the racing line there. The floor
    // is long enough that a car on the straight never has to turn hard.
    const speed = Math.abs(car.speed);
    const ahead = 70 + speed * 1.6;
    const rp = track.racingPoint(s, ahead, this.skill);
    const wantHeading = Math.atan2(rp.y - car.y, rp.x - car.x);
    let steer = Math.max(-1, Math.min(1, angDiff(car.heading, wantHeading) * 1.6));
    if (this.mistake > 0) steer = Math.max(-1, Math.min(1, steer + 0.55));
    // Nearly stopped: creep forward along the track instead of braking —
    // braking from a standstill only drives the car backwards.
    if (speed < 3) {
      const th = track.heading[Math.round(s / 2) % track.count] || car.heading;
      steer = Math.max(-1, Math.min(1, angDiff(car.heading, th) * 1.6));
      return { steer, throttle: 0.7, brake: 0, nitro: false };
    }

    // Braking: the corner speed at the look-ahead point caps our speed.
    const corner = track.cornerSpeed(s, ahead + 60);
    const rubber = this.rubberBand(leaderProgress);
    this.targetSpeed = Math.min(car.spec.topSpeed * this.skill, corner) * rubber;
    let throttle = 0, brake = 0;
    if (speed < this.targetSpeed - 1.5) throttle = 1;
    else if (speed > this.targetSpeed + 4) brake = 1;
    else throttle = 0.35;

    // Nitro on the start straight when the race is close.
    const nitro = car.nitro > 0 && speed > 30 && Math.abs(rp.curve) < 0.0006 && this.rng() < 0.012;

    return { steer, throttle, brake, nitro };
  }

  // Rubber band: up to +6% speed when 300+ units behind the leader, -4% when
  // 200+ ahead, so the field stays close without feeling fake.
  rubberBand(leaderProgress) {
    const gap = leaderProgress - this.car.progress;
    if (gap > 300) return 1.06;
    if (gap > 150) return 1.03;
    if (gap < -200) return 0.96;
    return 1;
  }
}

// The player on autopilot (screenshots and the playtest) uses the same brain.
export class AutoDriver extends AIDriver {
  constructor(car, seed) {
    super(car, seed);
    this.skill = 0.99;
  }
}
