import * as THREE from 'three';
import { Batch, models, kitMaterial } from './assets';
import { PAL, SEED, rng, Preset } from './config';
import { onTimeChange } from './timeOfDay';

// A far ring of low buildings so the horizon is never empty. Nothing on the sea side.
export function buildBackdrop(parent: THREE.Object3D) {
  const rand = rng(SEED + 9), keys = ['a', 'b', 'c', 'd'].map(n => 'city-commercial/low-detail-building-' + n);
  const b = new Batch('backdrop'); b.castShadow = false; b.receiveShadow = false;
  const pale = (hex: number) => new THREE.Color(hex).lerp(new THREE.Color(0xdfe6ea), 0.45).getHex();
  const put = (x: number, z: number) => {
    const key = keys[Math.floor(rand() * keys.length)], s = models[key].size;
    const W = 12 + rand() * 6, H = 14 + rand() * 24, D = 12 + rand() * 5;
    b.place(key, x + (rand() - 0.5) * 3, 0, z, Math.floor(rand() * 4) * Math.PI / 2, [W / s.x, H / s.y, D / s.z], pale(PAL.walls[Math.floor(rand() * PAL.walls.length)]));
  };
  for (const z of [-60, -75]) for (let x = -45; x <= 75; x += 14) put(x, z);       // north
  for (const z of [60, 75]) for (let x = -45; x <= 75; x += 14) put(x, z);          // south
  for (const x of [60, 75]) for (let z = -45; z <= 45; z += 14) put(x, z);          // east
  for (const z of [-50, 50]) for (let x = -58; x >= -130; x -= 14) put(x, z);       // behind the Juhu Road bungalows
  const base = kitMaterial('city-commercial');
  const mat = new THREE.MeshStandardMaterial({ map: base.map, roughness: 0.9, emissive: 0xffb060, emissiveMap: base.map, emissiveIntensity: 0 });
  b.build(parent, mat);
  onTimeChange((p: Preset) => { mat.emissiveIntensity = p.windows * 0.15; });
}
