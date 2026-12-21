// v2 shared config: palette, time presets, layout numbers. Colours are hex numbers.
export const TILE = 12;          // world units per road tile (about 12 m)
export const SEED = 20261221;

export const PAL = {
  walls: [0xf2dfb8, 0xd98b6b, 0xe3b04b, 0xd9a0a8, 0x7fb0a8, 0x8fa8c8, 0xb8d4b0, 0xf4f1ea],
  awnings: [0xd6452b, 0xf2a541, 0x1e6f8c, 0x0f6e56, 0xc0398a, 0x7a1f2b],
  chawlWalls: [0xe3cf9e, 0x9ec7d9, 0xd98b6b, 0xb8d4b0],
  railing: 0x5a3a2a, door: 0x2f6f7a, roof: 0x8a4a3a,
  rickYellow: 0xf2c21a, rickGreen: 0x2e8b3d, canopy: 0x161616, seat: 0x6a3a2a,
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
    hemiSky: 0x6f80d0, hemiGround: 0x241a20, hemiI: 0.55, sun: 0x9fb2ff, sunI: 0.5, sunDir: [-40, 80, -30],
    exposure: 1.15, bloom: 0.7, windows: 1.4, lamps: 1.6, shopGlow: 1.2, signs: 1.25, sea: 0x0f1c3a, sunDisc: false, stars: true },
};

// ---- layout (Step 6). World x = (i-4)*TILE, z = (j-4)*TILE; N = -z, E = +x. ----
export const cellX = (i: number) => (i - 4) * TILE;
export const cellZ = (j: number) => (j - 4) * TILE;
// Measured: the Kenney road kit is flat (tiles 0.02 high, x12 = 0.24). Asphalt runs to about 0.4 of the tile
// (4.8 m from the centre line); the outer ~1.2 m of each tile is a painted footpath strip at the same height.
export const ROAD_HALF = TILE / 2;
export const KERB = 4.8;
export const ROAD_TOP = 0.24;
export const CURB_Y = 0.24;   // top of block slabs (flush with the road tiles)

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
  { id: 'A', cx: -24, cz: -24 }, { id: 'B', cx: 24, cz: -24 },
  { id: 'C', cx: -24, cz: 24 }, { id: 'D', cx: 24, cz: 24 },
];
export const BLOCK_SIZE = 36;
