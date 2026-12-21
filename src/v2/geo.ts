import * as THREE from 'three';

const _c = new THREE.Color();
// vertex-coloured, non-indexed geometry with only position, normal and color (so pieces can be merged)
export function colored(g: THREE.BufferGeometry, hex: number, k = 1) {
  g = g.index ? g.toNonIndexed() : g; _c.set(hex).multiplyScalar(k);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([_c.r, _c.g, _c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  for (const k2 of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k2)) g.deleteAttribute(k2);
  return g;
}
export const vbox = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, k = 1) =>
  colored(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex, k);
