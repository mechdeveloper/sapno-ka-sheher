import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PAL, rng, Preset } from './config';
import { onTimeChange } from './timeOfDay';

export interface ChawlSpec { x: number; y: number; z: number; rotY: number; floors: number; wall: number; }
const L = 24, D = 9, FH = 3.2;

const _c = new THREE.Color();
function colored(g: THREE.BufferGeometry, hex: number, k = 1) {
  g = g.index ? g.toNonIndexed() : g; _c.set(hex).multiplyScalar(k);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([_c.r, _c.g, _c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  for (const k2 of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k2)) g.deleteAttribute(k2);
  return g;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, k = 1) =>
  colored(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex, k);

function chawlGeometry(floors: number, wall: number) {
  const parts: THREE.BufferGeometry[] = [], H = floors * FH;
  parts.push(box(L, H, D, 0, H / 2, 0, wall));
  parts.push(box(L + 0.2, 0.5, D + 0.2, 0, 0.25, 0, wall, 0.78));
  const zf = D / 2;
  for (let f = 0; f < floors; f++) {
    const y0 = f * FH + 0.2;
    parts.push(box(L, 0.2, 1.4, 0, y0 - 0.1, zf + 0.7, PAL.footpath));          // corridor slab
    parts.push(box(L, 0.45, 0.08, 0, y0 + 0.225, zf + 1.36, PAL.railing));      // low parapet
    parts.push(box(L, 0.06, 0.08, 0, y0 + 1.0, zf + 1.36, PAL.railing));        // top rail
    for (let k = 0; k <= 8; k++) parts.push(box(0.16, FH, 0.16, -L / 2 + 0.2 + k * (L - 0.4) / 8, y0 + FH / 2 - 0.2, zf + 1.3, PAL.railing));
    for (let k = 0; k < 8; k++) {
      const bx = -L / 2 + 1.5 + 3 * k;
      parts.push(box(1.0, 2.1, 0.1, bx - 0.7, y0 + 1.05, zf + 0.05, PAL.door));
    }
  }
  // gable roof: front panel covers the top corridor
  const a = 18 * Math.PI / 180, zF = zf + 1.6, zB = zf + 0.4, R = H + 0.2 + zF * Math.tan(a);
  const panel = (len: number, zc: number, yc: number, rx: number) =>
    colored(new THREE.BoxGeometry(L + 0.8, 0.15, len).rotateX(rx).translate(0, yc, zc), PAL.roof);
  parts.push(panel(zF / Math.cos(a), zF / 2, R - (zF / 2) * Math.tan(a), a));
  parts.push(panel(zB / Math.cos(a), -zB / 2, R - (zB / 2) * Math.tan(a), -a));
  // gable end walls
  const sh = new THREE.Shape(); const yE = R - zf * Math.tan(a) - 0.1;
  sh.moveTo(-zf, H); sh.lineTo(zf, H); sh.lineTo(zf, yE); sh.lineTo(0, R - 0.1); sh.lineTo(-zf, yE); sh.closePath();
  for (const sgn of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(sgn > 0 ? L / 2 : -L / 2 + 0.3, 0, 0);
    parts.push(colored(g, wall, 0.95));
  }
  parts.push(box(3, H + 1.2, 2.5, L / 2 - 1.5, (H + 1.2) / 2, -zf - 1.25, wall, 0.85)); // stair block
  return mergeGeometries(parts, false)!;
}

const winGeo = new THREE.PlaneGeometry(0.9, 1.1);

export function buildChawls(specs: ChawlSpec[], parent: THREE.Object3D) {
  const geos: THREE.BufferGeometry[] = [];
  const winM: THREE.Matrix4[] = [], winLit: boolean[] = [];
  const rand = rng(77);
  for (const sp of specs) {
    const g = chawlGeometry(sp.floors, sp.wall);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(sp.x, sp.y, sp.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sp.rotY), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m); geos.push(g);
    for (let f = 0; f < sp.floors; f++) for (let k = 0; k < 8; k++) {
      const bx = -L / 2 + 1.5 + 3 * k, y = f * FH + 1.8;
      for (const [lx, ly, lz, back] of [[bx + 0.8, y + 0.2, D / 2 + 0.06, false], [bx, y, -D / 2 - 0.06, true]] as const) {
        const local = new THREE.Matrix4().makeTranslation(lx, ly, lz);
        winM.push(new THREE.Matrix4().multiplyMatrices(m, local)); winLit.push(rand() < 0.6);
        // back windows face -z: handled by a flipped geometry via a rotation in the instance matrix
        if (back) winM[winM.length - 1].multiply(new THREE.Matrix4().makeRotationY(Math.PI));
      }
    }
  }
  const body = new THREE.Mesh(mergeGeometries(geos, false)!, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }));
  body.castShadow = true; body.receiveShadow = true; body.name = 'chawls'; parent.add(body);

  const wins = new THREE.InstancedMesh(winGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), winM.length);
  winM.forEach((m, i) => wins.setMatrixAt(i, m)); wins.name = 'chawl-windows'; wins.frustumCulled = false;
  wins.setColorAt(0, _c.set(0)); parent.add(wins);
  const dark = new THREE.Color(PAL.darkGlass), lit = new THREE.Color(PAL.litWindow), tmp = new THREE.Color();
  onTimeChange((p: Preset) => {
    const darkK = p.windows === 0 ? 1 : p.windows < 1 ? 0.6 : 0.35;
    winLit.forEach((isLit, i) => { tmp.copy(isLit ? lit : dark).multiplyScalar(isLit ? Math.max(p.windows, 0) || 0 : darkK); if (isLit && p.windows === 0) tmp.copy(dark); wins.setColorAt(i, tmp); });
    wins.instanceColor!.needsUpdate = true;
  });
}
