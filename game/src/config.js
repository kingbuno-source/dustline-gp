// Dustline GP — config.js: every number that defines the race.
// One world unit reads as 1.5 m, so the 2,629-unit lap is a 3.9 km circuit and
// a top speed of 62 units/s reads as 260 km/h on the speedometer.
export const GAME_NAME = 'Dustline GP';
export const CANVAS_W = 1280;
export const CANVAS_H = 720;
export const LAPS = 3;
export const METRES_PER_UNIT = 1.5;
export const KMH_PER_UNIT = 4.2; // 1 unit/s reads as 4.2 km/h, so 62 u/s = 260 km/h
export const TRACK_WIDTH = 96;
export const START_STRAIGHT_Y = 540;

// Centreline control points (clockwise loop, y down). Twelve corners: a long
// start straight, a hairpin, an S-curve, a fast top sweeper and a chicane.
export const TRACK_POINTS = [
  [170, 540], [980, 540], [1100, 480], [1120, 360], [1030, 300], [920, 330],
  [860, 210], [760, 120], [560, 95], [380, 120], [270, 210], [320, 330],
  [210, 420], [150, 500],
];
export const CORNER_COUNT = 12;

// Six cars, told apart by silhouette, colour and number. The player is #1.
export const CARS = [
  { num: 1, name: 'YOU', driver: 'Kingz', color: '#e53238', dark: '#8f1d20', body: 'coupe', topSpeed: 62, accel: 34, grip: 3.4, skill: 0.97 },
  { num: 7, name: 'OKAFOR', driver: 'A. Okafor', color: '#2f7fe0', dark: '#17457e', body: 'openwheel', topSpeed: 61, accel: 33, grip: 3.5, skill: 0.96 },
  { num: 12, name: 'DIALLO', driver: 'M. Diallo', color: '#f2c200', dark: '#8a6d00', body: 'hatch', topSpeed: 60, accel: 35, grip: 3.3, skill: 0.93 },
  { num: 23, name: 'ADEYEMI', driver: 'S. Adeyemi', color: '#2fae4e', dark: '#166b2c', body: 'pickup', topSpeed: 59, accel: 32, grip: 3.2, skill: 0.91 },
  { num: 44, name: 'MENSAH', driver: 'L. Mensah', color: '#8b46d6', dark: '#4d2380', body: 'proto', topSpeed: 63, accel: 31, grip: 3.6, skill: 0.95 },
  { num: 88, name: 'NWOSU', driver: 'K. Nwosu', color: '#ff7a1a', dark: '#96440a', body: 'buggy', topSpeed: 58, accel: 36, grip: 3.1, skill: 0.88 },
];

// Race physics, shared by the player and the AI.
export const PHYSICS = {
  brake: 58,          // units/s^2 of braking
  reverseTop: 14,     // units/s backwards
  steerRate: 2.35,    // rad/s at full lock, scaled by speed
  grip: 3.4,          // how fast velocity aligns to heading (1/s)
  driftSlip: 0.42,    // slip angle (rad) above which a drift starts
  driftGrip: 1.15,    // grip while drifting (loose rear end)
  grassDrag: 0.55,    // extra drag multiplier on grass (0..1 of grip loss)
  grassTop: 34,       // top speed on grass
  nitroBoost: 1.38,   // top-speed multiplier while boosting
  nitroTime: 2.6,     // seconds of boost per charge
  nitroCharges: 3,    // charges at the start, +1 per lap, max 3
  driftRegen: 0.22,   // nitro charge regained per second of drift
  collideRest: 0.45,  // bounce between cars
};

// Scenery counts — these are what make the frames dense.
export const SCENERY = {
  trees: 46,          // acacia trees dotted outside the track
  tyreStacks: 26,     // tyre stacks guarding corner exits
  crowdDots: 420,     // spectators in the two grandstands
  grassTufts: 900,    // grass speckles, seeded so every render matches
  skidMax: 900,       // skid-mark segments kept on screen
};

// HUD and timing.
export const HUD = {
  speedWarn: 200,     // km/h above which the speed readout goes amber
  gapDecimals: 1,
  timeDecimals: 3,
};
