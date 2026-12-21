import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch, models, fit } from './assets';
import { BLOCKS, CURB_Y, PAL, SHOPS, FILM_STUDIO, rng, SEED } from './config';
import { Shopfronts, ensureFonts } from './shopfront';
import { buildChawls, ChawlSpec } from './chawl';

const C = 'city-commercial/';
const SHOP_BUILDINGS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(n => C + 'building-' + n);
const LOT = 12, SETBACK = 0.3;

export async function buildBlocks(parent: THREE.Object3D) {
  await ensureFonts();
  const rand = rng(SEED), pickWall = () => PAL.walls[Math.floor(rand() * PAL.walls.length)];
  const b = new Batch('blocks'), fronts = new Shopfronts(), chawls: ChawlSpec[] = [];
  const tanks: THREE.BufferGeometry[] = [];
  const otherShops = SHOPS.map((_, i) => i).filter(i => i !== FILM_STUDIO);
  let shopCount = 0, bi = 0;

  // place a Kenney building in a lot: lot centre (lx,lz), front faces (dx,dz)
  const building = (key: string, lx: number, lz: number, dx: number, dz: number, tint: number, maxH = 34) => {
    const s = models[key].size; const k = Math.min(11.4 / s.x, 11 / s.z, maxH / s.y);
    const depth = s.z * k, off = LOT / 2 - SETBACK - depth / 2;
    b.place(key, lx + dx * off, CURB_Y, lz + dz * off, Math.atan2(dx, dz), k, tint);
    return { fx: lx + dx * (LOT / 2 - SETBACK), fz: lz + dz * (LOT / 2 - SETBACK) };
  };
  const shop = (key: string, lx: number, lz: number, dx: number, dz: number, shopIdx?: number) => {
    const f = building(key, lx, lz, dx, dz, pickWall());
    fronts.add(shopIdx ?? otherShops[shopCount++ % otherShops.length], f.fx, f.fz, dx, dz);
  };

  for (const bl of BLOCKS) {
    const sx = bl.cx < 0 ? 1 : -1, sz = bl.cz < 0 ? 1 : -1;       // toward the centre street / main road
    const lot = (p: number, q: number) => [bl.cx + sx * LOT * p, bl.cz + sz * LOT * q] as const;
    // 3 shops along the main road (q=+1), fronts face the main road
    for (const p of [-1, 0, 1]) {
      const [lx, lz] = lot(p, 1);
      const corner = bl.id === 'D' && p === 1;
      if (corner) shop(C + 'building-skyscraper-a', lx, lz, 0, sz, FILM_STUDIO);
      else shop(SHOP_BUILDINGS[bi++ % 8], lx, lz, 0, sz);
    }
    // 2 shops along the centre street (p=+1, q=0 and -1), fronts face the centre street
    for (const q of [0, -1]) { const [lx, lz] = lot(1, q); shop(SHOP_BUILDINGS[bi++ % 8], lx, lz, sx, 0); }
    // chawl on the outer z edge (q=-1, p=-1 and 0), front faces outwards
    { const [lx, lz] = lot(-0.5, -1), floors = { A: 4, B: 3, C: 3, D: 4 }[bl.id];
      const dz = -sz, edge = lz + dz * LOT / 2, bodyZ = edge - dz * (1.7 + 4.5);
      chawls.push({ x: lx, y: CURB_Y, z: bodyZ, rotY: Math.atan2(0, dz), floors, wall: PAL.chawlWalls['ABCD'.indexOf(bl.id)] }); }
    // filler on the outer x edge (p=-1, q=0), faces outwards
    { const [lx, lz] = lot(-1, 0); building(SHOP_BUILDINGS[bi++ % 8], lx, lz, -sx, 0, pickWall()); }
    // courtyard (p=0, q=0): tree and a water tank
    { const [lx, lz] = lot(0, 0);
      b.place('city-suburban/tree-large', lx - 2, CURB_Y, lz - 2, 0, fit('city-suburban/tree-large', 8, 'y'));
      tanks.push(new THREE.CylinderGeometry(1.2, 1.2, 2, 12).translate(lx + 3, CURB_Y + 1, lz + 3)); }
  }
  b.build(parent);
  fronts.build(parent, CURB_Y);
  buildChawls(chawls, parent);
  const tank = new THREE.Mesh(mergeGeometries(tanks)!, new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.8 }));
  tank.castShadow = true; tank.name = 'water-tanks'; parent.add(tank);
}
