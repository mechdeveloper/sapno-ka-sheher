import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PAL } from './config';
import { vbox, colored } from './geo';

// Mumbai auto rickshaw in the Kenney style: flat-shaded boxes, yellow-green body, black canopy, three wheels.
// About 2.7 m long (z), 1.3 m wide, 1.75 m high. Front is +z. Origin on the ground, centred between the axles.
const Y = PAL.rickYellow, G = PAL.rickGreen, K = PAL.canopy, S = PAL.seat, BLACK = 0x111111;
const WHEEL_R = 0.22, WHEEL_W = 0.12;

function bodyParts(): THREE.BufferGeometry[] {
  const p: THREE.BufferGeometry[] = [];
  p.push(vbox(1.3, 0.55, 1.9, 0, 0.6, -0.3, Y));                    // lower tub
  p.push(vbox(1.32, 0.14, 1.92, 0, 0.34, -0.3, G));                  // green band
  p.push(vbox(0.9, 0.5, 0.55, 0, 0.75, 0.9, Y));                     // nose
  p.push(vbox(0.5, 0.42, 0.35, 0, 0.7, 1.3, Y));                     // front cone
  p.push(vbox(0.26, 0.06, 0.62, 0, 0.5, 1.05, Y));                   // front mudguard
  p.push(colored(new THREE.SphereGeometry(0.1, 8, 6).translate(0, 0.9, 1.5), 0xfff2c0));   // headlight
  for (const x of [-0.62, 0.62]) {                                   // posts
    p.push(vbox(0.05, 1.1, 0.05, x, 1.15, 0.62, K));
    p.push(vbox(0.05, 1.1, 0.05, x, 1.15, -1.22, K));
  }
  p.push(vbox(0.05, 0.7, 0.04, -0.4, 1.2, 0.66, K), vbox(0.05, 0.7, 0.04, 0.4, 1.2, 0.66, K), vbox(0.85, 0.05, 0.04, 0, 1.55, 0.66, K)); // windscreen frame
  p.push(vbox(1.34, 0.08, 2.0, 0, 1.7, -0.3, K));                    // canopy roof
  p.push(vbox(1.3, 0.8, 0.05, 0, 1.3, -1.3, K));                     // back panel
  for (const x of [-0.65, 0.65]) p.push(vbox(0.05, 0.8, 0.7, x, 1.3, -0.95, K));   // rear side panels
  p.push(vbox(1.1, 0.2, 0.5, 0, 0.95, -0.85, S), vbox(1.1, 0.45, 0.1, 0, 1.2, -1.15, S));  // passenger bench
  p.push(vbox(0.5, 0.15, 0.4, 0, 0.82, 0.25, S));                    // driver seat
  p.push(vbox(0.8, 0.04, 0.04, 0, 1.05, 0.5, BLACK), vbox(0.05, 0.4, 0.05, 0, 0.85, 0.55, BLACK));  // handlebar + column
  return p;
}
const wheelGeo = () => new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, WHEEL_W, 10).rotateZ(Math.PI / 2);
const WHEELS: [string, number, number, number][] = [['wheelF', 0, WHEEL_R, 1.05], ['wheelL', -0.58, WHEEL_R, -0.7], ['wheelR', 0.58, WHEEL_R, -0.7]];

const bodyMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.7 });

// For the game later (evening 2): one body mesh plus three separate wheel meshes that can spin.
export function createRickshaw(): THREE.Group {
  const g = new THREE.Group(); g.name = 'rickshaw';
  const body = new THREE.Mesh(mergeGeometries(bodyParts(), false)!, bodyMat()); body.name = 'body'; body.castShadow = true; g.add(body);
  const wm = new THREE.MeshStandardMaterial({ color: BLACK, flatShading: true, roughness: 0.9 });
  for (const [name, x, y, z] of WHEELS) { const w = new THREE.Mesh(wheelGeo(), wm); w.name = name; w.position.set(x, y, z); w.castShadow = true; g.add(w); }
  return g;
}

// Everything merged into one vertex-coloured geometry, for instancing parked autos.
export function rickshawStaticGeometry(): THREE.BufferGeometry {
  const parts = bodyParts();
  for (const [, x, y, z] of WHEELS) parts.push(colored(wheelGeo().translate(x, y, z), BLACK));
  return mergeGeometries(parts, false)!;
}
export const rickshawMaterial = bodyMat;
