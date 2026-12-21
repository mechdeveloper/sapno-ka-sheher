import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Keys look like 'city-roads/road-straight'. Files live in public/assets/kenney/<kit>/<name>.glb
// parts: the car kit's separate meshes (body, wheels) in the same space as `geometry`, so a car can be reshaped with round wheels
export interface Model { key: string; geometry: THREE.BufferGeometry; size: THREE.Vector3; parts?: { name: string; geometry: THREE.BufferGeometry }[]; }
export const models: Record<string, Model> = {};
const kitMaterials: Record<string, THREE.MeshStandardMaterial> = {};
export const kitMaterial = (kit: string) => kitMaterials[kit];

const loader = new GLTFLoader();
const url = (key: string) => import.meta.env.BASE_URL + 'assets/kenney/' + key + '.glb';

async function loadOne(key: string) {
  const gltf = await loader.loadAsync(url(key));
  const kit = key.split('/')[0];
  gltf.scene.updateMatrixWorld(true);
  const geos: THREE.BufferGeometry[] = [], names: string[] = [];
  gltf.scene.traverse((o: any) => {
    if (!o.isMesh) return;
    if (!kitMaterials[kit]) {
      const m = o.material as THREE.MeshStandardMaterial;
      kitMaterials[kit] = new THREE.MeshStandardMaterial({ map: m.map, roughness: 0.85, metalness: 0 });
    }
    let g = o.geometry.clone();
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (g.index) g = g.toNonIndexed();
    g.applyMatrix4(o.matrixWorld); geos.push(g); names.push(o.name);
  });
  const geometry = mergeGeometries(geos, false)!;
  geometry.computeBoundingBox();
  const b = geometry.boundingBox!;
  const off = new THREE.Vector3(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  geometry.translate(off.x, off.y, off.z);
  const parts = kit === 'car-kit' ? geos.map((g, i) => ({ name: names[i], geometry: g.translate(off.x, off.y, off.z) })) : undefined;
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  const size = new THREE.Vector3(); geometry.boundingBox!.getSize(size);
  models[key] = { key, geometry, size, parts };
}

export async function loadAll(keys: string[]) {
  await Promise.all([...new Set(keys)].map(loadOne));
  return models;
}

export function sizeTable() {
  return Object.values(models).map(m => ({ key: m.key, x: +m.size.x.toFixed(2), y: +m.size.y.toFixed(2), z: +m.size.z.toFixed(2) }));
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color();

// Records instances, then builds one InstancedMesh per model.
export class Batch {
  private items: Record<string, { m: THREE.Matrix4; tint: number | null }[]> = {};
  castShadow = true; receiveShadow = true;
  constructor(public name = 'batch') {}
  place(key: string, x: number, y: number, z: number, rotY = 0, scale: number | [number, number, number] = 1, tint: number | null = null) {
    _q.setFromAxisAngle(_up, rotY); _p.set(x, y, z);
    if (Array.isArray(scale)) _s.set(...scale); else _s.setScalar(scale);
    (this.items[key] ||= []).push({ m: new THREE.Matrix4().compose(_p, _q, _s), tint });
  }
  build(parent: THREE.Object3D, material?: THREE.Material) {
    const out: THREE.InstancedMesh[] = [];
    for (const [key, list] of Object.entries(this.items)) {
      const model = models[key]; if (!model) { console.warn('missing model', key); continue; }
      const mesh = new THREE.InstancedMesh(model.geometry, material ?? kitMaterials[key.split('/')[0]], list.length);
      list.forEach((it, i) => mesh.setMatrixAt(i, it.m));
      if (list.some(it => it.tint !== null)) { list.forEach((it, i) => mesh.setColorAt(i, _c.set(it.tint ?? 0xffffff))); }
      mesh.castShadow = this.castShadow; mesh.receiveShadow = this.receiveShadow;
      mesh.instanceMatrix.needsUpdate = true; mesh.name = this.name + ':' + key;
      mesh.computeBoundingSphere(); parent.add(mesh); out.push(mesh);
    }
    return out;
  }
}

// uniform scale so the model's longest side (or its height) hits a target size
export const fit = (key: string, target: number, by: 'xz' | 'y' | 'x' | 'z' = 'xz') => {
  const s = models[key].size;
  const v = by === 'xz' ? Math.max(s.x, s.z) : by === 'y' ? s.y : by === 'x' ? s.x : s.z;
  return target / v;
};

export const MANIFEST: string[] = [
  ...['road-straight', 'road-crossroad', 'road-intersection', 'road-bend', 'road-end', 'road-crossing', 'light-square', 'construction-cone', 'construction-barrier'].map(n => 'city-roads/' + n),
  ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(n => 'city-commercial/building-' + n),
  'city-commercial/building-skyscraper-a',
  ...['a', 'b', 'c', 'd'].map(n => 'city-commercial/low-detail-building-' + n),
  'city-commercial/detail-parasol-a', 'city-commercial/detail-parasol-b',
  ...['a', 'c', 'f', 'k'].map(n => 'city-suburban/building-type-' + n),
  'city-suburban/tree-large', 'city-suburban/tree-small', 'city-suburban/fence-low', 'city-suburban/planter',
  ...['sedan', 'hatchback-sports', 'suv', 'taxi', 'van', 'delivery', 'truck'].map(n => 'car-kit/' + n),
];

// Facade measurement for a model scaled by k: the dominant +z-facing wall plane (by area) and the furthest
// point reached by anything, using triangles whose centre lies between heights y0 and y1 (world units after
// scaling). z is relative to the model centre, so the bounding-box front is size.z * k / 2.
export function frontPlane(key: string, k: number, y0: number, y1: number) {
  const m = models[key], p = m.geometry.attributes.position.array as Float32Array;
  const bins = new Map<number, number>(); let maxZ = -Infinity;
  for (let i = 0; i + 8 < p.length; i += 9) {
    const ay = p[i + 1], by = p[i + 4], cy = p[i + 7], yc = (ay + by + cy) / 3 * k;
    if (yc < y0 || yc > y1) continue;
    maxZ = Math.max(maxZ, p[i + 2], p[i + 5], p[i + 8]);
    const ux = p[i + 3] - p[i], uy = by - ay, uz = p[i + 5] - p[i + 2], vx = p[i + 6] - p[i], vy = cy - ay, vz = p[i + 8] - p[i + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz);
    if (len < 1e-12 || nz / len < 0.95) continue;
    const bin = Math.round((p[i + 2] + p[i + 5] + p[i + 8]) / 3 * k / 0.05);
    bins.set(bin, (bins.get(bin) || 0) + len / 2);
  }
  let best = Math.round(m.size.z * k / 2 / 0.05), w = 0;
  bins.forEach((v, b) => { if (v > w) { w = v; best = b; } });
  const wall = best * 0.05;
  return { wall, max: maxZ === -Infinity ? wall : Math.max(wall, maxZ * k) };
}
