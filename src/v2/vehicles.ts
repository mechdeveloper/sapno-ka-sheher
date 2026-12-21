import * as THREE from 'three';
import { Batch, models, fit } from './assets';
import { KERB, ROAD_TOP, TILE } from './config';
import { rickshawStaticGeometry, rickshawMaterial } from './rickshaw';

// All static tonight. Parked vehicles sit KERB - 1.3 from the road centre line, parallel to the road.
// (dx, dz) is the unit vector the vehicle faces; x is east, z is south.
const P = KERB - 1.3, CAR = 'car-kit/';
const E: [number, number] = [1, 0], W: [number, number] = [-1, 0], N: [number, number] = [0, -1], S: [number, number] = [0, 1];

const AUTOS: [number, number, [number, number]][] = [
  // auto stand: four autos nose to tail on the south side of the main road
  [8, P, E], [11, P, E], [14, P, E], [17, P, E],
  // west side of the centre street
  [-P, -16.5, S], [-P, -13.5, S],
  // Juhu Road and the promenade
  [-90, P, E], [-140 + P, 15, N],
];
const CARS: [string, number, number, [number, number]][] = [
  ['taxi', -12, -P, E], ['sedan', P, 11, N], ['hatchback-sports', P, 17, N],
  ['suv', -70, -P, W], ['van', 17, -4 * TILE + P, E], ['delivery', -17, P, W],
  ['truck', -140 - P, -17, S],
  ['taxi', -26, -1.6, E],           // stopped in the east-bound lane (traffic keeps left) so the road is not empty
];

export function buildVehicles(parent: THREE.Object3D) {
  const cars = new Batch('cars'), ks = fit(CAR + 'sedan', 4.2, 'z');   // one scale for every car: the sedan is 4.2 m long
  for (const [k, x, z, [dx, dz]] of CARS) cars.place(CAR + k, x, ROAD_TOP, z, Math.atan2(dx, dz) + CAR_FRONT, ks);
  cars.build(parent);
  const autos = new THREE.InstancedMesh(rickshawStaticGeometry(), rickshawMaterial(), AUTOS.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  AUTOS.forEach(([x, z, [dx, dz]], i) => autos.setMatrixAt(i, m.compose(new THREE.Vector3(x, ROAD_TOP, z), q.setFromAxisAngle(up, Math.atan2(dx, dz)), one)));
  autos.castShadow = true; autos.receiveShadow = true; autos.name = 'parked-autos'; parent.add(autos);
}
// Kenney cars are modelled facing -z or +z; verified in a render (see Step 9 notes). Rotation to add so "facing" is right.
const CAR_FRONT = 0;
void models;
