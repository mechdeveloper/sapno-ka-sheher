import * as THREE from 'three';
import { Preset } from './config';
import { groundY } from './collide';
import { onTimeChange } from './timeOfDay';

// Soft dark discs under everything that moves (player, autos, traffic, pedestrians). One instanced mesh, one draw call.
// Real shadows stay for the static city: redrawing the shadow map every frame would break the phone budget.
export const BLOB_CAPACITY = 64;
let mesh: THREE.InstancedMesh;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _zero = new THREE.Matrix4().makeScale(0, 0, 0);
let next = 0;

function texture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(0,0,0,0.85)'); r.addColorStop(0.55, 'rgba(0,0,0,0.5)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function buildBlobs(parent: THREE.Object3D) {
  const mat = new THREE.MeshBasicMaterial({ map: texture(), transparent: true, depthWrite: false, opacity: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat, BLOB_CAPACITY);
  for (let i = 0; i < BLOB_CAPACITY; i++) mesh.setMatrixAt(i, _zero);
  mesh.name = 'blob-shadows'; mesh.frustumCulled = false; mesh.renderOrder = 2; parent.add(mesh);
  onTimeChange((_p: Preset, k) => { mat.opacity = k === 'day' ? 0.35 : k === 'evening' ? 0.3 : 0.22; });
}
// reserve a slot once (when something is created), then call setBlob every frame
export const allocBlob = () => { if (next >= BLOB_CAPACITY) { console.warn('out of blob slots'); return BLOB_CAPACITY - 1; } return next++; };
export function setBlob(i: number, x: number, z: number, radius: number) {
  _p.set(x, groundY(x, z) + 0.03, z); _s.set(radius * 2, 1, radius * 2);
  mesh.setMatrixAt(i, _m.compose(_p, _q, _s)); mesh.instanceMatrix.needsUpdate = true;
}
export function hideBlob(i: number) { mesh.setMatrixAt(i, _zero); mesh.instanceMatrix.needsUpdate = true; }
