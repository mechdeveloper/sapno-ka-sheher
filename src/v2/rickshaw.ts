import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Preset } from './config';
import { onTimeChange } from './timeOfDay';

// Mumbai auto rickshaw: black body, yellow canvas hood, one front wheel, open sides. Modelled in Blender by
// scripts/v2-blender-auto.py (about 1.4k triangles) and exported to public/assets/sapno/auto-rickshaw.glb.
// About 2.7 m long (z), 1.3 m wide, 1.75 m high. Front is +z. Origin on the ground, centred between the axles.
// Nodes: body, fork (front mudguard, steers), wheelF, wheelL, wheelR (spin about x), lights (head lamp and indicators), tail.
const WHEELS = ['wheelF', 'wheelL', 'wheelR'] as const;
interface Piece { geo: THREE.BufferGeometry; pos: THREE.Vector3; }
const pieces: Record<string, Piece> = {};

// position, normal and a 3-component float colour only, so pieces can be merged
function clean(g: THREE.BufferGeometry) {
  g = g.clone();
  const c = g.attributes.color, n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.getX(i); a[i * 3 + 1] = c.getY(i); a[i * 3 + 2] = c.getZ(i); }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  return g.index ? g.toNonIndexed() : g;
}

export async function loadRickshaw() {
  const gltf = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'assets/sapno/auto-rickshaw.glb');
  gltf.scene.traverse((o: any) => { if (o.isMesh) pieces[o.name || o.parent?.name] = { geo: clean(o.geometry), pos: o.position.clone() }; });
  for (const k of ['body', 'fork', 'lights', 'tail', ...WHEELS]) if (!pieces[k]) throw new Error('auto-rickshaw.glb: missing node ' + k);
}

const bodyMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 });
// Head and tail lamps are unlit, and brighter than 1 at dusk and night so the bloom picks them up.
// The brake light only exists on the auto being driven (the parked ones share one merged lamp mesh).
const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true }), tailMat = new THREE.MeshBasicMaterial({ vertexColors: true });
let glowK = 0.85, braking = false;
function applyGlow() { lampMat.color.setScalar(glowK); tailMat.color.setScalar(glowK * (braking ? 1.7 : 1)); }
onTimeChange((p: Preset) => { glowK = 0.85 + 0.6 * p.lamps; applyGlow(); });
export function setBrakeLight(on: boolean) { if (on !== braking) { braking = on; applyGlow(); } }
applyGlow();

const mesh = (name: string, material: THREE.Material) => {
  const p = pieces[name], m = new THREE.Mesh(p.geo, material); m.name = name; m.position.copy(p.pos); return m;
};

// The auto that is driven: body (with the lamps on it, so they lean with it), the steering fork and three wheel meshes
// that spin. drive.ts turns `fork` and `wheelF` with the steering and spins all three wheels.
export function createRickshaw(): THREE.Group {
  const g = new THREE.Group(); g.name = 'rickshaw';
  const mat = bodyMat(), body = mesh('body', mat); body.castShadow = true;
  body.add(mesh('lights', lampMat), mesh('tail', tailMat));
  g.add(body, mesh('fork', mat));
  for (const n of WHEELS) { const w = mesh(n, mat); w.castShadow = true; g.add(w); }
  return g;
}

const _m = new THREE.Matrix4();
function merged(names: string[]) {
  return mergeGeometries(names.map(n => pieces[n].geo.clone().applyMatrix4(_m.makeTranslation(pieces[n].pos.x, pieces[n].pos.y, pieces[n].pos.z))), false)!;
}
// Everything but the lamps merged into one vertex-coloured geometry, for instancing parked autos.
export function rickshawStaticGeometry(): THREE.BufferGeometry { return merged(['body', 'fork', ...WHEELS]); }
export const rickshawMaterial = bodyMat;
// The lamps of the parked autos: a second instanced mesh with the same matrices, unlit.
export function rickshawLampGeometry(): THREE.BufferGeometry { return merged(['lights', 'tail']); }
export const rickshawLampMaterial = () => lampMat;
