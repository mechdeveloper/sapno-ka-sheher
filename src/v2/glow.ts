import * as THREE from 'three';
import { PAL, CURB_Y, Preset } from './config';
import { onTimeChange } from './timeOfDay';

// Shared glow registries. Modules add pool and bulb instances while the world is built; main calls buildGlow() once
// at the end, so every lamp, shopfront and stall pool is ONE instanced mesh, and every bulb is ONE instanced mesh.
type PoolKind = 'lamp' | 'shop';
const pools: { x: number; z: number; r: number; kind: PoolKind }[] = [];
const bulbs: { x: number; y: number; z: number; r: number }[] = [];
export const addPool = (x: number, z: number, r: number, kind: PoolKind) => pools.push({ x, z, r, kind });
export const addBulb = (x: number, y: number, z: number, r = 0.28) => bulbs.push({ x, y, z, r });

function poolTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  r.addColorStop(0.7, 'rgba(255,255,255,0.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildGlow(parent: THREE.Object3D) {
  // light pools: flat discs just above the road, additive, per-instance colour set by the time preset
  const poolMat = new THREE.MeshBasicMaterial({ map: poolTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const pm = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), poolMat, pools.length);
  const m = new THREE.Matrix4();
  pools.forEach((p, i) => pm.setMatrixAt(i, m.compose(new THREE.Vector3(p.x, CURB_Y + 0.03, p.z), new THREE.Quaternion(), new THREE.Vector3(p.r, 1, p.r))));
  pm.setColorAt(0, new THREE.Color(0)); pm.name = 'light-pools'; pm.frustumCulled = false; pm.renderOrder = 3; parent.add(pm);

  // lamp bulbs
  const bulbMat = new THREE.MeshBasicMaterial({ color: PAL.lamp });
  const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), bulbMat, bulbs.length);
  bulbs.forEach((b, i) => bm.setMatrixAt(i, m.compose(new THREE.Vector3(b.x, b.y, b.z), new THREE.Quaternion(), new THREE.Vector3(b.r, b.r, b.r))));
  bm.name = 'lamp-bulbs'; bm.frustumCulled = false; parent.add(bm);

  const lampC = new THREE.Color(PAL.lamp), shopC = new THREE.Color(PAL.litWindow), c = new THREE.Color();
  onTimeChange((p: Preset) => {
    pools.forEach((q, i) => { c.copy(q.kind === 'lamp' ? lampC : shopC).multiplyScalar(q.kind === 'lamp' ? p.lamps * 0.55 : p.shopGlow * 0.4); pm.setColorAt(i, c); });
    pm.instanceColor!.needsUpdate = true; pm.visible = p.lamps > 0 || p.shopGlow > 0;
    bulbMat.color.copy(lampC).multiplyScalar(Math.max(p.lamps, 0.01)); bm.visible = p.lamps > 0;
  });
}
