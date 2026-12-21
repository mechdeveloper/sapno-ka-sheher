import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch, models, fit, frontPlane } from './assets';
import { BLOCKS, CURB_Y, PAL, SHOPS, FILM_STUDIO, rng, SEED, TILE } from './config';
import { Shopfronts, ensureFonts } from './shopfront';
import { addBox, addCircle } from './collide';
import { buildChawls, ChawlSpec, CHAWL_D, CHAWL_FRONT_INSET } from './chawl';

const C = 'city-commercial/';
const SHOP_BUILDINGS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(n => C + 'building-' + n);
const LOT = TILE, SETBACK = 0.3;

export async function buildBlocks(parent: THREE.Object3D) {
  await ensureFonts();
  const rand = rng(SEED), pickWall = () => PAL.walls[Math.floor(rand() * PAL.walls.length)];
  const b = new Batch('blocks'), fronts = new Shopfronts(), chawls: ChawlSpec[] = [];
  const tanks: THREE.BufferGeometry[] = [];
  const otherShops = SHOPS.map((_, i) => i).filter(i => i !== FILM_STUDIO);
  let shopCount = 0, bi = 0;

  // place a Kenney building in a lot: lot centre (lx,lz), front faces (dx,dz). Returns centre, scale and width.
  const building = (key: string, lx: number, lz: number, dx: number, dz: number, tint: number, maxH = 34) => {
    const s = models[key].size; const k = Math.min((LOT - 0.6) / s.x, (LOT - 1) / s.z, maxH / s.y);
    const depth = s.z * k, off = LOT / 2 - SETBACK - depth / 2, cx = lx + dx * off, cz = lz + dz * off;
    b.place(key, cx, CURB_Y, cz, Math.atan2(dx, dz), k, tint);
    const bw = s.x * k, bd = s.z * k;
    if (dz !== 0) addBox(cx, cz, bw, bd, true); else addBox(cx, cz, bd, bw, true);   // front faces z: width runs along x
    return { cx, cz, k, width: s.x * k };
  };
  // shop: the sign sits on the measured wall plane of the sign band, the interior on the ground-floor wall
  const shop = (key: string, lx: number, lz: number, dx: number, dz: number, shopIdx?: number) => {
    const tint = pickWall(), f = building(key, lx, lz, dx, dz, tint);
    const sg = frontPlane(key, f.k, 3.0, 5.0), gr = frontPlane(key, f.k, 0.3, 2.8);
    fronts.add({
      shop: shopIdx ?? otherShops[shopCount++ % otherShops.length],
      x: f.cx + dx * sg.wall, z: f.cz + dz * sg.wall, dx, dz,
      w: Math.min(8, f.width - 0.4), plate: Math.min(0.5, Math.max(0, sg.max - sg.wall)), gDist: gr.wall - sg.wall, wallTint: tint,
    });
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
      const dz = -sz, edge = lz + dz * LOT / 2, bodyZ = edge - dz * (CHAWL_FRONT_INSET + CHAWL_D / 2);
      chawls.push({ x: lx, y: CURB_Y, z: bodyZ, rotY: Math.atan2(0, dz), floors, wall: PAL.chawlWalls['ABCD'.indexOf(bl.id)], stairSign: sx * (dz > 0 ? 1 : -1) }); }
    // filler on the outer x edge (p=-1, q=0), faces outwards
    { const [lx, lz] = lot(-1, 0); building(SHOP_BUILDINGS[bi++ % 8], lx, lz, -sx, 0, pickWall()); }
    // courtyard (p=0, q=0): tree and a water tank
    { const [lx, lz] = lot(0, 0);
      b.place('city-suburban/tree-large', lx - 1.5, CURB_Y, lz - 1.5, 0, fit('city-suburban/tree-large', 8, 'y'));
      addCircle(lx - 1.5, lz - 1.5, 0.6); addCircle(lx + 2.5, lz + 2.5, 1.2);   // trunk, water tank
      tanks.push(new THREE.CylinderGeometry(1.2, 1.2, 2, 12).translate(lx + 2.5, CURB_Y + 1, lz + 2.5)); }
  }
  b.build(parent);
  fronts.build(parent, CURB_Y);
  buildChawls(chawls, parent);
  const tank = new THREE.Mesh(mergeGeometries(tanks)!, new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.8 }));
  tank.castShadow = true; tank.name = 'water-tanks'; parent.add(tank);
}
