import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch } from './assets';
import { TILE, PAL, ROT, cellX, cellZ, BLOCKS, BLOCK_SIZE, CURB_Y } from './config';

const cells = new Set<string>();
const add = (i: number, j: number) => cells.add(i + ',' + j);
// Andheri grid: i, j in 0..8 with i%4==0 or j%4==0; Juhu Road j=4, i=-1..-9; promenade i=-10, j=1..7
for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) if (i % 4 === 0 || j % 4 === 0) add(i, j);
for (let i = -1; i >= -9; i--) add(i, 4);
for (let j = 1; j <= 7; j++) add(-10, j);
export const isRoad = (i: number, j: number) => cells.has(i + ',' + j);
export const roadCellList = () => [...cells].map(s => s.split(',').map(Number) as [number, number]);

const R = 'city-roads/';
const CROSSINGS = new Set(['3,4', '5,4', '4,3', '4,5']);

export function buildRoads(parent: THREE.Object3D) {
  const b = new Batch('roads'); b.castShadow = false;
  const S = TILE, tint = PAL.road;
  for (const [i, j] of roadCellList()) {
    const n = isRoad(i, j - 1), e = isRoad(i + 1, j), s = isRoad(i, j + 1), w = isRoad(i - 1, j);
    const x = cellX(i), z = cellZ(j), cnt = +n + +e + +s + +w;
    let key = '', rot = 0;
    if (cnt === 4) key = 'road-crossroad';
    else if (cnt === 3) { key = 'road-intersection'; rot = ROT.tMissing[!n ? 'N' : !e ? 'E' : !s ? 'S' : 'W']; }
    else if (cnt === 2 && n && s) { key = CROSSINGS.has(i + ',' + j) ? 'road-crossing' : 'road-straight'; rot = (key === 'road-crossing' ? ROT.crossing : ROT.straight).NS; }
    else if (cnt === 2 && e && w) { key = CROSSINGS.has(i + ',' + j) ? 'road-crossing' : 'road-straight'; rot = (key === 'road-crossing' ? ROT.crossing : ROT.straight).EW; }
    else if (cnt === 2) { key = 'road-bend'; rot = ROT.bend[w ? (s ? 'WS' : 'NW') : (s ? 'SE' : 'EN')]; }
    else if (cnt === 1) { key = 'road-end'; rot = ROT.endOpen[n ? 'N' : e ? 'E' : s ? 'S' : 'W']; }
    else continue;
    b.place(R + key, x, 0, z, rot, S, tint);
  }
  b.build(parent);
}

export function buildGround(parent: THREE.Object3D) {
  const g = new THREE.Mesh(new THREE.PlaneGeometry(316, 280), new THREE.MeshStandardMaterial({ color: PAL.earth, roughness: 1 }));
  g.rotation.x = -Math.PI / 2; g.position.set(-18, -0.05, 0); g.receiveShadow = true; g.name = 'ground'; parent.add(g);
  const geos = BLOCKS.map(bl => { const bg = new THREE.BoxGeometry(BLOCK_SIZE, 1, BLOCK_SIZE); bg.translate(bl.cx, CURB_Y - 0.5, bl.cz); return bg; });
  const slabs = new THREE.Mesh(mergeGeometries(geos)!, new THREE.MeshStandardMaterial({ color: PAL.footpath, roughness: 0.95 }));
  slabs.receiveShadow = true; slabs.name = 'block-slabs'; parent.add(slabs);
}
