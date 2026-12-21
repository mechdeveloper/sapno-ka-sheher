import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PAL, rng, Preset, TILE } from './config';
import { colored, vbox } from './geo';
import { onTimeChange } from './timeOfDay';
import { addBox } from './collide';

export interface ChawlSpec { x: number; y: number; z: number; rotY: number; floors: number; wall: number; stairSign: number; }
// two lots long; body depth leaves room for the 1.4 m corridor plus the 0.3 m setback inside one lot
export const CHAWL_L = 2 * TILE, CHAWL_D = TILE - 2.5, CHAWL_FRONT_INSET = 1.7;
const L = CHAWL_L, D = CHAWL_D, FH = 3.2, BAY = L / 8;

const _c = new THREE.Color();
const box = vbox;

function chawlGeometry(floors: number, wall: number, stairSign: number) {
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
      const bx = -L / 2 + BAY / 2 + BAY * k;
      parts.push(box(1.0, 2.1, 0.1, bx - 0.55, y0 + 1.05, zf + 0.05, PAL.door));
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
  parts.push(box(2.6, H + 1.2, 1.6, stairSign * (L / 2 - 1.4), (H + 1.2) / 2, -zf - 0.8, wall, 0.85)); // stair block, at the end next to the courtyard
  return mergeGeometries(parts, false)!;
}

const winGeo = new THREE.PlaneGeometry(0.9, 1.1);

export function buildChawls(specs: ChawlSpec[], parent: THREE.Object3D) {
  const geos: THREE.BufferGeometry[] = [];
  const winM: THREE.Matrix4[] = [], winLit: boolean[] = [];
  const rand = rng(77);
  for (const sp of specs) {
    const g = chawlGeometry(sp.floors, sp.wall, sp.stairSign);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(sp.x, sp.y, sp.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sp.rotY), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m); geos.push(g);
    // solid: the body plus the 1.4 m corridor on the front, and the stair block at the back end (rotY is 0 or PI)
    const sg = Math.round(Math.cos(sp.rotY));
    addBox(sp.x, sp.z + sg * 0.7, L, D + 1.4, true);
    addBox(sp.x + sg * sp.stairSign * (L / 2 - 1.4), sp.z - sg * (D / 2 + 0.8), 2.6, 1.6, true);
    for (let f = 0; f < sp.floors; f++) for (let k = 0; k < 8; k++) {
      const bx = -L / 2 + BAY / 2 + BAY * k, y = f * FH + 1.8;
      for (const [lx, ly, lz, back] of [[bx + 0.7, y + 0.2, D / 2 + 0.06, false], [bx, y, -D / 2 - 0.06, true]] as const) {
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
