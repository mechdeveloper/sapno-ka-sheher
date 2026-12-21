import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch, models, fit } from './assets';
import { KERB, CURB_Y, TILE } from './config';
import { addPool, addBulb } from './glow';
import { addBox, addCircle } from './collide';

const LAMP = 'city-roads/light-square', T = KERB + 0.6;   // lamps and poles stand on the painted footpath strip

// The lamp model is centred on its bounding box. Find where its pole stands and where its head is (model units).
function lampShape() {
  const m = models[LAMP], p = m.geometry.attributes.position.array as Float32Array, h = m.size.y;
  let bz = 0, bn = 0;
  for (let i = 0; i < p.length; i += 3) if (p[i + 1] < 0.05 * h) { bz += p[i + 2]; bn++; }
  const baseZ = bz / Math.max(1, bn); let headZ = baseZ, d = 0;
  for (let i = 0; i < p.length; i += 3) if (p[i + 1] > 0.8 * h && Math.abs(p[i + 2] - baseZ) > d) { d = Math.abs(p[i + 2] - baseZ); headZ = p[i + 2]; }
  return { baseZ, headZ };
}

// Shops fill the footpath except for ~2 m gaps at the lot boundaries (x or z = +-15, +-25 from the centre), so
// lamps, poles and street trees stand in those gaps. Poles go on one side, lamps on the other.
const GAPS = [-25, -15, 15, 25], LAMP_POSITIONS = [-25, 25], TREE_POSITIONS = [-15, 15];

export function buildProps(parent: THREE.Object3D) {
  const ls = lampShape(), s = fit(LAMP, 6.5, 'y'), arm = Math.abs(ls.headZ - ls.baseZ) * s, a = Math.sign(ls.headZ - ls.baseZ) || 1;
  const lamps = new Batch('lamps'), trees = new Batch('trees'), cones = new Batch('cones');
  // base point P on the footpath, (dx,dz) = unit vector pointing from P toward the road
  const lamp = (px: number, pz: number, dx: number, dz: number) => {
    const th = Math.atan2(dx * a, dz * a), sn = Math.sin(th), cs = Math.cos(th);
    lamps.place(LAMP, px - sn * ls.baseZ * s, CURB_Y, pz - cs * ls.baseZ * s, th, s);
    const hx = px + dx * arm, hz = pz + dz * arm;
    addBulb(hx, CURB_Y + models[LAMP].size.y * s - 0.2, hz); addPool(hx, hz, 6, 'lamp');
    addCircle(px, pz, 0.2);
  };
  const tree = (x: number, z: number) => { trees.place('city-suburban/tree-small', x, CURB_Y, z, 0, fit('city-suburban/tree-small', 5, 'y')); addCircle(x, z, 0.45); };

  // main road (south side) and centre street (east side), Andheri section
  for (const x of LAMP_POSITIONS) lamp(x, T, 0, -1);
  for (const z of LAMP_POSITIONS) lamp(T, z, -1, 0);
  for (const x of TREE_POSITIONS) tree(x, T);
  for (const z of TREE_POSITIONS) tree(T, z);
  // outer ring roads (block side), lamps every 20 m, a tree between
  const ring = [-30, -10, 10, 30], ringTree = [-20, 20], R = 4 * TILE;
  for (const x of ring) { lamp(x, -R + T, 0, -1); lamp(x, R - T, 0, 1); }
  for (const z of ring) { lamp(-R + T, z, -1, 0); lamp(R - T, z, 1, 0); }
  for (const x of ringTree) { tree(x, -R + T); tree(x, R - T); }
  for (const z of ringTree) { tree(-R + T, z); tree(R - T, z); }
  // Juhu Road: alternate sides
  [-60, -80, -100, -120].forEach((x, i) => lamp(x, i % 2 ? T : -T, 0, i % 2 ? -1 : 1));
  // promenade: sea side (west) of the road, arms pointing east
  for (const z of ring) lamp(-14 * TILE + 0 - T, z, 1, 0);
  lamps.build(parent); trees.build(parent);

  // construction: barrier and four cones at the north end of the centre street
  cones.place('city-roads/construction-barrier', 0, CURB_Y, -R + 7, 0, fit('city-roads/construction-barrier', 2.6, 'x')); addBox(0, -R + 7, 2.6, 0.4);
  [-3.4, -1.7, 1.7, 3.4].forEach((x, i) => { addCircle(x, -R + 8.2 + (i % 2) * 0.5, 0.2); cones.place('city-roads/construction-cone', x, CURB_Y, -R + 8.2 + (i % 2) * 0.5, 0, fit('city-roads/construction-cone', 0.7, 'y')); });
  cones.build(parent);

  // ---- utility poles and overhead wires ----
  const pole = mergeGeometries([
    new THREE.CylinderGeometry(0.09, 0.14, 7.5, 6).translate(0, 3.75, 0),
    new THREE.BoxGeometry(1.8, 0.1, 0.1).translate(0, 7.0, 0),
  ].map(g => g.toNonIndexed()))!;
  const poles: { x: number; z: number; rot: number }[] = [];
  const solidPole = (x: number, z: number) => addCircle(x, z, 0.15);
  for (const x of GAPS) { poles.push({ x, z: -T, rot: Math.PI / 2 }); solidPole(x, -T); }      // main road, north side
  for (const z of GAPS) { poles.push({ x: -T, z, rot: 0 }); solidPole(-T, z); }                // centre street, west side
  const pm = new THREE.InstancedMesh(pole, new THREE.MeshStandardMaterial({ color: 0x3a2f28, roughness: 0.9 }), poles.length);
  const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  poles.forEach((p, i) => pm.setMatrixAt(i, mat.compose(new THREE.Vector3(p.x, CURB_Y, p.z), q.setFromAxisAngle(up, p.rot), new THREE.Vector3(1, 1, 1))));
  pm.castShadow = true; pm.name = 'poles'; pm.frustumCulled = false; parent.add(pm);

  const pts: number[] = [];
  const wire = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, sag: number) => {
    let px = ax, py = ay, pz = az;
    for (let i = 1; i <= 8; i++) {
      const t = i / 8, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ay + (by - ay) * t - sag * 4 * t * (1 - t);
      pts.push(px, py, pz, x, y, z); px = x; py = y; pz = z;
    }
  };
  const span = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az), sag = 0.1 + 0.03 * len, nx = -(bz - az) / len, nz = (bx - ax) / len;
    [6.6, 6.9, 7.2].forEach((h, i) => { const o = (i - 1) * 0.4; wire(ax + nx * o, CURB_Y + h, az + nz * o, bx + nx * o, CURB_Y + h, bz + nz * o, sag); });
  };
  for (let i = 0; i + 1 < GAPS.length; i++) { span(GAPS[i], -T, GAPS[i + 1], -T); span(-T, GAPS[i], -T, GAPS[i + 1]); }
  // six wires from a pole across the street to the building opposite
  for (const x of GAPS) wire(x, CURB_Y + 7.0, -T, x + 3, CURB_Y + 8.2, 5.3, 0.35);
  for (const z of [-25, 25]) wire(-T, CURB_Y + 7.0, z, 5.3, CURB_Y + 8.2, z + 3, 0.35);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x161616 })); lines.name = 'wires'; lines.frustumCulled = false; parent.add(lines);
}
