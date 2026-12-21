import * as THREE from 'three';
import { Batch, fit, models } from './assets';
import { KERB, ROAD_TOP, TILE } from './config';
import { rickshawStaticGeometry, rickshawMaterial, rickshawLampGeometry, rickshawLampMaterial } from './rickshaw';
import { addBox, Collider } from './collide';

// Parked vehicles sit KERB - 1.1 from the road centre line, parallel to the road, so the traffic lane (1.1 m left of
// the centre line) stays clear. (dx, dz) is the unit vector the vehicle faces; x is east, z is south.
const P = KERB - 1.1, CAR = 'car-kit/';
const E: [number, number] = [1, 0], W: [number, number] = [-1, 0], N: [number, number] = [0, -1], S: [number, number] = [0, 1];

const AUTOS: [number, number, [number, number]][] = [
  // auto stand: four autos nose to tail on the south side of the main road, 20 to 29 m in front of the street camera,
  // facing west (traffic keeps left, so the south side is the westbound side) so the hero shot sees their yellow noses
  [-30, P, W], [-27, P, W], [-24, P, W], [-21, P, W],
  // west side of the centre street
  [-P, -16.5, S], [-P, -13.5, S],
  // Juhu Road and the promenade
  [-90, P, E], [-140 + P, 15, N],
];
const CARS: [string, number, number, [number, number]][] = [
  ['taxi', -12, -P, E], ['sedan', P, 11, N], ['hatchback-sports', P, 17, N],
  ['suv', -70, -P, W], ['van', 17, -4 * TILE + P, E], ['delivery', -12, P, W],
  ['truck', -140 - P, -17, S],
];

// The player can get into any of these (evening 2). `index` is the instance in `parkedAutoMesh`.
export interface ParkedAuto { x: number; z: number; yaw: number; index: number; handle: Collider; }
export const parkedAutos: ParkedAuto[] = [];
export let parkedAutoMesh: THREE.InstancedMesh;
export let parkedLampMesh: THREE.InstancedMesh;   // head and tail lamps of the parked autos, same matrices as parkedAutoMesh

// Kenney cars are modelled facing -z or +z; verified in a render (see Step 9 notes). Rotation to add so "facing" is right.
const CAR_FRONT = 0;

export function buildVehicles(parent: THREE.Object3D) {
  const cars = new Batch('cars'), ks = fit(CAR + 'sedan', 4.2, 'z');   // one scale for every car: the sedan is 4.2 m long
  for (const [k, x, z, [dx, dz]] of CARS) {
    cars.place(CAR + k, x, ROAD_TOP, z, Math.atan2(dx, dz) + CAR_FRONT, ks);
    const s = models[CAR + k].size, w = s.x * ks, len = s.z * ks;   // width along local x, length along local z
    if (dz !== 0) addBox(x, z, w, len); else addBox(x, z, len, w);
  }
  cars.build(parent);
  parkedAutoMesh = new THREE.InstancedMesh(rickshawStaticGeometry(), rickshawMaterial(), AUTOS.length);
  parkedLampMesh = new THREE.InstancedMesh(rickshawLampGeometry(), rickshawLampMaterial(), AUTOS.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  AUTOS.forEach(([x, z, [dx, dz]], i) => {
    const yaw = Math.atan2(dx, dz);
    parkedAutoMesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, ROAD_TOP, z), q.setFromAxisAngle(up, yaw), one));
    parkedLampMesh.setMatrixAt(i, m);
    const handle = dz !== 0 ? addBox(x, z, 1.3, 2.7) : addBox(x, z, 2.7, 1.3);
    parkedAutos.push({ x, z, yaw, index: i, handle });
  });
  parkedAutoMesh.castShadow = true; parkedAutoMesh.receiveShadow = true; parkedAutoMesh.name = 'parked-autos'; parent.add(parkedAutoMesh);
  parkedLampMesh.name = 'parked-auto-lamps'; parkedLampMesh.frustumCulled = false; parent.add(parkedLampMesh);
}
