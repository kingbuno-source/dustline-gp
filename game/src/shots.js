// Dustline GP — shots.js: the four screenshot scenes. Each one fast-forwards a
// real race with the same seeded physics the player gets, then freezes the
// frame — so every screenshot is a genuine render of the game's own code, and
// the same scene replays identically from its seed.
//
// 1-cover.jpg  lap 1, the six-car pack through the S-curves (densest frame)
// 2-start.jpg  lights out, the grid launching off the start line
// 3-drift.jpg  the player sliding the hairpin, smoke and skid marks showing
// 4-finish.jpg the player crossing the line, results table up
import { LAPS } from './config.js';

export const SHOT_NAMES = ['cover', 'start', 'drift', 'finish'];

export function setupShot(game, name) {
  const g = game;
  g.autoplay = true;
  g.phase = 'racing';
  g.raceTime = 0;
  g.countdown = 0;
  switch (name) {
    case 'cover': {
      // Lap 2, mid-pack: 95 s of racing puts the field through the hairpin.
      g.fastForward(95);
      g.focusPack();
      g.zoom = 0.9;
      break;
    }
    case 'start': {
      // Lights out: 1.4 s after green, the grid is launching, speeds building.
      g.fastForward(1.4);
      g.focusStart();
      g.zoom = 0.85;
      break;
    }
    case 'drift': {
      // Scripted drift, honestly driven: the player reaches the hairpin
      // about 19 s in, enters it hot, steering hard with the throttle on
      // for 1.6 s, so the rear steps out.
      g.fastForward(19);
      const p = g.player;
      const savedAuto = g.autoplay;
      g.autoplay = false;
      for (let i = 0; i < 96; i++) g.stepRace(1 / 60, { steer: 1, throttle: 0.7, brake: 0, nitro: false });
      g.autoplay = savedAuto;
      g.focusCar(p);
      g.zoom = 1.0;
      break;
    }
    case 'finish': {
      // The full race, fast-forwarded to the line: the player crosses it and
      // the results table comes up. The race really happened — same physics,
      // same seed — just advanced without drawing.
      // The race is start + 3 laps, about 265 s for the player; the results
      // screen comes up 6 s after the player finishes, and fastForward stops
      // there, so 270 s lands on the results table.
      g.fastForward(270);
      g.focusCar(g.player);
      g.zoom = 0.9;
      break;
    }
    default:
      g.focusPack();
      g.zoom = 0.8;
  }
  g.frozen = true;
  g.updatePositions();
}

// What the driver reads back after a scene loads (for the playtest log).
export function shotSummary(game) {
  const p = game.player;
  return {
    phase: game.phase,
    raceTime: +game.raceTime.toFixed(2),
    lap: p.lap,
    position: p.position,
    speedKmh: p.kmh,
    finished: p.finished,
    bestLap: p.bestLap,
    leaders: game.cars.map((c) => `#${c.spec.num}:${c.position}`).join(' '),
  };
}
