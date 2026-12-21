import * as THREE from 'three';
import { sign } from '../world/signs';   // the only v1 import allowed
import { PAL, SHOPS, Shop, Preset } from './config';
import { onTimeChange } from './timeOfDay';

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
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(1, 1); return t;
}

interface Item { shop: number; x: number; z: number; dx: number; dz: number; }
const AW = 9, AD = 2.4, TILT = 18 * Math.PI / 180;

// front = facade centre point on the ground, (dx,dz) = unit vector the front faces.
export class Shopfronts {
  items: Item[] = [];
  add(shop: number, fx: number, fz: number, dx: number, dz: number) { this.items.push({ shop, x: fx, z: fz, dx, dz }); }
  build(parent: THREE.Object3D, baseY: number) {
    const n = this.items.length, up = new THREE.Vector3(0, 1, 0);
    // signs: one plane each, own material per shop design
    const signGeo = new THREE.PlaneGeometry(8, 2);
    this.items.forEach(it => {
      const m = new THREE.Mesh(signGeo, signMat(it.shop));
      m.position.set(it.x + it.dx * 0.15, baseY + 4.0, it.z + it.dz * 0.15); m.rotation.y = Math.atan2(it.dx, it.dz);
      m.name = 'sign:' + SHOPS[it.shop].en; parent.add(m);
    });
    // awnings (instanced, tinted) + white stripe overlay on every third
    const awGeo = new THREE.BoxGeometry(AW, 0.12, AD).translate(0, -0.06, AD / 2).rotateX(TILT);
    const aw = new THREE.InstancedMesh(awGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), n);
    const stripeItems: THREE.Matrix4[] = [];
    const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    this.items.forEach((it, i) => {
      q.setFromAxisAngle(up, Math.atan2(it.dx, it.dz));
      mat.compose(new THREE.Vector3(it.x + it.dx * 0.05, baseY + 3.0, it.z + it.dz * 0.05), q, new THREE.Vector3(1, 1, 1));
      aw.setMatrixAt(i, mat); aw.setColorAt(i, col.set(PAL.awnings[(i * 5 + 1) % PAL.awnings.length]));
      if (i % 3 === 0) stripeItems.push(mat.clone());
    });
    aw.castShadow = true; aw.name = 'awnings'; aw.frustumCulled = false; parent.add(aw);
    const stGeo = new THREE.PlaneGeometry(AW, AD).rotateX(-Math.PI / 2).translate(0, 0.012, AD / 2).rotateX(TILT);
    const tex = stripeTexture(); tex.repeat.set(AW / 2, 1);
    const st = new THREE.InstancedMesh(stGeo, new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.9 }), stripeItems.length);
    stripeItems.forEach((m, i) => st.setMatrixAt(i, m)); st.name = 'awning-stripes'; st.frustumCulled = false; parent.add(st);
    // shop glow (night)
    const glowMat = new THREE.MeshBasicMaterial({ color: PAL.shopGlow, transparent: true, opacity: 0.75, depthWrite: false });
    const glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(8.5, 2.6), glowMat, n);
    this.items.forEach((it, i) => {
      q.setFromAxisAngle(up, Math.atan2(it.dx, it.dz));
      glow.setMatrixAt(i, mat.compose(new THREE.Vector3(it.x + it.dx * 0.1, baseY + 1.4, it.z + it.dz * 0.1), q, new THREE.Vector3(1, 1, 1)));
    });
    glow.name = 'shop-glow'; glow.frustumCulled = false; parent.add(glow);
    onTimeChange((p: Preset) => {
      glow.visible = p.shopGlow > 0; glowMat.color.set(PAL.shopGlow).multiplyScalar(p.shopGlow);
      signMats.forEach(m => m.color.setScalar(0.8 * p.signs));
    });
  }
}
