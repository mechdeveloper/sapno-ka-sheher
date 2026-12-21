// v2 shared config: palette, time presets, layout numbers. Colours are hex numbers.
export const TILE = 10;          // world units per road tile (about 10 m); all layout derives from this
export const SEED = 20261221;

export const PAL = {
  walls: [0xf2dfb8, 0xd98b6b, 0xe3b04b, 0xd9a0a8, 0x7fb0a8, 0x8fa8c8, 0xb8d4b0, 0xf4f1ea],
  awnings: [0xd6452b, 0xf2a541, 0x1e6f8c, 0x0f6e56, 0xc0398a, 0x7a1f2b],
  chawlWalls: [0xe3cf9e, 0x9ec7d9, 0xd98b6b, 0xb8d4b0],
  railing: 0x5a3a2a, door: 0x2f6f7a, roof: 0x8a4a3a,
  rickBlack: 0x1b1b1e, rickYellow: 0xf2c21a, seat: 0x6a3a2a,   // the auto itself is built in scripts/v2-blender-auto.py (these are the same colours)
  road: 0xc8c0b4, footpath: 0xb9ae9c, earth: 0x8a8478, grass: 0x9aa873,
  sand: 0xe6cf9a, wetSand: 0xc9b07a, foam: 0xffffff, palmLeaf: 0x4f8f4a, palmTrunk: 0x8a6a4a,
  litWindow: 0xffc27a, lamp: 0xffd27a, shopGlow: 0xffd9a0, darkGlass: 0x2a3340,
};

export type TimeKey = 'day' | 'evening' | 'night';
export const TIME_KEYS: TimeKey[] = ['day', 'evening', 'night'];
export const TIME_LABEL: Record<TimeKey, string> = { day: 'Day', evening: 'Evening', night: 'Night' };

export interface Preset {
  skyTop: number; skyHorizon: number; fog: number; fogDensity: number;
  hemiSky: number; hemiGround: number; hemiI: number;
  sun: number; sunI: number; sunDir: [number, number, number];
  exposure: number; bloom: number;
  windows: number; lamps: number; shopGlow: number; signs: number;
  sea: number; sunDisc: boolean; stars: boolean;
}
export const PRESETS: Record<TimeKey, Preset> = {
  day: { skyTop: 0x4f9fe0, skyHorizon: 0xcfe6f2, fog: 0xcfe0e8, fogDensity: 0.0035,
    hemiSky: 0xffffff, hemiGround: 0x9a8468, hemiI: 1.0, sun: 0xfff1d6, sunI: 2.6, sunDir: [60, 90, 40],
    exposure: 1.0, bloom: 0.15, windows: 0, lamps: 0, shopGlow: 0, signs: 0.9, sea: 0x2f8fa8, sunDisc: true, stars: false },
  evening: { skyTop: 0x4a5a9a, skyHorizon: 0xff9a5a, fog: 0xe8a070, fogDensity: 0.0045,
    hemiSky: 0xffc9a0, hemiGround: 0x4a3040, hemiI: 0.75, sun: 0xff8a4a, sunI: 2.0, sunDir: [-100, 16, -45],
    exposure: 1.05, bloom: 0.45, windows: 0.8, lamps: 1.0, shopGlow: 0.7, signs: 1.0, sea: 0x8a5f6a, sunDisc: true, stars: false },
  night: { skyTop: 0x0b1030, skyHorizon: 0x2f2f5a, fog: 0x1a1f40, fogDensity: 0.006,
    hemiSky: 0x6f80d0, hemiGround: 0x241a20, hemiI: 0.75, sun: 0x9fb2ff, sunI: 0.8, sunDir: [-40, 80, -30],
    exposure: 1.15, bloom: 0.7, windows: 1.4, lamps: 1.6, shopGlow: 1.2, signs: 1.25, sea: 0x0f1c3a, sunDisc: false, stars: true },
};

// ---- layout (Step 6). World x = (i-4)*TILE, z = (j-4)*TILE; N = -z, E = +x. ----
export const cellX = (i: number) => (i - 4) * TILE;
export const cellZ = (j: number) => (j - 4) * TILE;
// Measured: the Kenney road kit is flat (tiles 0.02 high, scaled by TILE). Asphalt runs to about 0.4 of the tile
// from the centre line; the outer ~10% of each tile is a painted footpath strip at the same height.
export const ROAD_HALF = TILE / 2;
export const KERB = 0.4 * TILE;
export const ROAD_TOP = 0.02 * TILE;
export const CURB_Y = ROAD_TOP;   // top of block slabs (flush with the road tiles)

// Base rotation (radians about Y) per tile shape. Unrotated tiles: straight and crossing run E-W;
// T-junction is closed on N; bend joins W and S; end is open to E. +90 degrees turns E->N->W->S.
// Directions: N=0 E=1 S=2 W=3 (N is -z).
export const ROT = {
  straight: { EW: 0, NS: Math.PI / 2 },
  crossing: { EW: 0, NS: Math.PI / 2 },
  tMissing: { N: 0, W: Math.PI / 2, S: Math.PI, E: Math.PI * 1.5 },
  bend: { WS: 0, SE: Math.PI / 2, EN: Math.PI, NW: Math.PI * 1.5 },
  endOpen: { E: 0, N: Math.PI / 2, W: Math.PI, S: Math.PI * 1.5 },
};
export const BLOCKS = [
  { id: 'A', cx: -2 * TILE, cz: -2 * TILE }, { id: 'B', cx: 2 * TILE, cz: -2 * TILE },
  { id: 'C', cx: -2 * TILE, cz: 2 * TILE }, { id: 'D', cx: 2 * TILE, cz: 2 * TILE },
];
export const BLOCK_SIZE = 3 * TILE;

// ---- shops (Step 7). hi = Devanagari (drawn large on top), en = English (below) ----
export interface Shop { en: string; hi: string; bg: string; fg: string; }
export const SHOPS: Shop[] = [
  { en: 'Raju Chai Centre', hi: 'राजू चाय', bg: '#7a1f2b', fg: '#FFC93C' },
  { en: 'Shree Vada Pav', hi: 'श्री वडा पाव', bg: '#F2A541', fg: '#1B1F3B' },
  { en: 'Laxmi Kirana', hi: 'लक्ष्मी किराना', bg: '#1E6F8C', fg: '#F4F1EA' },
  { en: 'Mobile Repair', hi: 'मोबाइल रिपेयर', bg: '#2b2b2b', fg: '#5DCAA5' },
  { en: 'Bombay Tailors', hi: 'बॉम्बे टेलर्स', bg: '#5a3a7a', fg: '#F4F1EA' },
  { en: 'Sai Medical', hi: 'साई मेडिकल', bg: '#0f6e56', fg: '#F4F1EA' },
  { en: 'Irani Cafe', hi: 'ईरानी कैफ़े', bg: '#3b2a1f', fg: '#FFC93C' },
  { en: 'Film Studio Gate', hi: 'फ़िल्म स्टूडियो', bg: '#1B1F3B', fg: '#ff7ab0' },
  { en: 'Anand Sweets', hi: 'आनंद स्वीट्स', bg: '#c0398a', fg: '#F4F1EA' },
  { en: 'Gupta Paan', hi: 'गुप्ता पान', bg: '#0f6e56', fg: '#FFC93C' },
  { en: 'Maharaja Saree', hi: 'महाराजा साड़ी', bg: '#7a1f2b', fg: '#F4F1EA' },
  { en: 'Udupi Lunch Home', hi: 'उडुपी लंच होम', bg: '#F4F1EA', fg: '#7a1f2b' },
  { en: 'Star Xerox', hi: 'स्टार ज़ेरॉक्स', bg: '#1B1F3B', fg: '#5DCAA5' },
  { en: 'Ganesh Hardware', hi: 'गणेश हार्डवेयर', bg: '#F2A541', fg: '#1B1F3B' },
  { en: 'New Bombay Bakery', hi: 'न्यू बॉम्बे बेकरी', bg: '#3b2a1f', fg: '#FFC93C' },
  { en: 'Pooja Flowers', hi: 'पूजा फूल भंडार', bg: '#1E6F8C', fg: '#F4F1EA' },
];
export const FILM_STUDIO = 7;

export function rng(seed: number) { // mulberry32, fixed seed so the city is identical on every load
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---- camera views (tuned by eye; Step 10 re-tunes) ----
export type ViewKey = 'street' | 'beach';
export const VIEWS: Record<ViewKey, { pos: [number, number, number]; target: [number, number, number]; label: string }> = {
  street: { pos: [-50, 10.5, 1.5], target: [-8, 3, 0], label: 'Street' },
  beach: { pos: [-128, 9, 20], target: [-190, 1, -4], label: 'Beach' },
};

// ---- evening 2: gameplay numbers (every tunable lives here; each step adds its own section) ----
export const PLAY = {
  // Every car, parked or moving: real small-car size, so two pass each other in the lanes and clear the parked ones.
  // The body is scaled to width x length and by `ky` in height; the wheels scale by `wheel` in height and length, so they stay round.
  car: {
    width: 1.6, ky: 1.2, wheel: 1.3,
    length: { sedan: 4.0, 'hatchback-sports': 3.7, suv: 4.0, taxi: 3.9, van: 3.9, delivery: 4.6, truck: 4.4 } as Record<string, number>,
  },
  char: {
    menHeight: 1.72, womenHeight: 1.60,           // metres; the packed models are 1.83 m (men) and 1.81 m (women)
    hair: 0x1c1612,
    skin: [0x7a4a30, 0x8d5a3b, 0xa56b46, 0xb87d55, 0xc68e63, 0xd2a074],
    shirt: [0xf4f1ea, 0x8fa8c8, 0xb8d4b0, 0xf2dfb8, 0xd9a0a8],
    trousers: [0x2a3340, 0x3b2a1f, 0x1B1F3B, 0x8a7a5a],
    kurta: [0xf4f1ea, 0xe3b04b, 0x7fb0a8, 0xd98b6b],
    kurtaBottom: [0xf4f1ea, 0xf2dfb8],
    sari: PAL.awnings,                            // top and bottom get the same colour
    menKurtaShare: 0.4, womenSariShare: 0.6, womenKurtaShare: 0.4,
    fade: 0.25,                                   // seconds to cross-fade for one-off play() calls (the player uses gait blending)
  },
  player: {
    // North of the eastbound traffic lane (cars reach z = -1.8), looking east down the street. The heading is a few degrees
    // left of due east so the camera sits toward the road, clear of the shop awnings (due east pulls it in close).
    spawn: [-30, -2.6] as [number, number], spawnYaw: 1.65,
    walk: 1.9, run: 4.3,                          // m/s (were 2.2 and 5.0: the clips' own stride speeds are 1.24 and 2.9, so those played at 1.8x and looked sped up)
    accel: 10,                                    // 1/s, how fast the velocity follows the input
    turn: 10,                                     // rad/s, cap on how fast the body turns to face the way it moves
    turnEase: 9,                                  // 1/s, the turn also eases (exponential) so direction changes are not snapped
    radius: 0.35, blob: 0.45,
  },
  // Traffic (Step 8). Lanes are `lane` m left of the centre line; junction turns start `nodeR` m from the junction centre.
  traffic: {
    mix: {
      desktop: ['auto', 'auto', 'auto', 'auto', 'auto', 'auto', 'auto', 'taxi', 'taxi', 'taxi', 'hatchback-sports', 'van'] as const,
      phone: ['auto', 'auto', 'auto', 'auto', 'auto', 'taxi', 'taxi', 'hatchback-sports'] as const,
    },
    lane: 1, nodeR: 5, mainWeight: 3,             // junction choices favour the main road and Juhu Road by this
    uTurn: { back: 10, centre: 2, radius: 2.8 },  // the dead ends of the promenade
    big: { len: 3.9, width: 1.6, wheelBase: 2.42 },   // the largest moving vehicle, for working out which turns cross
    speed: { auto: 7, car: 8, left: 3.2, right: 4.2, uTurn: 2.5 },   // m/s
    accel: 2.2, decel: 3, hardDecel: 9,           // m/s^2
    look: 6, lookMax: 18, step: 0.35, side: 0.12, // m: path checked ahead (plus braking distance), sample spacing, side margin
    gap: 0.9, playerGap: 1.4, stopLine: 0.8, askAt: 9,   // m: kept behind a vehicle / the player; where to wait; when to ask for a junction
    reroute: 5, relocate: { after: 25, dist: 60 },       // s and m
    hitHold: 1.5, startClear: 14,                 // s a bumped vehicle stops; m kept empty round the start on load
    honk: { every: 4, spacing: 1.5, range: 45, gain: 0.12 },
    // Where each car model's painted lamps are, in the model's own units (y from the ground, z from its middle):
    // [x inner, x outer, y bottom, z at bottom, y top, z at top]. The glowing lamps lie on top of the paint.
    lamps: {
      taxi: { head: [0.28, 0.55, 0.7, 1.27, 0.8, 1.27], tail: [0.28, 0.55, 0.6, -1.33, 0.7, -1.33] },
      'hatchback-sports': { head: [0.35, 0.55, 0.5, 1.33, 0.6, 1.33], tail: [0.43, 0.55, 0.8, -1.27, 0.89, -1.1] },
      van: { head: [0.34, 0.55, 0.6, 1.28, 0.71, 1.28], tail: [0.28, 0.55, 0.6, -1.33, 0.7, -1.33] },
    } as Record<string, { head: number[]; tail: number[] }>,
  },
  // Gait blend. Stride = metres the planted foot travels back per clip loop, MEASURED from the foot bone while it is on
  // the ground (walk 1.22 m/s over 1.333 s, run 2.94 m/s over 0.8 s, on the baked clips). runPhase: the run clip's left foot is forward at 0.375 of its loop.
  gait: {
    walkStride: 1.22 * (4 / 3), runStride: 2.94 * 0.8, runPhase: 0.375,
    idleOut0: 0.1, idleOut1: 0.9,                 // speed range where idle blends out into walking
    runIn0: 2.4, runIn1: 3.7,                     // speed range where walking blends into running
    weightEase: 14,                               // 1/s, smoothing of the blend weights
  },
  cam: {
    foot: { dist: 5.5, distPortrait: 6.5, pitch: 0.30, pivotH: 1.45, fov: 50, fovPortrait: 62 },
    pitchMin: -0.15, pitchMax: 1.1,
    mouseSens: 0.005, touchSens: 0.006,           // rad per pixel
    follow: 12,                                   // 1/s, how fast the pivot follows the target
    wallPad: 0.3, minDist: 1.2, easeOut: 4,       // m: stay this far from walls, never closer than minDist, ease back out at 4 m/s
    // On foot the camera swings behind the character's heading while it moves (like GTA), capped at 90 deg/s, gently when moving
    // sideways, only after `idle` seconds without a drag and only above `minSpeed` m/s.
    auto: {   // the on-foot camera follows the character's heading (GTA style); see followCam.ts
      rate: 3, maxRate: Math.PI / 2,               // 1/s ease and rad/s cap (no more than 90 deg/s)
      idle: 1.5, minSpeed: 0.3,                    // s after the last drag, m/s under which nothing follows
      side: 0.2,                                   // follow strength while moving sideways (1 = moving forward or pulling back)
      backFrom: 137 * Math.PI / 180, backFull: 150 * Math.PI / 180,   // input more than this far from forward = pulling back
      release: 6, releaseMax: Math.PI,             // 1/s and rad/s: how fast the walking frame returns to the camera after a pull-back
    },
    clear: 2.2, clearY: 1.2, leanIn: 5, leanOut: 2.5, leanLook: 0.6,   // m sideways and m in height the camera keeps from awnings, signs and ceilings (it leans away, 1/s in and out)
  },
  // The auto (Step 6). Kinematic bicycle model on flat ground; arcade numbers.
  drive: {
    thrust: 8.0, drag: 0.55,                      // v += (thrust * gas - drag * v) dt: top speed thrust / drag = 14.5 m/s (52 km/h)
    friction: 1.0, brake: 16, reverseAccel: 4, reverseMax: 4,   // m/s^2 (rolling friction without gas), m/s
    sandMul: 0.45,                                // thrust (and so top speed) on sand
    steerRate: 3.5, steerReturn: 5,               // 1/s toward the input, and back to centre
    maxSteer: 0.60, steerSpeed: 5.5, wheelBase: 1.75,   // rad wheel angle at standstill, m/s at which it is halved by 1/(1+(v/5.5)^2), m
    radius: 0.7, offset: 0.75,                    // two collision circles at +-0.75 m along the heading
    bounce: 1.35, keep: 0.75, nudge: 1.5,         // velocity reflection, speed kept at a full 3 m/s hit, yaw nudge per metre of penetration
    bumpSpeed: 3, shake: 0.15,                    // impact speed that makes a bump sound and camera shake (s)
    rollK: 0.018, rollMax: 0.14, pitchK: 0.006, pitchMax: 0.05, bodyEase: 8,   // body lean (rad), applied to the body mesh only
    wheelR: 0.22, blob: 1.3,
    enterRange: 2.2, exitSpeed: 1.5,              // m to a parked auto to get in, m/s under which you can get out
    seat: { y: 0.9, z: 0.25 },                    // driver seat top in the auto's own space
    pose: { thigh: -1.45, shin: 1.5, arm: -0.9, forearm: -0.5 },   // rad about the character's right axis, applied after the mixer
    cam: { dist: 7.5, distPortrait: 9, pitch: 0.28, pivotH: 1.6, fov: 50, fovPortrait: 62, fovGain: 8, vRef: 14, idle: 1.5, ease: 3 },
  },
};

// ---- HUD and minimap (Step 7) ----
export const HUD = {
  money: { start: 2000 },                         // Rs
  placeHyst: 3,                                   // m: the area name changes only when the player is this far inside the new area
  map: {
    size: 150, sizeSmall: 96,                     // px (css) of the round minimap: desktop, phone / small window
    radiusFoot: 62, radiusDrive: 90, ease: 3,     // m of world from the centre to the rim, and 1/s ease between the two
    layerPx: 2,                                   // px per metre of the pre-drawn map
    x0: -220, x1: 60, z0: -80, z1: 80,            // m: what the map covers (x west to east, z north to south)
    bigMax: 720, bigSide: 190,                    // css px kept free on each side of the big map on a phone in landscape (the driving buttons)
                                     // css px, widest the big map gets (and 92% of the window)
    c: { earth: '#5b5a52', sea: '#1d5a74', sand: '#e6cf9a', wet: '#c9b07a', grass: '#7f8f5e', slab: '#a79b86', road: '#2b2f45', roadLine: '#f4f1ea', prom: '#8a7f6e', auto: '#f2c21a', ink: '#1B1F3B', gold: '#FFC93C' },
  },
};

// the name shown for where you are (x decides); the HUD adds hysteresis
export const PLACES = [
  { maxX: -135, en: 'Juhu Beach', hi: 'जुहू बीच' },
  { maxX: -47, en: 'Juhu Road', hi: 'जुहू रोड' },
  { maxX: Infinity, en: 'Andheri West', hi: 'अंधेरी वेस्ट' },
];
export const placeAt = (x: number) => PLACES.find(p => x <= p.maxX)!;
