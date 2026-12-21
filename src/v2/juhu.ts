import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch, models, fit } from './assets';
import { PAL, CURB_Y, KERB, TILE, Preset, PRESETS } from './config';
import { vbox, colored } from './geo';
import { sign } from '../world/signs';
import { addBulb, addPool } from './glow';
import { onTimeChange } from './timeOfDay';
import { addBox, addCircle } from './collide';

// World coordinates (TILE 10): Juhu Road runs west along z=0 from x=-50 to x=-130, the promenade is x=-140 (z -35..35).
export const PROM_X = -14 * TILE, SAND_FROM = PROM_X - 5, SAND_TO = -193, SAND_TOP = 0.12;
let foam: THREE.Mesh;

export function buildJuhu(parent: THREE.Object3D) {
  // ---- Juhu Road sides: dry grass, trees, bungalows with low fences ----
  const strip = (z: number) => new THREE.BoxGeometry(90, 0.5, 20).translate(-90, CURB_Y - 0.25, z);
  const grass = new THREE.Mesh(mergeGeometries([strip(-15), strip(15)])!, new THREE.MeshStandardMaterial({ color: PAL.grass, roughness: 1 }));
  grass.receiveShadow = true; grass.name = 'juhu-grass'; parent.add(grass);
  const b = new Batch('juhu');
  const treeZ = KERB + 5;
  for (let i = 0, x = -55; x >= -125; x -= 10, i++) for (const z of [-treeZ, treeZ]) {
    const key = (i + (z > 0 ? 1 : 0)) % 2 ? 'city-suburban/tree-small' : 'city-suburban/tree-large';
    b.place(key, x, CURB_Y, z, i * 1.7, fit(key, key.endsWith('large') ? 8 : 5, 'y')); addCircle(x, z, 0.5);
  }
  const bungalows: [string, number, number, number][] = [   // model, x, side (-1 north, +1 south), tint
    ['city-suburban/building-type-a', -60, -1, 0xf2dfb8], ['city-suburban/building-type-c', -100, -1, 0xf4f1ea],
    ['city-suburban/building-type-f', -80, 1, 0xd9a0a8], ['city-suburban/building-type-k', -120, 1, 0xb8d4b0],
  ];
  const fenceKey = 'city-suburban/fence-low', fs = models[fenceKey].size;
  for (const [key, x, side, tint] of bungalows) {
    const s = models[key].size, k = 8 / Math.max(s.x, s.z), z = side * 13.5;
    b.place(key, x, CURB_Y, z, side < 0 ? 0 : Math.PI, k, tint);         // front (+z) faces the road
    addBox(x, z, s.x * k, s.z * k, true); addBox(x, side * (KERB + 2.2), 8, 0.3);   // bungalow, fence
    for (let j = -1; j <= 1; j++) b.place(fenceKey, x + j * 2.67, CURB_Y, side * (KERB + 2.2), 0, [2.67 / fs.x, 0.8 / fs.y, 0.3 / fs.z], 0xe8dcc0);
  }
  b.build(parent);

  // ---- sand, wet sand, sea, foam ----
  const sand = new THREE.Mesh(new THREE.BoxGeometry(SAND_TO - SAND_FROM < 0 ? SAND_FROM - SAND_TO : 1, 0.5, 150).translate((SAND_FROM + SAND_TO) / 2, SAND_TOP - 0.25, 0), new THREE.MeshStandardMaterial({ color: PAL.sand, roughness: 1 }));
  sand.receiveShadow = true; sand.name = 'sand'; parent.add(sand);
  const wet = new THREE.Mesh(new THREE.PlaneGeometry(6, 150).rotateX(-Math.PI / 2).translate(SAND_TO + 1, SAND_TOP + 0.01, 0), new THREE.MeshStandardMaterial({ color: PAL.wetSand, roughness: 0.6 }));
  wet.receiveShadow = true; wet.name = 'wet-sand'; parent.add(wet);
  const seaMat = new THREE.MeshStandardMaterial({ color: PRESETS.day.sea, roughness: 0.25, metalness: 0.1 });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(560, 900).rotateX(-Math.PI / 2).translate(SAND_TO - 275, -0.1, 0), seaMat);
  sea.name = 'sea'; parent.add(sea);
  foam = new THREE.Mesh(new THREE.PlaneGeometry(2, 150).rotateX(-Math.PI / 2).translate(0, SAND_TOP + 0.03, 0), new THREE.MeshBasicMaterial({ color: PAL.foam, transparent: true, opacity: 0.7, depthWrite: false }));
  foam.name = 'foam'; parent.add(foam);
  onTimeChange((p: Preset) => { seaMat.color.set(p.sea); });

  // ---- stalls ----
  const GOODS = [0xd6452b, 0xf2a541, 0x0f6e56, 0xc0398a, 0xf4f1ea];
  const stalls: [string, string, number, string, string, number][] = [   // hi, en, colour, sign bg, sign fg, z
    ['जुहू भेल पूरी', 'Juhu Bhel Puri', 0xd6452b, '#d6452b', '#F4F1EA', -25], ['पाव भाजी', 'Pav Bhaji', 0xf2a541, '#F2A541', '#1B1F3B', -13],
    ['बर्फ़ का गोला', 'Ice Gola', 0xc0398a, '#c0398a', '#F4F1EA', 8], ['नारियल पानी', 'Nariyal Pani', 0x0f6e56, '#0f6e56', '#FFC93C', 18],
    ['कटिंग चाय', 'Cutting Chai', 0x7a1f2b, '#7a1f2b', '#FFC93C', 28],
  ];
  const stallX = PROM_X - 12, signMats: THREE.MeshBasicMaterial[] = [], geos: THREE.BufferGeometry[] = [];
  const rotY = Math.PI / 2;   // stalls face +x (east, toward the road)
  stalls.forEach(([hi, en, col, bg, fg, z], idx) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(stallX, SAND_TOP, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(1, 1, 1));
    const parts: THREE.BufferGeometry[] = [];
    parts.push(vbox(2.4, 0.9, 1.2, 0, 0.75, 0, 0x8a5a3a), vbox(2.5, 0.08, 1.3, 0, 1.24, 0.05, 0xf4f1ea));
    for (const sx of [-1, 1]) parts.push(colored(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 10).rotateZ(Math.PI / 2).translate(sx * 1.25, 0.3, -0.1), 0x222222));
    for (const sx of [-1, 1]) for (const sz of [-0.75, 0.95]) parts.push(vbox(0.06, 2.3, 0.06, sx * 1.4, 1.15, sz, 0x3a2f28));
    for (let i = 0; i < 6; i++) parts.push(colored(new THREE.BoxGeometry(0.5, 0.08, 2.2).rotateX(0.14).translate(-1.25 + i * 0.5, 2.3, 0.1), i % 2 ? 0xf4f1ea : col));
    for (let i = 0; i < 3; i++) parts.push(vbox(0.4, 0.3 + (i % 2) * 0.15, 0.4, -0.7 + i * 0.7, 1.43, 0.05, GOODS[(idx + i) % GOODS.length]));
    const g = mergeGeometries(parts, false)!; g.applyMatrix4(m); geos.push(g);
    addBox(stallX + 0.1, z, 1.9, 3.0);   // stall: local z runs along world x (rotY = PI/2)
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65), sign(hi, en, bg, fg)); signMats.push(sg.material as THREE.MeshBasicMaterial);
    sg.position.set(0, 2.95, -0.75).applyMatrix4(m); sg.rotation.y = rotY; sg.name = 'stall-sign:' + en; parent.add(sg);
    for (let i = 0; i < 6; i++) { const v = new THREE.Vector3(-1.25 + i * 0.5, 2.18, 1.18).applyMatrix4(m); addBulb(v.x, v.y, v.z, 0.1); }
    addPool(stallX + 2.6, z, 3.2, 'shop');
  });
  const stallMesh = new THREE.Mesh(mergeGeometries(geos, false)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  stallMesh.castShadow = true; stallMesh.name = 'stalls'; parent.add(stallMesh);
  onTimeChange((p: Preset) => signMats.forEach(s => s.color.setScalar(0.8 * p.signs)));

  // ---- parasols and palms ----
  const pb = new Batch('beach');
  [[-166, -20, 'a'], [-170, -8, 'b'], [-165, 4, 'a'], [-173, 13, 'b'], [-168, 24, 'a'], [-176, -30, 'b']].forEach(([x, z, v], i) => {
    const key = 'city-commercial/detail-parasol-' + v; pb.place(key, x as number, SAND_TOP, z as number, i * 1.3, fit(key, 2.6, 'y')); addCircle(x as number, z as number, 0.15);
  });
  pb.build(parent);
  const palmParts: THREE.BufferGeometry[] = []; let px = 0, py = 0, tilt = 0;
  for (let i = 0; i < 4; i++) {
    const r0 = 0.28 - i * 0.03;
    const seg = new THREE.CylinderGeometry(r0 - 0.03, r0, 1.75, 6).translate(0, 0.875, 0).rotateZ(-tilt).translate(px, py, 0);
    palmParts.push(colored(seg, PAL.palmTrunk, 0.85 + (i % 2) * 0.15));
    px += Math.sin(tilt) * 1.75; py += Math.cos(tilt) * 1.75; tilt += 0.07;
  }
  for (let k = 0; k < 7; k++) {
    const phi = k < 3 ? 0.9 : 1.45;
    const f = new THREE.ConeGeometry(0.55, 3.6, 4).translate(0, 1.8, 0).scale(1, 1, 0.22).rotateZ(-phi).rotateY(k * 2 * Math.PI / 7).translate(px, py, 0);
    palmParts.push(colored(f, PAL.palmLeaf, 0.85 + (k % 3) * 0.1));
  }
  const palms = new THREE.InstancedMesh(mergeGeometries(palmParts.map(g => g.index ? g.toNonIndexed() : g), false)!, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }), 9);
  const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 9; i++) addCircle(PROM_X - 8.5, -28 + i * 7, 0.3);
  for (let i = 0; i < 9; i++) { const sc = 0.85 + ((i * 37) % 10) / 25; palms.setMatrixAt(i, mat.compose(new THREE.Vector3(PROM_X - 8.5, SAND_TOP, -28 + i * 7), q.setFromAxisAngle(up, i * 2.1), new THREE.Vector3(sc, sc, sc))); }
  palms.castShadow = true; palms.name = 'palms'; palms.frustumCulled = false; parent.add(palms);
}

// call every frame: the foam line drifts in and out
export function updateJuhu(t: number) { if (foam) foam.position.x = SAND_TO - 0.5 + Math.sin(t * 0.6) * 1.5; }
