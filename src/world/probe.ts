// Test-only probe (URL has ?test=1): finds what the bottom rows of the canvas look at.
import * as THREE from 'three';
import { S, C, R } from './renderer';

const chain = (o: any) => { const a: string[] = []; for (let p = o; p; p = p.parent) a.push(p.name || p.type); return a; };
const hex = (m: any) => (m && m.color ? '#' + m.color.getHexString() : null);

export function installProbe() {
  if (!/[?&]test=1/.test(location.search)) return;
  const ray = new THREE.Raycaster();
  const probeBottom = (n = 9) => {
    const rows = [-0.99, -1 + 2 * 8 / Math.max(1, R.domElement.clientHeight)];
    C.updateMatrixWorld();
    const dir = new THREE.Vector3(); C.getWorldDirection(dir);
    const out: any = { camera: { x: C.position.x, y: C.position.y, z: C.position.z, pitchDeg: Math.asin(dir.y) * 180 / Math.PI, fov: C.fov, aspect: C.aspect }, rays: [] };
    for (const y of rows) for (let i = 0; i < n; i++) {
      const x = -0.9 + 1.8 * i / Math.max(1, n - 1);
      ray.setFromCamera(new THREE.Vector2(x, y), C);
      const hits = ray.intersectObjects(S.children, true).slice(0, 3).map((h: any) => {
        const o = h.object, m = Array.isArray(o.material) ? o.material[0] : o.material;
        return { name: o.name || '(unnamed)', type: o.type, material: m?.type, color: hex(m), map: !!m?.map, y: +h.point.y.toFixed(3), distance: +h.distance.toFixed(2), visible: o.visible, parents: chain(o.parent), uuid: o.uuid };
      });
      out.rays.push({ ndc: [+x.toFixed(2), +y.toFixed(3)], hits });
    }
    return out;
  };
  const hide = (key: string) => { let c = 0; S.traverse((o: any) => { if (o.name === key || o.uuid === key) { o.visible = false; c++; } }); return c; };
  (window as any).__sapnoWorld = { probeBottom, hide };
}
