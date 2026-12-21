import * as THREE from 'three';
import { CURB_Y } from './config';

// 2D collision on the xz plane: axis-aligned boxes and circles, brute force (a few hundred shapes, checked per mover per
// frame). World modules register their solid things while they build; movers call resolveCircle / moveInWorld.
// who: 'vehicle' boxes stop autos only (people walk through them), for example the line of shopfront openings
export interface Collider { kind: 'box' | 'circle'; x: number; z: number; hw: number; hd: number; r: number; tall: boolean; active: boolean; who: 'all' | 'vehicle'; }
export interface Dyn { x: number; z: number; r: number; }   // a moving obstacle (traffic circle, pedestrian)
export interface Hit { x: number; z: number; nx: number; nz: number; depth: number; hit: boolean; }
export const newHit = (): Hit => ({ x: 0, z: 0, nx: 0, nz: 0, depth: 0, hit: false });

const shapes: Collider[] = [];
export const colliderCount = () => shapes.length;
export const allColliders = () => shapes;

// tall = taller than a camera, so the follow camera is pulled in by it (buildings, bungalows)
export function addBox(cx: number, cz: number, w: number, d: number, tall = false, who: 'all' | 'vehicle' = 'all'): Collider {
  const c: Collider = { kind: 'box', x: cx, z: cz, hw: w / 2, hd: d / 2, r: 0, tall, active: true, who }; shapes.push(c); return c;
}
export function addCircle(x: number, z: number, r: number): Collider {
  const c: Collider = { kind: 'circle', x, z, hw: 0, hd: 0, r, tall: false, active: true, who: 'all' }; shapes.push(c); return c;
}

// Pushes the circle at (h.x, h.z) out of every solid. h.hit / h.nx,h.nz / h.depth describe the deepest contact.
// vehicle = true for an auto: it also hits the vehicle-only boxes, which people ignore.
export function resolveCircle(h: Hit, r: number, dyn?: Dyn[], vehicle = false) {
  h.hit = false; h.nx = 0; h.nz = 0; h.depth = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < shapes.length; i++) {
      const c = shapes[i]; if (!c.active || (c.who === 'vehicle' && !vehicle)) continue;
      let nx = 0, nz = 0, pen = 0;
      const dx = h.x - c.x, dz = h.z - c.z;
      if (c.kind === 'box') {
        if (Math.abs(dx) > c.hw + r || Math.abs(dz) > c.hd + r) continue;
        const qx = Math.max(-c.hw, Math.min(c.hw, dx)), qz = Math.max(-c.hd, Math.min(c.hd, dz));
        const ox = dx - qx, oz = dz - qz, d2 = ox * ox + oz * oz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = ox / d; nz = oz / d; pen = r - d; }
        else {   // centre inside the box: leave by the nearest face
          const px = c.hw - Math.abs(dx), pz = c.hd - Math.abs(dz);
          if (px < pz) { nx = dx < 0 ? -1 : 1; pen = px + r; } else { nz = dz < 0 ? -1 : 1; pen = pz + r; }
        }
      } else {
        const rr = c.r + r, d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2); if (d > 1e-6) { nx = dx / d; nz = dz / d; } else nx = 1;
        pen = rr - d;
      }
      h.x += nx * pen; h.z += nz * pen;
      if (pen > h.depth) { h.depth = pen; h.nx = nx; h.nz = nz; } h.hit = true;
    }
    if (dyn) for (let i = 0; i < dyn.length; i++) {
      const c = dyn[i], dx = h.x - c.x, dz = h.z - c.z, rr = c.r + r, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2); let nx = 1, nz = 0; if (d > 1e-6) { nx = dx / d; nz = dz / d; }
      const pen = rr - d; h.x += nx * pen; h.z += nz * pen;
      if (pen > h.depth) { h.depth = pen; h.nx = nx; h.nz = nz; } h.hit = true;
    }
  }
}

// Is the point inside any active solid box? (for tests; `vehicle` also counts the vehicle-only boxes)
export function pointSolid(x: number, z: number, vehicle = false) {
  for (const c of shapes) {
    if (!c.active || c.kind !== 'box' || (c.who === 'vehicle' && !vehicle)) continue;
    if (Math.abs(x - c.x) < c.hw && Math.abs(z - c.z) < c.hd) return true;
  }
  return false;
}

// ---- camera-only blockers: things the follow camera must not sit in or look through, but that nobody collides with ----
// Shop awnings, signs and room ceilings. Boxes with a height range (y0..y1); the tall solids above count as boxes of any height.
export interface CamBox { x: number; z: number; hw: number; hd: number; y0: number; y1: number; }
const camShapes: CamBox[] = [];
export const camBoxes = () => camShapes;
export function addCamBox(cx: number, cz: number, w: number, d: number, y0: number, y1: number) {
  camShapes.push({ x: cx, z: cz, hw: w / 2, hd: d / 2, y0, y1 });
}

// First fraction (0..1) along the segment a to b where it enters a tall building box grown by `grow`, or a camera blocker
// grown by `grow` sideways and `growY` vertically; 1 if it is clear. A camera blocker that already contains the start is ignored
// (the player is standing under it: the camera then only has to stay clear of the things in between).
export function segmentCam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, grow = 0.3, growY = 0.1) {
  let tMin = 1; const dx = bx - ax, dy = by - ay, dz = bz - az;
  const test = (cx: number, cz: number, hw: number, hd: number, y0: number, y1: number, skipInside: boolean) => {
    let t0 = 0, t1 = 1;
    for (const [o, d, lo, hi] of [[ax - cx, dx, -hw, hw], [az - cz, dz, -hd, hd], [ay, dy, y0, y1]] as const) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return; continue; }
      let a = (lo - o) / d, b = (hi - o) / d; if (a > b) { const s = a; a = b; b = s; }
      t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return;
    }
    if (skipInside && t0 <= 0) return;
    if (t1 >= 0 && t0 < tMin) tMin = t0;
  };
  for (let i = 0; i < shapes.length; i++) { const c = shapes[i]; if (c.active && c.tall) test(c.x, c.z, c.hw + grow, c.hd + grow, -1e6, 1e6, false); }
  for (let i = 0; i < camShapes.length; i++) { const c = camShapes[i]; test(c.x, c.z, c.hw + grow, c.hd + grow, c.y0 - growY, c.y1 + growY, true); }
  return tMin;
}

// Sideways push (out.x, out.z) that takes a camera at (x, y, z) at least `gxz` metres out of every camera blocker whose height
// band (grown by `gy`) it is in. Skipped for a blocker the pivot is under: then the ray test above pulls the camera in instead.
export function clearCam(x: number, y: number, z: number, px: number, py: number, pz: number, gxz: number, gy: number, out: { x: number; z: number }) {
  out.x = 0; out.z = 0;
  for (let i = 0; i < camShapes.length; i++) {
    const c = camShapes[i];
    if (y < c.y0 - gy || y > c.y1 + gy) continue;
    if (Math.abs(px - c.x) < c.hw && Math.abs(pz - c.z) < c.hd && py > c.y0 - 0.8 && py < c.y1 + 0.3) continue;
    const dx = x - c.x, dz = z - c.z, hw = c.hw + gxz, hd = c.hd + gxz, ox = hw - Math.abs(dx), oz = hd - Math.abs(dz);
    if (ox <= 0 || oz <= 0) continue;
    if (ox < oz) { const p = (dx || px - x || 1) > 0 ? ox : -ox; if (Math.abs(p) > Math.abs(out.x)) out.x = p; }
    else { const p = (dz || pz - z || 1) > 0 ? oz : -oz; if (Math.abs(p) > Math.abs(out.z)) out.z = p; }
  }
}

// ---- walkable ground: a union of rectangles [x0, x1, z0, z1] ----
// Andheri grid, Juhu Road with its grass verges, the promenade, the beach (west edge -190.5: wet sand and sea are beyond).
const WALK: [number, number, number, number][] = [[-45, 45, -45, 45], [-136, -44, -25, 25], [-190.5, -134, -40, 40], [-190.5, -144, -70, 70]];
export const WEST_LIMIT_FOOT = -190.5, WEST_LIMIT_VEHICLE = -186;
export function inWalk(x: number, z: number, west = WEST_LIMIT_FOOT) {
  for (const r of WALK) if (x >= Math.max(r[0], west) && x <= r[1] && z >= r[2] && z <= r[3]) return true;
  return false;
}
// moves p to (nx, nz) if that is walkable, else slides along x, then z, else stays
export function moveInWorld(p: { x: number; z: number }, nx: number, nz: number, west = WEST_LIMIT_FOOT) {
  if (inWalk(nx, nz, west)) { p.x = nx; p.z = nz; }
  else if (inWalk(nx, p.z, west)) p.x = nx;
  else if (inWalk(p.x, nz, west)) p.z = nz;
}

export const isSand = (x: number) => x < -145;
// height of the ground under (x, z): road, kerb and verges 0.2; sand 0.12; bare earth beside the promenade -0.05
export function groundY(x: number, z: number) {
  if (x < -145) return 0.12;
  if (x < -135 && Math.abs(z) > 35) return -0.05;
  return CURB_Y;
}

// ---- debug drawing (?debug=colliders): magenta tall boxes, cyan low boxes, yellow circles ----
export function buildColliderDebug(parent: THREE.Object3D) {
  const pos: number[] = [], col: number[] = [], c = new THREE.Color();
  const seg = (a: number[], b: number[]) => { pos.push(...a, ...b); col.push(c.r, c.g, c.b, c.r, c.g, c.b); };
  for (const s of shapes) {
    if (s.kind === 'box') {
      c.set(s.tall ? 0xff30ff : 0x30e0ff); const y0 = CURB_Y + 0.05, y1 = CURB_Y + (s.tall ? 3 : 0.8);
      const x0 = s.x - s.hw, x1 = s.x + s.hw, z0 = s.z - s.hd, z1 = s.z + s.hd;
      for (const y of [y0, y1]) { seg([x0, y, z0], [x1, y, z0]); seg([x1, y, z0], [x1, y, z1]); seg([x1, y, z1], [x0, y, z1]); seg([x0, y, z1], [x0, y, z0]); }
      for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) seg([x, y0, z], [x, y1, z]);
    } else {
      c.set(0xffe030);
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, b = (i + 1) / 12 * Math.PI * 2; seg([s.x + Math.cos(a) * s.r, CURB_Y + 0.5, s.z + Math.sin(a) * s.r], [s.x + Math.cos(b) * s.r, CURB_Y + 0.5, s.z + Math.sin(b) * s.r]); }
    }
  }
  c.set(0xff8a20);   // camera blockers: orange, at their real heights
  for (const s of camShapes) {
    const x0 = s.x - s.hw, x1 = s.x + s.hw, z0 = s.z - s.hd, z1 = s.z + s.hd;
    for (const y of [s.y0, s.y1]) { seg([x0, y, z0], [x1, y, z0]); seg([x1, y, z0], [x1, y, z1]); seg([x1, y, z1], [x0, y, z1]); seg([x0, y, z1], [x0, y, z0]); }
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) seg([x, s.y0, z], [x, s.y1, z]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, fog: false }));
  m.renderOrder = 20; m.frustumCulled = false; m.name = 'collider-debug'; parent.add(m);
}
