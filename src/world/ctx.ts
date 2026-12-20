// Shared mutable world state and tiny helpers, moved verbatim from docs/concept/index.html.
import * as THREE from 'three';

export const W: any = {
  seed: 11, place: 'andheri', bridgeOn: false, target: null,
  camYaw: 0, camYawV: 0, camDist: 0, heading: Math.PI / 2,
  rainOn: false, ti: 1,
  shopMeshes: [], winData: [], bulbData: [], lamps: [], wetMats: [],
  ground: null, im: null, bm: null,
  npcs: [], npcObjs: [], cart: null, vstall: null, steam: [],
  parked: [], autos: [], train: null,
  crowd: [], idle: [], bat: null, ball: null,
  hero: null, ring: null, rain: null, rg: null, near: null,
};

// Wiring points filled in by src/main.ts so the world never imports the UI.
export const hooks: any = {
  openTalk: (_npc: any) => {},
  openShop: (_shop: any) => {},
  isOpen: () => false,
};

export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const G = new THREE.Group();
export const tmp = new THREE.Vector3();
export const rnd = () => (W.seed = (W.seed * 16807) % 2147483647) / 2147483647;
export const pick = (a: any[]) => a[Math.floor(rnd() * a.length)];
export const M = (c: any, o: any = {}) => new THREE.MeshStandardMaterial({ color: c, ...o });
export const glow = (c: any, k = 2) => { const m = new THREE.MeshBasicMaterial({ color: c }); m.color.multiplyScalar(k); return m; };
export const box = (w: number, h: number, d: number, m: any, x: number, y: number, z: number, p: any = G) => {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); p.add(b); return b;
};
