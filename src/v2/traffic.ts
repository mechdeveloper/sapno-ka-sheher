import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLAY, KERB, TILE, ROAD_TOP, SEED, rng, cellX, cellZ, Preset } from './config';
import { isRoad, roadCellList } from './roads';
import { models, kitMaterial } from './assets';
import { carModel, parkedAutos } from './vehicles';
import { rickshawStaticGeometry, rickshawMaterial, rickshawLampGeometry, rickshawLampMaterial } from './rickshaw';
import { vbox } from './geo';
import { allocBlob, setBlob, hideBlob } from './blobs';
import { allColliders, Dyn } from './collide';
import { onTimeChange } from './timeOfDay';
import { trafficHorn } from './audio';

// Traffic on fixed lanes, keeping left. A vehicle's front and rear axles both follow a path (lane, turn, lane, ...), and its
// heading is the line between them, so it can never slide sideways or spin. It looks along its own path for anything in the
// way, and reserves a junction before entering it. The network is closed: nothing appears or vanishes.
const T = PLAY.traffic;

// ---- paths: polylines sampled by arc length ----
interface Pt { x: number; z: number; }
class Path {
  private at: number[] = [0];
  len: number;
  constructor(private pts: Pt[]) {
    for (let i = 1; i < pts.length; i++) this.at.push(this.at[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    this.len = this.at[this.at.length - 1];
  }
  get(s: number, out: Pt) {
    let lo = 0, hi = this.at.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.at[m] <= s) lo = m; else hi = m; }
    const a = this.pts[lo], b = this.pts[hi], k = Math.max(0, Math.min(1, (s - this.at[lo]) / (this.at[hi] - this.at[lo] || 1)));
    out.x = a.x + (b.x - a.x) * k; out.z = a.z + (b.z - a.z) * k; return out;
  }
}

// ---- the lane network ----
interface Node { x: number; z: number; end: boolean; out: Lane[]; turns: Turn[]; }
interface Lane { from: Node; to: Node; path: Path; dx: number; dz: number; weight: number; }
interface Turn { node: Node; inn: Lane; out: Lane; path: Path; speed: number; conflicts: Set<Turn>; }

// road cells that are a node: junctions, bends and dead ends. The centre street north of the main road is closed by the roadworks.
const closed = (i: number, j: number) => i === 4 && j > 0 && j < 4;
const open = (i: number, j: number) => isRoad(i, j) && !closed(i, j);
const DIRS: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const nodes: Node[] = [], lanes: Lane[] = [];

function buildNetwork() {
  const at = new Map<string, Node>();
  const arms = (i: number, j: number) => DIRS.filter(([dx, dz]) => open(i + dx, j + dz));
  for (const [i, j] of roadCellList()) {
    if (!open(i, j)) continue;
    const a = arms(i, j);
    if (a.length === 2 && a[0][0] === -a[1][0] && a[0][1] === -a[1][1]) continue;   // plain straight road
    const n: Node = { x: cellX(i), z: cellZ(j), end: a.length === 1, out: [], turns: [] }; nodes.push(n); at.set(i + ',' + j, n);
  }
  for (const [key, from] of at) {
    const [i, j] = key.split(',').map(Number);
    for (const [dx, dz] of arms(i, j)) {
      let k = 1; while (!at.has((i + dx * k) + ',' + (j + dz * k))) k++;
      const to = at.get((i + dx * k) + ',' + (j + dz * k))!;
      const lx = dz * T.lane, lz = -dx * T.lane;   // left of the heading
      const r0 = from.end ? T.uTurn.back : T.nodeR, r1 = to.end ? T.uTurn.back : T.nodeR;
      const path = new Path([{ x: from.x + dx * r0 + lx, z: from.z + dz * r0 + lz }, { x: to.x - dx * r1 + lx, z: to.z - dz * r1 + lz }]);
      const lane: Lane = { from, to, path, dx, dz, weight: dz === 0 && from.z === 0 ? T.mainWeight : 1 };
      from.out.push(lane); lanes.push(lane);
    }
  }
  for (const n of nodes) for (const inn of lanes.filter(l => l.to === n)) for (const out of n.out) {
    const back = out.to === inn.from;
    if (back !== n.end) continue;
    n.turns.push(makeTurn(n, inn, out));
  }
  for (const n of nodes) for (const a of n.turns) for (const b of n.turns) if (a.inn !== b.inn && sweepsTouch(a, b)) a.conflicts.add(b);
}

function makeTurn(n: Node, inn: Lane, out: Lane): Turn {
  const dx = inn.dx, dz = inn.dz, lx = dz, lz = -dx, pts: Pt[] = [];
  // a point `along` metres past the node (in the incoming direction) and `side` metres to its left
  const p = (along: number, side: number) => pts.push({ x: n.x + dx * along + lx * side, z: n.z + dz * along + lz * side });
  let speed: number;
  if (n.end) {   // a slow U-turn inside the road: swing out, half circle, swing back
    const U = T.uTurn, smooth = (t: number) => t * t * (3 - 2 * t);
    for (let i = 0; i <= 16; i++) p(-U.back + (U.back - U.centre) * i / 16, T.lane + (U.radius - T.lane) * smooth(i / 16));
    for (let i = 1; i < 24; i++) { const a = Math.PI * i / 24; p(-U.centre + U.radius * Math.sin(a), U.radius * Math.cos(a)); }
    for (let i = 0; i <= 16; i++) p(-U.centre - (U.back - U.centre) * i / 16, -(U.radius - (U.radius - T.lane) * smooth(i / 16)));
    speed = T.speed.uTurn;
  } else {
    const R = T.nodeR, turn = out.dx === lx && out.dz === lz ? 1 : out.dx === -lx && out.dz === -lz ? -1 : 0;   // 1 left, -1 right
    if (!turn) { p(-R, T.lane); p(R, T.lane); speed = T.speed.car; }
    else {
      const r = R - turn * T.lane;
      for (let i = 0; i <= 16; i++) { const a = Math.PI / 2 * i / 16; p(-R + r * Math.sin(a), turn * (R - r * Math.cos(a))); }
      speed = turn > 0 ? T.speed.left : T.speed.right;
    }
  }
  return { node: n, inn, out, path: new Path(pts), speed, conflicts: new Set() };
}

// ---- oriented boxes ----
interface Box { x: number; z: number; fx: number; fz: number; hl: number; hw: number; }
const box = (): Box => ({ x: 0, z: 0, fx: 0, fz: 1, hl: 1, hw: 1 });
function boxesTouch(a: Box, b: Box) {
  const dx = b.x - a.x, dz = b.z - a.z;
  if (dx * dx + dz * dz > (a.hl + a.hw + b.hl + b.hw) ** 2) return false;
  const axes: [number, number][] = [[a.fx, a.fz], [-a.fz, a.fx], [b.fx, b.fz], [-b.fz, b.fx]];
  for (const [ux, uz] of axes) {
    const ra = a.hl * Math.abs(a.fx * ux + a.fz * uz) + a.hw * Math.abs(-a.fz * ux + a.fx * uz);
    const rb = b.hl * Math.abs(b.fx * ux + b.fz * uz) + b.hw * Math.abs(-b.fz * ux + b.fx * uz);
    if (Math.abs(dx * ux + dz * uz) > ra + rb) return false;
  }
  return true;
}
function circleTouches(b: Box, x: number, z: number, r: number) {
  const dx = x - b.x, dz = z - b.z, along = dx * b.fx + dz * b.fz, side = -dx * b.fz + dz * b.fx;
  const ox = Math.max(0, Math.abs(along) - b.hl), oz = Math.max(0, Math.abs(side) - b.hw);
  return ox * ox + oz * oz < r * r;
}

// the box of a vehicle whose front axle is s metres along the chain of paths
const _f = { x: 0, z: 0 }, _r = { x: 0, z: 0 };
interface Leg { path: Path; start: number; lane?: Lane; turn?: Turn; }
function pointAt(route: Leg[], s: number, out: Pt) {
  let l = route[0];
  for (let i = route.length - 1; i >= 0; i--) if (route[i].start <= s) { l = route[i]; break; }
  return l.path.get(s - l.start, out);
}
function boxAt(route: Leg[], s: number, wheelBase: number, len: number, width: number, out: Box) {
  pointAt(route, s, _f); pointAt(route, s - wheelBase, _r);
  const dx = _f.x - _r.x, dz = _f.z - _r.z, d = Math.hypot(dx, dz) || 1;
  out.x = (_f.x + _r.x) / 2; out.z = (_f.z + _r.z) / 2; out.fx = dx / d; out.fz = dz / d; out.hl = len / 2; out.hw = width / 2;
  return out;
}

// do two turns at a junction ever cross? Sweep the largest vehicle along both (with a little of the lanes before and after).
function sweepsTouch(a: Turn, b: Turn) {
  const sweep = (t: Turn) => {
    const route: Leg[] = [{ path: t.inn.path, start: -t.inn.path.len }, { path: t.path, start: 0 }, { path: t.out.path, start: t.path.len }];
    const out: Box[] = [];
    for (let s = -0.3; s < t.path.len + T.big.len; s += 0.4) out.push(boxAt(route, s, T.big.wheelBase, T.big.len + 0.2, T.big.width + 0.2, box()));
    return out;
  };
  const sa = sweep(a), sb = sweep(b);
  return sa.some(x => sb.some(y => boxesTouch(x, y)));
}

// ---- vehicles ----
type Kind = 'auto' | 'taxi' | 'hatchback-sports' | 'van';
type Blocker = '' | 'vehicle' | 'player' | 'auto' | 'junction';
export interface Vehicle {
  kind: Kind; len: number; width: number; wheelBase: number; vmax: number;
  route: Leg[]; s: number; v: number; box: Box;
  granted: Turn[];                    // junction turns reserved and not yet cleared
  asked: number;                      // time this vehicle started asking for its next junction (-1 = not asking)
  blocker: Blocker; waited: number;   // what is stopping it, and for how long it has been standing
  hold: number; honkAt: number; blob: number; slot: number;
}
export const traffic: Vehicle[] = [];
export const trafficDyn: Dyn[] = [];  // circles the player and the player's auto collide with
export const trafficStats = { honks: 0, playerHonks: 0, relocations: 0, hits: 0 };
let rand = rng(SEED + 7), now = 0, lastHonk = -10;

const chooseTurn = (lane: Lane, not?: Turn) => {
  let list = lane.to.turns.filter(t => t.inn === lane && t !== not);
  if (!list.length) list = lane.to.turns.filter(t => t.inn === lane);
  let k = rand() * list.reduce((a, t) => a + t.out.weight, 0);
  for (const t of list) { k -= t.out.weight; if (k <= 0) return t; }
  return list[list.length - 1];
};
// keep two junctions of path planned ahead, drop what the rear has left behind
function extendRoute(c: Vehicle) {
  for (;;) {
    const last = c.route[c.route.length - 1];
    if (last.start + last.path.len - c.s > 30) break;
    const start = last.start + last.path.len;
    if (last.lane) { const t = chooseTurn(last.lane); c.route.push({ path: t.path, start, turn: t }); }
    else c.route.push({ path: last.turn!.out.path, start, lane: last.turn!.out });
  }
  while (c.route.length > 1 && c.route[1].start < c.s - c.wheelBase - c.len) c.route.shift();
}

const specOf = (kind: Kind) => kind === 'auto' ? { len: 2.7, width: 1.3, wheelBase: 1.75 }
  : { len: PLAY.car.length[kind], width: PLAY.car.width, wheelBase: PLAY.car.length[kind] * 0.62 };

function makeVehicle(kind: Kind, slot: number): Vehicle {
  const spec = specOf(kind);
  return { kind, ...spec, vmax: (kind === 'auto' ? T.speed.auto : T.speed.car) * (0.92 + rand() * 0.16), route: [], s: 0, v: 0, box: box(),
    granted: [], asked: -1, blocker: '', waited: 0, hold: 0, honkAt: 0, blob: -1, slot };
}
// put a vehicle on a lane, at rest, `along` metres in
function setOnLane(c: Vehicle, lane: Lane, along: number) {
  c.route = [{ path: lane.path, start: 0, lane }]; c.s = along; c.v = 0; c.granted = []; c.asked = -1; c.waited = 0; c.hold = 0; c.blocker = '';
  extendRoute(c);
  boxAt(c.route, c.s, c.wheelBase, c.len, c.width, c.box);
}
// a place on some lane clear of every other vehicle and of anything `avoid` rejects
function freeSpot(c: Vehicle, avoid: (x: number, z: number) => boolean) {
  const probe = box();
  for (let tries = 0; tries < 400; tries++) {
    const lane = lanes[Math.floor(rand() * lanes.length)], room = lane.path.len - c.len - 1;
    if (room <= 0) continue;
    const along = c.len + rand() * room;
    boxAt([{ path: lane.path, start: 0 }], along, c.wheelBase, c.len + 4, c.width, probe);
    if (avoid(probe.x, probe.z)) continue;
    if (traffic.some(o => o !== c && o.route.length && boxesTouch(probe, o.box))) continue;
    if (parkedAutos.some(a => a.handle.active && circleTouches(probe, a.x, a.z, 2.5))) continue;
    return { lane, along };
  }
  return null;
}

// ---- meshes ----
let autoMesh: THREE.InstancedMesh, autoLamps: THREE.InstancedMesh, carLamps: THREE.InstancedMesh;
const carMeshes: Record<string, THREE.InstancedMesh> = {};
const lampsOf: Record<string, { at: THREE.Matrix4; colour: number }[]> = {};   // each car's four lamps, in its own space

function driverGeometry() {   // a khaki-shirted driver on the front seat, head below the canopy
  const y = PLAY.drive.seat.y, z = PLAY.drive.seat.z;
  return mergeGeometries([
    vbox(0.44, 0.38, 0.26, 0, y + 0.21, z, 0xc2a874), vbox(0.24, 0.23, 0.24, 0, y + 0.52, z + 0.03, 0x9c6844), vbox(0.26, 0.07, 0.26, 0, y + 0.67, z + 0.02, 0x1c1612),
    vbox(0.36, 0.16, 0.5, 0, y + 0.02, z + 0.26, 0x3b2a1f),
    vbox(0.1, 0.1, 0.46, -0.24, y + 0.26, z + 0.22, 0xc2a874), vbox(0.1, 0.1, 0.46, 0.24, y + 0.26, z + 0.22, 0xc2a874),
  ])!;
}
// the four lamps of a car: where a unit quad has to go to cover the painted lamp, after the same scaling as the body
function carLamps4(kind: string) {
  const size = models['car-kit/' + kind].size, C = PLAY.car, kx = C.width / size.x, kz = C.length[kind] / size.z, L = T.lamps[kind];
  const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
  return [['head', 0xfff2c8] as const, ['tail', 0xff2a20] as const].flatMap(([end, colour]) => [-1, 1].map(side => {
    const [x0, x1, y0, z0, y1, z1] = L[end], dy = (y1 - y0) * C.ky, dz = (z1 - z0) * kz, out = end === 'head' ? 0.012 : -0.012;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.atan2(dz, dy));
    if (end === 'tail') q.multiply(flip);
    const at = new THREE.Matrix4().compose(new THREE.Vector3(side * (x0 + x1) / 2 * kx, (y0 + y1) / 2 * C.ky, (z0 + z1) / 2 * kz + out), q,
      new THREE.Vector3((x1 - x0) * kx, Math.hypot(dy, dz), 1));
    return { at, colour };
  }));
}

export function initTraffic(parent: THREE.Object3D, kinds: Kind[]) {
  buildNetwork();
  const n: number = T.mix.desktop.length;
  const instanced = (g: THREE.BufferGeometry, m: THREE.Material, name: string, capacity = n) => {
    const mesh = new THREE.InstancedMesh(g, m, capacity); mesh.name = name; mesh.frustumCulled = false; mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); parent.add(mesh); return mesh;
  };
  autoMesh = instanced(mergeGeometries([rickshawStaticGeometry(), driverGeometry()])!, rickshawMaterial(), 'traffic-autos');
  autoMesh.receiveShadow = true;
  autoLamps = instanced(rickshawLampGeometry(), rickshawLampMaterial(), 'traffic-auto-lamps');
  for (const k of ['taxi', 'hatchback-sports', 'van']) {
    const geometry = models[carModel(k)].geometry;
    carMeshes[k] = instanced(geometry, kitMaterial('car-kit'), 'traffic-' + k); carMeshes[k].receiveShadow = true;
    lampsOf[k] = carLamps4(k);
  }
  const lampMaterial = new THREE.MeshBasicMaterial({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  carLamps = instanced(new THREE.PlaneGeometry(1, 1), lampMaterial, 'traffic-car-lamps', 4 * n);
  for (let i = 0; i < 4 * n; i++) carLamps.setColorAt(i, _c.set(0xffffff));
  onTimeChange((p: Preset) => { carLamps.visible = p.lamps > 0; lampMaterial.color.setScalar(0.85 + 0.6 * p.lamps); });
  for (let i = 0; i < n; i++) blobs.push(allocBlob());
  resetTraffic(kinds);
}
const blobs: number[] = [];

export function resetTraffic(kinds: Kind[], seed = SEED + 7) {
  traffic.length = 0; rand = rng(seed); now = 0; lastHonk = -10;
  Object.assign(trafficStats, { honks: 0, playerHonks: 0, relocations: 0, hits: 0 });
  blobs.forEach(hideBlob);
  const count: Record<string, number> = {};
  for (const kind of kinds) {
    const slot = count[kind] ?? 0; count[kind] = slot + 1;
    const c = makeVehicle(kind, slot);
    const spot = freeSpot(c, (x, z) => Math.hypot(x - PLAY.player.spawn[0], z - PLAY.player.spawn[1]) < T.startClear);
    if (!spot) { console.warn('traffic: no room for', kind); continue; }
    c.blob = blobs[traffic.length];
    setOnLane(c, spot.lane, spot.along); traffic.push(c);
  }
  autoMesh.count = autoLamps.count = count.auto ?? 0;
  for (const k in carMeshes) carMeshes[k].count = count[k] ?? 0;
  carLamps.count = 4 * traffic.filter(c => c.kind !== 'auto').length;
  draw(); buildDyn();
}

// ---- the world as traffic sees it ----
export interface Watch {
  foot: { x: number; z: number; vx: number; vz: number } | null;                        // the player on foot
  auto: { x: number; z: number; yaw: number; v: number } | null;                        // the auto the player is in
  visible: (x: number, z: number) => boolean;                                           // on screen
  eye: { x: number; z: number };                                                        // where the player is, for horns
  sound: boolean;
}
const probe = box(), other = box();
function autoBox(x: number, z: number, yaw: number, out: Box) {
  out.x = x; out.z = z; out.fx = Math.sin(yaw); out.fz = Math.cos(yaw); out.hl = 1.35; out.hw = 0.65; return out;
}
// what a vehicle at box b would hit: the player (now or in a moment), the player's auto, an auto left standing, or a vehicle
function inTheWay(c: Vehicle, b: Box, w: Watch): Blocker {
  const f = w.foot;
  if (f) for (const k of [0, 0.3, 0.6]) if (circleTouches(b, f.x + f.vx * k, f.z + f.vz * k, PLAY.player.radius)) return 'player';
  const a = w.auto;
  if (a) for (const k of [0, 0.6]) if (boxesTouch(b, autoBox(a.x + Math.sin(a.yaw) * a.v * k, a.z + Math.cos(a.yaw) * a.v * k, a.yaw, other))) return 'auto';
  for (const p of parkedAutos) if (p.handle.active && Math.abs(p.x - b.x) < 5 && Math.abs(p.z - b.z) < 5 && boxesTouch(b, autoBox(p.x, p.z, p.yaw, other))) return 'auto';
  for (const o of traffic) if (o !== c && boxesTouch(b, o.box)) return 'vehicle';
  return '';
}

// metres of free path in front, looking `far` metres ahead
function lookAhead(c: Vehicle, far: number, w: Watch): { free: number; blocker: Blocker } {
  for (let d = T.step; d <= far; d += T.step) {
    boxAt(c.route, c.s + d, c.wheelBase, c.len, c.width + 2 * T.side, probe);
    const hit = inTheWay(c, probe, w);
    if (hit) return { free: d - T.step, blocker: hit };
  }
  return { free: Infinity, blocker: '' };
}

// ---- junctions ----
const nextTurn = (c: Vehicle) => c.route.find(l => l.turn && l.start + l.path.len > c.s && !c.granted.includes(l.turn));
// room on the far side: the exit lane (or the player) must leave space for the whole vehicle
function exitClear(c: Vehicle, t: Turn, w: Watch) {
  const route: Leg[] = [{ path: t.path, start: 0 }, { path: t.out.path, start: t.path.len }];
  let room = t.out.path.len;
  for (const o of traffic) if (o !== c && o.granted.includes(t)) room -= o.len + T.gap;
  if (room < c.len) return false;
  for (let s = c.wheelBase; s < t.path.len + Math.min(t.out.path.len, c.len + T.gap); s += 0.8) {
    const hit = inTheWay(c, boxAt(route, s, c.wheelBase, c.len, c.width + 2 * T.side, probe), w);
    if (hit === 'player' || hit === 'auto') return false;
    if (hit === 'vehicle' && s > t.path.len) return false;   // a vehicle waiting just past the junction
  }
  return true;
}
function grantJunctions(w: Watch) {
  const asking = traffic.filter(c => c.asked >= 0).sort((a, b) => a.asked - b.asked);
  const ahead: Turn[] = [];   // turns wanted by vehicles that have waited longer and could go
  for (const c of asking) {
    let leg = nextTurn(c)!, t = leg.turn!;
    let ok = exitClear(c, t, w);
    if (!ok && c.v < 0.3 && now - c.asked > T.reroute) {   // blocked for a while: try another way
      const other = chooseTurn(t.inn, t);
      if (other !== t) {
        const i = c.route.indexOf(leg); c.route.length = i;
        c.route.push({ path: other.path, start: leg.start, turn: other }); extendRoute(c);
        t = other; c.asked = now; ok = exitClear(c, t, w);
      }
    }
    if (!ok) continue;
    const taken = traffic.some(o => o !== c && o.granted.some(g => t.conflicts.has(g))) || ahead.some(g => t.conflicts.has(g));
    if (!taken) { c.granted.push(t); c.asked = -1; }
    ahead.push(t);
  }
}

// ---- one time step ----
function honk(c: Vehicle, w: Watch, becauseOfPlayer: boolean) {
  if (now - lastHonk < T.honk.spacing) return;
  lastHonk = now; trafficStats.honks++; if (becauseOfPlayer) trafficStats.playerHonks++;
  const d = Math.hypot(c.box.x - w.eye.x, c.box.z - w.eye.z);
  if (w.sound && d < T.honk.range) trafficHorn(c.kind === 'auto' ? 'auto' : 'car', T.honk.gain * (1 - d / T.honk.range));
}

export function stepTraffic(dt: number, w: Watch) {
  now += dt;
  // ask for the next junction in good time
  for (const c of traffic) {
    extendRoute(c);
    c.granted = c.granted.filter(t => { const l = c.route.find(x => x.turn === t); return !!l && l.start + l.path.len + 1 > c.s - c.wheelBase; });
    const leg = nextTurn(c);
    if (leg && leg.start - c.s < T.askAt) { if (c.asked < 0) c.asked = now; } else c.asked = -1;
  }
  grantJunctions(w);
  for (const c of traffic) {
    const far = Math.min(T.lookMax, c.v * c.v / (2 * T.decel) + T.look);
    const { free, blocker } = lookAhead(c, far, w);
    let limit = c.vmax, why: Blocker = '';
    const stopIn = (d: number, b: Blocker) => { const v = Math.sqrt(2 * T.decel * Math.max(0, d)); if (v < limit) { limit = v; why = b; } };
    stopIn(free - (blocker === 'vehicle' ? T.gap : T.playerGap), blocker);
    const leg = nextTurn(c);
    if (leg) stopIn(leg.start - c.s - T.stopLine, 'junction');
    // slow for the turns ahead
    for (const l of c.route) if (l.turn && l.start + l.path.len > c.s) limit = Math.min(limit, Math.sqrt(l.turn.speed ** 2 + 2 * T.decel * Math.max(0, l.start - c.s)));
    if (c.hold > 0) { c.hold -= dt; limit = 0; }
    c.v = limit > c.v ? Math.min(limit, c.v + T.accel * dt) : Math.max(limit, c.v - T.hardDecel * dt);
    if (c.v > 0) {
      // the last check: never move into anything
      boxAt(c.route, c.s + c.v * dt, c.wheelBase, c.len, c.width, probe);
      const hit = inTheWay(c, probe, w.foot ? { ...w, foot: { ...w.foot, vx: 0, vz: 0 } } : w);
      if (hit) { c.v = 0; why = hit; } else c.s += c.v * dt;
    }
    boxAt(c.route, c.s, c.wheelBase, c.len, c.width, c.box);
    c.blocker = c.v < 0.3 ? why : '';
    c.waited = c.v < 0.3 ? c.waited + dt : 0;
    // honk now and then at a player in the way
    const atPlayer = c.blocker === 'player' || c.blocker === 'auto';
    if (!atPlayer) c.honkAt = 0;
    else if (!c.honkAt) c.honkAt = now + 1.5 + rand() * 2;
    else if (now > c.honkAt) { c.honkAt = now + T.honk.every + rand() * T.honk.every; honk(c, w, true); }
    // an auto left in the road for good: a long-stuck vehicle far away and off screen takes another lane
    if (c.waited > T.relocate.after && !w.visible(c.box.x, c.box.z) && Math.hypot(c.box.x - w.eye.x, c.box.z - w.eye.z) > T.relocate.dist) {
      const spot = freeSpot(c, (x, z) => w.visible(x, z) || Math.hypot(x - w.eye.x, z - w.eye.z) < T.relocate.dist);
      if (spot) { setOnLane(c, spot.lane, spot.along); trafficStats.relocations++; }
    }
  }
}

// the player's auto ran into something: the vehicle it hit stops for a moment and honks
export function trafficBumped(w: Watch) {
  const a = w.auto; if (!a) return;
  autoBox(a.x, a.z, a.yaw, other); other.hl += 0.25; other.hw += 0.25;
  const c = traffic.find(o => boxesTouch(o.box, other));
  if (c && c.hold <= 0) { c.hold = T.hitHold; c.v = 0; trafficStats.hits++; lastHonk = -10; honk(c, w, false); }
}

function buildDyn() {
  let n = 0;
  for (const c of traffic) {
    const r = c.width / 2, reach = c.len / 2 - r, k = c.kind === 'auto' ? 3 : 4;
    for (let i = 0; i < k; i++) {
      const o = -reach + 2 * reach * i / (k - 1), d = trafficDyn[n] ||= { x: 0, z: 0, r: 0 };
      d.x = c.box.x + c.box.fx * o; d.z = c.box.z + c.box.fz * o; d.r = r; n++;
    }
  }
  trafficDyn.length = n;
}

const _l = new THREE.Matrix4(), _c = new THREE.Color();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
function draw() {
  let lamp = 0;
  for (const c of traffic) {
    _q.setFromAxisAngle(_up, Math.atan2(c.box.fx, c.box.fz)); _p.set(c.box.x, ROAD_TOP, c.box.z);
    _m.compose(_p, _q, _s.set(1, 1, 1));
    if (c.kind === 'auto') { autoMesh.setMatrixAt(c.slot, _m); autoLamps.setMatrixAt(c.slot, _m); }
    else {
      carMeshes[c.kind].setMatrixAt(c.slot, _m);
      for (const l of lampsOf[c.kind]) { carLamps.setColorAt(lamp, _c.set(l.colour)); carLamps.setMatrixAt(lamp++, _l.multiplyMatrices(_m, l.at)); }
    }
    setBlob(c.blob, c.box.x, c.box.z, c.len * 0.48);
  }
  for (const m of [autoMesh, autoLamps, carLamps, ...Object.values(carMeshes)]) m.instanceMatrix.needsUpdate = true;
  carLamps.instanceColor!.needsUpdate = true;
}

// every frame
export function updateTraffic(dt: number, w: Watch) { stepTraffic(dt, w); buildDyn(); draw(); }

// ---- test: run the same steps faster than real time and count what must not happen ----
function onAsphalt(x: number, z: number) {
  const i0 = Math.round(x / TILE) + 4, j0 = Math.round(z / TILE) + 4;
  for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
    if (!isRoad(i, j)) continue;
    const dx = x - cellX(i), dz = z - cellZ(j);
    if (Math.abs(dx) <= KERB && Math.abs(dz) <= KERB) return true;
    if (DIRS.some(([ax, az]) => isRoad(i + ax, j + az) && (ax ? dx * ax >= 0 && dx * ax <= TILE / 2 && Math.abs(dz) <= KERB : dz * az >= 0 && dz * az <= TILE / 2 && Math.abs(dx) <= KERB))) return true;
  }
  return false;
}
export function simulate(seconds: number, watch: Watch, dt = 1 / 30) {
  const counts = { overlaps: 0, offRoad: 0, stuck: 0, jumps: 0, stoppedForPlayer: 0, honks: 0, playerHonks: 0, relocations: 0 };
  const where: string[] = [];
  const bad = (k: 'overlaps' | 'offRoad' | 'stuck' | 'jumps' | 'stoppedForPlayer', t: number, c: Vehicle, extra = '') => {
    counts[k]++; if (where.length < 20) where.push(`${k} t=${t.toFixed(1)} ${c.kind} (${c.box.x.toFixed(1)}, ${c.box.z.toFixed(1)}) ${extra}`);
  };
  const solids = allColliders().filter(s => s.active), solid = box();
  const prev = traffic.map(c => ({ x: c.box.x, z: c.box.z, fx: c.box.fx, fz: c.box.fz, ax: c.box.x, az: c.box.z, still: 0, stuck: false, forPlayer: false }));
  let passes = 0, longestStop = 0, distance = 0;
  const lanesDriven = new Set<Lane>(), turnsDriven = new Set<Turn>();
  for (let step = 0; step * dt < seconds; step++) {
    stepTraffic(dt, watch);
    const t = step * dt;
    traffic.forEach((c, i) => {
      const p = prev[i], b = c.box, moved = Math.hypot(b.x - p.x, b.z - p.z);
      if (moved > 0.6 || p.fx * b.fx + p.fz * b.fz < Math.cos(0.25)) bad('jumps', t, c, `moved ${moved.toFixed(2)}`);
      distance += moved;
      const leg = [...c.route].reverse().find(l => l.start <= c.s)!;
      if (leg.turn) turnsDriven.add(leg.turn); else lanesDriven.add(leg.lane!);
      if (watch.eye && (p.x - watch.eye.x) * (b.x - watch.eye.x) <= 0 && p.x !== b.x && Math.abs(b.z - watch.eye.z) < 5) passes++;
      if (Math.hypot(b.x - p.ax, b.z - p.az) > 0.5) { p.ax = b.x; p.az = b.z; p.still = 0; p.stuck = false; }
      else { p.still += dt; longestStop = Math.max(longestStop, p.still); if (p.still > 20 && !p.stuck) { p.stuck = true; bad('stuck', t, c, c.blocker); } }
      const forPlayer = c.blocker === 'player';
      if (forPlayer && !p.forPlayer) bad('stoppedForPlayer', t, c);
      p.forPlayer = forPlayer; p.x = b.x; p.z = b.z; p.fx = b.fx; p.fz = b.fz;
      for (let j = i + 1; j < traffic.length; j++) if (boxesTouch(b, traffic[j].box)) bad('overlaps', t, c, 'with ' + traffic[j].kind);
      for (const s of solids) {
        if (Math.abs(s.x - b.x) > s.hw + s.r + 4 || Math.abs(s.z - b.z) > s.hd + s.r + 4) continue;
        const hit = s.kind === 'circle' ? circleTouches(b, s.x, s.z, s.r) : boxesTouch(b, Object.assign(solid, { x: s.x, z: s.z, fx: 0, fz: 1, hl: s.hd, hw: s.hw }));
        if (hit) bad('overlaps', t, c, `with solid at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`);
      }
      for (const [along, side] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        if (!onAsphalt(b.x + b.fx * b.hl * along - b.fz * b.hw * side, b.z + b.fz * b.hl * along + b.fx * b.hw * side)) { bad('offRoad', t, c); break; }
      }
    });
  }
  counts.honks = trafficStats.honks; counts.playerHonks = trafficStats.playerHonks; counts.relocations = trafficStats.relocations;
  buildDyn(); draw();
  return { vehicles: traffic.length, seconds, ...counts, passes, longestStop: +longestStop.toFixed(1), avgSpeed: +(distance / traffic.length / seconds).toFixed(2),
    lanes: `${lanesDriven.size}/${lanes.length}`, turns: `${turnsDriven.size}/${nodes.reduce((a, n) => a + n.turns.length, 0)}`, uTurns: [...turnsDriven].filter(x => x.node.end).length, where };
}
