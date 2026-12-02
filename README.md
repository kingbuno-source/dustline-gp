# dustline-gp

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/kingbuno-source/dustline-gp/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/kingbuno-source/dustline-gp/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Dustline GP — 6 cars, 3 laps, 12 corners, 3.9 km desert circuit, nitro boosts, drift physics, live timing. A top-down arcade racer: brake early for the hairpin, drift the S-curves to regrow nitro, spend 3 nitro charges on the start straight, and chase a 3-lap race against 5 AI rivals with live positions, gaps, lap times and a best-lap board. The 6 cars each drive differently (top speeds 58–63 units/s, grip 3.1–3.6, skill 0.88–0.97), the 2,629-unit lap holds a hairpin, S-curves, a fast top sweeper and a chicane, and the field finishes within 15 seconds of each other. Fastest lap 1:01.833 (Diallo) in testing; a full race runs about 4:20.

## Run it

```sh
# No build step, no network: open the game directly in desktop Chrome.
open game/index.html
# or serve it:
python3 -m http.server --directory game 8000
# then open http://localhost:8000/
```

Drive with Arrows / WASD, Space for nitro, P to pause, R to race again. Sound is synthesised in the browser (engine hum, skid noise, beeps, finish chime) — no audio files.

## How it is built

- `game/src/config.js` — every number that defines the race: 6 cars, 3 laps, 12 corners, 3.9 km lap, physics constants, scenery counts.
- `game/src/track.js` — the closed Catmull-Rom circuit, resampled to even 2-unit spacing; racing line, corner speeds, grid slots.
- `game/src/physics.js` — one car: velocity-as-state motion, drift, nitro, soft walls, car-car collisions, lap counting.
- `game/src/ai.js` — 5 AI rivals (racing line, braking, rubber-banding, mistakes) plus the player autopilot used for screenshots.
- `game/src/render.js` — the world (pre-rendered static layer), the 6 car silhouettes, and the HUD: position tower, lap counter, race clock, speed, nitro pips, minimap.
- `game/src/shots.js` — the 4 screenshot scenes: cover (mid-race pack), start (lights out), drift (hairpin slide), finish (results table).
- `game/src/main.js` — the game loop, states, camera, deterministic fast-forward.
- `game/src/audio.js`, `game/src/input.js`, `game/src/random.js` — synth sound, keyboard/mouse/touch, seeded RNG.
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to the output directory and writes `dossier.json`. Run twice, the output is byte-identical.
- `screenshots/` — 4 real renders from headless Chromium, 1280×720, 95–110 KB each.

## Screenshots

1. `1-cover.jpg` — the pack through the S-curves, lap 1, P3, 117 km/h.
2. `2-start.jpg` — lights out, all 6 cars launching off the checkered line.
3. `3-drift.jpg` — the player sliding the hairpin at 359 km/h on nitro, smoke up.
4. `4-finish.jpg` — RACE COMPLETE with the full results table (winner 4:20.433).

---

<sub>Entered on [make.fun](https://make.fun/?ref=tj9qhgkg&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
