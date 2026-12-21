import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sign } from '../world/signs';   // the only v1 import allowed
import { PAL, SHOPS, Shop, Preset, rng, SEED, TILE } from './config';
import { vbox } from './geo';
import { onTimeChange } from './timeOfDay';
import { addPool } from './glow';
import { addBox, addCamBox } from './collide';

export async function ensureFonts() {
  const t = new Promise(r => setTimeout(r, 2500));
  await Promise.race([Promise.all([document.fonts.load('800 50px "Baloo 2"', 'राजू Raju'), document.fonts.load('600 30px "Baloo 2"', 'राजू Raju')]), t]);
}

const signMats = new Map<number, THREE.MeshBasicMaterial>();
function signMat(i: number) {
  if (!signMats.has(i)) { const s: Shop = SHOPS[i]; signMats.set(i, sign(s.hi, s.en, s.bg, s.fg)); }
  return signMats.get(i)!;
}

function stripeTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 8;
  const g = c.getContext('2d')!; g.clearRect(0, 0, 64, 8); g.fillStyle = '#ffffff';
  for (let i = 0; i < 4; i++) g.fillRect(i * 16 + 8, 0, 8, 8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}

export interface ShopItem {
  shop: number;
  x: number; z: number;        // point on the facade wall at sign height (wall plane, centre of the shop)
  dx: number; dz: number;      // unit vector the front faces
  w: number;                   // usable width
  plate: number;               // how far frames and sills stick out of the wall in the sign band
  gDist: number;               // ground-floor wall minus sign-band wall along dir (negative = ground floor recessed)
  wallTint: number;            // tint of the building behind, reused for the outside of the shop box
}
const AW = 9, AD = 2.4, TILT = 18 * Math.PI / 180, SIGN_W = 8, SIGN_H = 2;
const GOODS = [...PAL.awnings, ...PAL.walls.slice(0, 4), 0xf4f1ea];

// Open shopfront: a shallow room under the awning. Back wall, floor, ceiling and side walls, a shelf with goods,
// a counter with items and a stack of crates. All pieces share one vertex-coloured mesh.
// solids: what a person cannot walk through, in the room's own frame [x across the front, z out from the back wall, width, depth]
function interior(it: ShopItem, rand: () => number, baseY: number): { inside: THREE.BufferGeometry; shell: THREE.BufferGeometry; solids: [number, number, number, number][] } {
  const w = it.w, D = THREE.MathUtils.clamp(1.2 - it.gDist, 0.9, 2.6), H = 2.2, parts: THREE.BufferGeometry[] = [];
  const solids: [number, number, number, number][] = [];
  const pick = () => GOODS[Math.floor(rand() * GOODS.length)];
  parts.push(vbox(w, H, 0.06, 0, H / 2, 0.03, PAL.litWindow));                    // warm back wall
  parts.push(vbox(w, 0.06, D, 0, 0.03, D / 2, 0x8a6a4a));                        // floor
  parts.push(vbox(w, 0.06, D, 0, H, D / 2, 0x7a5a3a));                           // ceiling
  for (const sx of [-1, 1]) parts.push(vbox(0.04, H, D, sx * (w / 2 - 0.02), H / 2, D / 2, 0xc89a6a));   // inner faces only
  // 1. shelves along the back wall with goods
  for (const y of [1.0, 1.75]) {
    parts.push(vbox(w - 0.8, 0.07, 0.4, 0, y, 0.26, PAL.railing));
    let x = -w / 2 + 0.7;
    while (x < w / 2 - 0.9) { const bw = 0.3 + rand() * 0.3, bh = 0.25 + rand() * 0.25; parts.push(vbox(bw, bh, 0.28, x + bw / 2, y + 0.035 + bh / 2, 0.26, pick())); x += bw + 0.1; }
  }
  // 2. counter near the front with a few items
  const cx = (rand() - 0.5) * (w * 0.4), cw = Math.min(3.6, w * 0.5);
  solids.push([cx, D - 0.45, cw, 0.55]);
  parts.push(vbox(cw, 0.9, 0.55, cx, 0.45, D - 0.45, PAL.railing));
  for (let i = 0; i < 3; i++) parts.push(vbox(0.4, 0.25 + rand() * 0.2, 0.3, cx - cw / 2 + 0.5 + i * (cw - 1) / 2, 0.9 + 0.15, D - 0.45, pick()));
  // 3. stacked crates at one side
  const sx = (rand() < 0.5 ? -1 : 1) * (w / 2 - 0.55);
  solids.push([sx, 0.5, 0.7, 0.6]);
  solids.push([0, 0.23, w - 0.8, 0.46]);                                           // the shelves along the back wall (their goods stick out to 0.46 m)
  for (const s of [-1, 1]) solids.push([s * (w / 2 + 0.03), D / 2, 0.12, D]);     // the two side walls
  parts.push(vbox(0.7, 0.5, 0.6, sx, 0.31, 0.5, 0xa8783e), vbox(0.7, 0.5, 0.6, sx, 0.81, 0.5, 0xb88a4e), vbox(0.5, 0.4, 0.5, sx, 1.26, 0.5, pick()));
  // outside of the box (sides and roof): the building's wall colour in a darker shade, lit like the walls
  const shell = [-1, 1].map(sx => vbox(0.06, H + 0.14, D + 0.04, sx * (w / 2 + 0.03), (H + 0.14) / 2, D / 2 + 0.02, it.wallTint, 0.55));
  shell.push(vbox(w + 0.2, 0.08, D + 0.04, 0, H + 0.07, D / 2 + 0.02, it.wallTint, 0.55));
  const gx = it.x - it.dx * (it.gDist), gz = it.z - it.dz * (it.gDist);
  // local frame: +z = facing direction, origin on the ground wall; place both on the facade
  const place = new THREE.Matrix4().compose(new THREE.Vector3(gx, baseY, gz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(it.dx, it.dz)), new THREE.Vector3(1, 1, 1));
  const inside = mergeGeometries(parts, false)!, outside = mergeGeometries(shell, false)!;
  inside.applyMatrix4(place); outside.applyMatrix4(place);
  return { inside, shell: outside, solids };
}

// Where the room's own frame sits in the world: the ground-floor wall at x = 0, facing (dx, dz) along +z.
function roomToWorld(it: ShopItem, lx: number, lz: number, w: number, d: number) {
  const gx = it.x - it.dx * it.gDist, gz = it.z - it.dz * it.gDist;
  const cx = gx + lx * it.dz + lz * it.dx, cz = gz - lx * it.dx + lz * it.dz;
  return it.dz !== 0 ? { cx, cz, w, d } : { cx, cz, w: d, d: w };
}

// ground footprint of the open shop room (same numbers as interior()): a box in front of the ground-floor wall
export function roomFootprint(it: ShopItem) {
  const D = THREE.MathUtils.clamp(1.2 - it.gDist, 0.9, 2.6), gx = it.x - it.dx * it.gDist, gz = it.z - it.dz * it.gDist;
  const cx = gx + it.dx * D / 2, cz = gz + it.dz * D / 2;
  return it.dz !== 0 ? { cx, cz, w: it.w, d: D } : { cx, cz, w: D, d: it.w };
}

export class Shopfronts {
  items: ShopItem[] = [];
  add(it: ShopItem) { this.items.push(it); }
  build(parent: THREE.Object3D, baseY: number) {
    const n = this.items.length, up = new THREE.Vector3(0, 1, 0), rand = rng(SEED + 5);
    const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    // sign boards sit on a dark back plate that reaches out to whatever frames stick out of the wall
    const signGeo = new THREE.PlaneGeometry(SIGN_W, SIGN_H);
    const plates = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x1d1a18, roughness: 0.9 }), n);
    this.items.forEach((it, i) => {
      const s = Math.min(1, it.w / SIGN_W), depth = Math.max(0.08, it.plate) + 0.04, th = Math.atan2(it.dx, it.dz);
      const m = new THREE.Mesh(signGeo, signMat(it.shop));
      m.scale.set(s, s, 1); m.rotation.y = th; m.name = 'sign:' + SHOPS[it.shop].en;
      m.position.set(it.x + it.dx * (depth + 0.01), baseY + 4.0, it.z + it.dz * (depth + 0.01)); parent.add(m);
      q.setFromAxisAngle(up, th);
      plates.setMatrixAt(i, mat.compose(new THREE.Vector3(it.x + it.dx * depth / 2, baseY + 4.0, it.z + it.dz * depth / 2), q, new THREE.Vector3(SIGN_W * s + 0.24, SIGN_H * s + 0.24, depth)));
    });
    plates.name = 'sign-plates'; plates.castShadow = true; plates.frustumCulled = false; parent.add(plates);
    // awnings (instanced, tinted) + white stripes on every third
    const awGeo = new THREE.BoxGeometry(AW, 0.12, AD).translate(0, -0.06, AD / 2).rotateX(TILT);
    const aw = new THREE.InstancedMesh(awGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), n);
    const stripeItems: THREE.Matrix4[] = [];
    this.items.forEach((it, i) => {
      q.setFromAxisAngle(up, Math.atan2(it.dx, it.dz));
      mat.compose(new THREE.Vector3(it.x + it.dx * 0.05, baseY + 3.0, it.z + it.dz * 0.05), q, new THREE.Vector3(Math.min(AW, it.w + 1) / AW, 1, 1));
      aw.setMatrixAt(i, mat); aw.setColorAt(i, col.set(PAL.awnings[(i * 5 + 1) % PAL.awnings.length]));
      if (i % 3 === 0) stripeItems.push(mat.clone());
    });
    aw.castShadow = true; aw.name = 'awnings'; aw.frustumCulled = false; parent.add(aw);
    const stGeo = new THREE.PlaneGeometry(AW, AD).rotateX(-Math.PI / 2).translate(0, 0.012, AD / 2).rotateX(TILT);
    const tex = stripeTexture(); tex.repeat.set(AW / 2, 1);
    const st = new THREE.InstancedMesh(stGeo, new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.9 }), stripeItems.length);
    stripeItems.forEach((m, i) => st.setMatrixAt(i, m)); st.name = 'awning-stripes'; st.frustumCulled = false; parent.add(st);
    // open shopfront interiors; unlit so they read as warm rooms, brightened by the preset (glow at night)
    const intMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const built = this.items.map(it => interior(it, rand, baseY));
    const rooms = new THREE.Mesh(mergeGeometries(built.map(b => b.inside), false)!, intMat);
    rooms.name = 'shop-interiors'; parent.add(rooms);
    const shells = new THREE.Mesh(mergeGeometries(built.map(b => b.shell), false)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    shells.name = 'shop-shells'; shells.castShadow = true; shells.receiveShadow = true; parent.add(shells);
    // a soft warm pool on the footpath and road edge in front of every open shop (same pool mesh as the lamps)
    // Collision. People walk into the open rooms: only what is really in them is solid (counter, crates, back shelves, side walls).
    // Autos are stopped by one more, vehicle-only box per shop: the whole lot width, from behind the wall to 0.3 m in front of the
    // room opening (0.3 m covers the front corners of the auto's body, which stick out of its two collision circles).
    built.forEach((b, i) => {
      const it = this.items[i], D = THREE.MathUtils.clamp(1.2 - it.gDist, 0.9, 2.6);
      for (const [lx, lz, w, d] of b.solids) { const r = roomToWorld(it, lx, lz, w, d); addBox(r.cx, r.cz, r.w, r.d, false); }
      const z0 = -1, z1 = D + 0.3, r = roomToWorld(it, 0, (z0 + z1) / 2, TILE, z1 - z0);
      addBox(r.cx, r.cz, r.w, r.d, false, 'vehicle');
    });
    // camera-only blockers (nobody collides with them): the follow camera keeps out of awnings, signs and room ceilings
    this.items.forEach(it => {
      const box = (along: number, w: number, d: number, y0: number, y1: number) => {   // `along`: distance from the wall plane toward the street
        const cx = it.x + it.dx * along, cz = it.z + it.dz * along;
        if (it.dz !== 0) addCamBox(cx, cz, w, d, baseY + y0, baseY + y1); else addCamBox(cx, cz, d, w, baseY + y0, baseY + y1);
      };
      const len = AD * Math.cos(TILT) + 0.1, sd = Math.max(0.08, it.plate) + 0.04;
      box(0.05 + len / 2, Math.min(AW, it.w + 1), len, 2.15, 3.05);                    // awning (tilted slab, 2.15 to 3.05 m)
      box(sd / 2, SIGN_W * Math.min(1, it.w / SIGN_W) + 0.24, sd, 2.9, 5.1);           // sign and its back plate
      const f = roomFootprint(it); addCamBox(f.cx, f.cz, f.w, f.d, baseY + 2.1, baseY + 2.4);   // room ceiling
    });
    this.items.forEach(it => addPool(it.x + it.dx * 2.2, it.z + it.dz * 2.2, 3.6, 'shop'));
    onTimeChange((p: Preset) => {
      intMat.color.setScalar(0.62 + p.shopGlow * 0.4);
      signMats.forEach(m => m.color.setScalar(0.8 * p.signs));
    });
  }
}
