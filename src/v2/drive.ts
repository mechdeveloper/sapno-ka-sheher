import * as THREE from 'three';
import { PLAY, ROAD_TOP } from './config';
import { input } from './input';
import { player, wrapAngle } from './player';
import { parkedAutos, parkedAutoMesh, parkedLampMesh, ParkedAuto } from './vehicles';
import { createRickshaw, setBrakeLight } from './rickshaw';
import { moveInWorld, resolveCircle, newHit, groundY, isSand, inWalk, WEST_LIMIT_VEHICLE, Dyn } from './collide';
import { allocBlob, setBlob, hideBlob } from './blobs';
import { refreshShadows } from './timeOfDay';
import { cam, resetFollowCam, CamParams } from './followCam';
import { horn, engine, bump } from './audio';

// Getting in, driving and getting out of an auto. Custom kinematic physics (a bicycle model on flat ground): the world is flat
// and every collider is a 2D box or circle, so six numbers in PLAY.drive tune the feel better than a rigid-body solver would.
const D = PLAY.drive;
export const drive = {
  active: false,
  x: 0, z: 0, y: ROAD_TOP, yaw: 0, v: 0,
  steer: 0, delta: 0, yawRate: 0, roll: 0, pitch: 0,
  index: -1,                        // which parked auto we are in (its instance and collider are parked while we drive)
  group: null as THREE.Group | null, body: null as THREE.Mesh | null,
  blob: -1, noLook: 0, lastBump: -1, impact: 0, sand: false, hornOn: false,
  near: null as ParkedAuto | null,  // nearest parked auto in reach while on foot
};
const hit = newHit(), tmp = { x: 0, z: 0 };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _zero = new THREE.Matrix4().makeScale(0, 0, 0);
let hipsH = 0.8;                    // hips height above the feet, measured when the player gets in

export function initDrive(parent: THREE.Object3D) {
  const g = createRickshaw(); g.visible = false; g.name = 'drive-rickshaw';
  g.traverse((o: any) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });   // moving things use blob shadows
  parkedLampMesh.frustumCulled = false;
  parkedAutoMesh.frustumCulled = false;   // autos get parked anywhere: the bounding sphere of the original spots would cull them
  parent.add(g); drive.group = g; drive.body = g.getObjectByName('body') as THREE.Mesh;
  g.getObjectByName('wheelF')!.rotation.order = 'YXZ';
  drive.blob = allocBlob(); hideBlob(drive.blob);
}

// ---- parked autos: instance matrix and (approximate, axis aligned) collider follow the auto when it is parked somewhere new ----
function setParked(a: ParkedAuto, x: number, z: number, yaw: number, visible: boolean) {
  a.x = x; a.z = z; a.yaw = yaw;
  const s = Math.abs(Math.sin(yaw)), c = Math.abs(Math.cos(yaw));
  a.handle.x = x; a.handle.z = z; a.handle.hw = 1.35 * s + 0.65 * c; a.handle.hd = 1.35 * c + 0.65 * s; a.handle.active = visible;
  const mat = visible ? _m.compose(_p.set(x, groundY(x, z), z), _q.setFromAxisAngle(_up, yaw), _s.set(1, 1, 1)) : _zero;
  parkedAutoMesh.setMatrixAt(a.index, mat); parkedLampMesh.setMatrixAt(a.index, mat);
  parkedAutoMesh.instanceMatrix.needsUpdate = true; parkedLampMesh.instanceMatrix.needsUpdate = true;
}

// the nearest parked auto within reach of the player (on foot only)
export function findNearAuto(): ParkedAuto | null {
  if (drive.active || !player.onFoot) return null;
  let best: ParkedAuto | null = null, bd = D.enterRange;
  for (const a of parkedAutos) {
    if (!a.handle.active) continue;
    const d = Math.hypot(a.x - player.x, a.z - player.z) - 0.6;   // distance to the auto's body, roughly
    if (d < bd) { bd = d; best = a; }
  }
  return best;
}

export function getIn(a: ParkedAuto) {
  const c = player.char!, g = drive.group!;
  c.root.updateMatrixWorld(true);
  const hips = c.bone('Hips')!; _p.setFromMatrixPosition(hips.matrixWorld); hipsH = _p.y - c.root.position.y;
  drive.index = parkedAutos.indexOf(a); drive.active = true; drive.near = null;
  drive.x = a.x; drive.z = a.z; drive.yaw = a.yaw; drive.y = groundY(a.x, a.z); drive.v = 0; drive.steer = drive.delta = drive.yawRate = drive.roll = drive.pitch = 0;
  setParked(a, a.x, a.z, a.yaw, false);
  g.visible = true; g.position.set(drive.x, drive.y, drive.z); g.rotation.y = drive.yaw;
  // seat the driver: the character becomes a child of the auto body
  player.onFoot = false;
  const body = drive.body!; body.add(c.root);
  c.root.position.set(0, D.seat.y - hipsH + 0.02, D.seat.z); c.root.rotation.set(0, 0, 0);
  hideBlob(player.blob);
  player.x = drive.x; player.z = drive.z; player.yaw = drive.yaw; player.speed = 0; player.vx = player.vz = 0;
  refreshShadows();
  resetFollowCam(drive.x, drive.y, drive.z, chaseParams(0)); cam.yaw = drive.yaw; cam.pitch = D.cam.pitch; drive.noLook = 0;
  engine(true, 0);
}

export function canGetOut() { return drive.active && Math.abs(drive.v) < D.exitSpeed; }

export function getOut(world: THREE.Object3D, dyn?: Dyn[]) {
  if (!canGetOut()) return false;
  const a = parkedAutos[drive.index], c = player.char!, g = drive.group!;
  setParked(a, drive.x, drive.z, drive.yaw, true);
  g.visible = false; hideBlob(drive.blob); engine(false); horn(false); setBrakeLight(false);
  // the player steps out 1.2 m to the auto's left; if that is blocked, to the right, then behind
  const fx = Math.sin(drive.yaw), fz = Math.cos(drive.yaw);
  const tries: [number, number][] = [[fz, -fx], [-fz, fx], [-fx, -fz]];
  let px = drive.x + fz * 1.2, pz = drive.z - fx * 1.2;
  for (const [tx, tz] of tries) {
    const x = drive.x + tx * 1.2, z = drive.z + tz * 1.2;
    hit.x = x; hit.z = z; resolveCircle(hit, PLAY.player.radius, dyn);
    if (!hit.hit && inWalk(x, z)) { px = x; pz = z; break; }
  }
  world.add(c.root); c.root.rotation.set(0, 0, 0);
  player.onFoot = true; drive.active = false; drive.index = -1;
  player.x = px; player.z = pz; player.y = groundY(px, pz); player.yaw = drive.yaw; player.vx = player.vz = 0; player.speed = 0;
  c.root.position.set(px, player.y, pz); c.root.rotation.y = player.yaw;
  refreshShadows();
  resetFollowCam(player.x, player.y, player.z, PLAY.cam.foot);
  return true;
}

// ---- chase camera ----
const chase: CamParams = { dist: D.cam.dist, distPortrait: D.cam.distPortrait, pitch: D.cam.pitch, pivotH: D.cam.pivotH, fov: D.cam.fov, fovPortrait: D.cam.fovPortrait };
export function chaseParams(speed: number): CamParams {
  const k = D.cam.fovGain * Math.min(1, Math.abs(speed) / D.cam.vRef);
  chase.fov = D.cam.fov + k; chase.fovPortrait = D.cam.fovPortrait + k; return chase;
}
// before updateFollowCam: after 1.5 s without a look drag the camera eases behind the heading (not when reversing)
function chaseYaw(dt: number) {
  if (input.lookDX || input.lookDY) drive.noLook = 0; else drive.noLook += dt;
  if (drive.noLook > D.cam.idle && drive.v > 1) cam.yaw = wrapAngle(cam.yaw + wrapAngle(drive.yaw - cam.yaw) * (1 - Math.exp(-D.cam.ease * dt)));
}

// ---- the physics ----
export function updateDrive(dt: number, enabled: boolean, dyn?: Dyn[]) {
  if (!drive.active) return;
  const g = drive.group!, body = drive.body!;
  const thr = enabled ? input.throttle : 0, brk = enabled ? input.brake : 0, str = enabled ? input.steer : 0;
  const sand = isSand(drive.x); drive.sand = sand;
  const v0 = drive.v;
  // speed along the heading
  let v = drive.v;
  if (thr > 0) v += (D.thrust * (sand ? D.sandMul : 1) * thr - D.drag * v) * dt; else v -= D.drag * v * dt;
  if (thr === 0 && brk === 0) { const f = D.friction * dt; v = Math.abs(v) <= f ? 0 : v - Math.sign(v) * f; }
  if (brk > 0) { if (v > 0.3) v = Math.max(0, v - D.brake * dt); else v = Math.max(-D.reverseMax, v - D.reverseAccel * dt); }
  drive.v = v;
  // steering
  const rate = str !== 0 ? D.steerRate : D.steerReturn, want = str !== 0 ? Math.sign(str) * Math.min(1, Math.abs(str)) : 0;
  const ds = want - drive.steer; drive.steer += Math.max(-rate * dt, Math.min(rate * dt, ds));
  drive.delta = drive.steer * D.maxSteer / (1 + (v / D.steerSpeed) ** 2);          // + = right
  drive.yawRate = -v / D.wheelBase * Math.tan(drive.delta);                          // + = left (yaw grows toward +x, which is a left turn when facing south)
  drive.yaw = wrapAngle(drive.yaw + drive.yawRate * dt);
  // move the centre, then push both collision circles out of anything solid
  let fx = Math.sin(drive.yaw), fz = Math.cos(drive.yaw);
  const nx = drive.x + fx * drive.v * dt, nz = drive.z + fz * drive.v * dt;
  tmp.x = drive.x; tmp.z = drive.z; moveInWorld(tmp, nx, nz, WEST_LIMIT_VEHICLE);
  if (Math.hypot(tmp.x - nx, tmp.z - nz) > 1e-4) drive.v *= Math.exp(-8 * dt);       // the edge of the world (the sea): slow to a stop
  drive.x = tmp.x; drive.z = tmp.z;
  let nudge = 0, impact = 0;
  for (const s of [1, -1]) {
    hit.x = drive.x + s * D.offset * fx; hit.z = drive.z + s * D.offset * fz;
    const ox = hit.x, oz = hit.z;
    resolveCircle(hit, D.radius, dyn, true);                                         // an auto: also stopped by the vehicle-only boxes (shopfronts)
    if (!hit.hit) continue;
    drive.x += hit.x - ox; drive.z += hit.z - oz;                                    // always pushed out, so it cannot get stuck
    const un = drive.v * (fx * hit.nx + fz * hit.nz);                                // speed into the surface (negative = into it)
    if (un < 0) {
      const ux = fx * drive.v - D.bounce * un * hit.nx, uz = fz * drive.v - D.bounce * un * hit.nz;   // reflect the normal part, keep the sliding part
      impact = Math.max(impact, -un);
      drive.v = (ux * fx + uz * fz) * (1 - (1 - D.keep) * Math.min(1, -un / 3));
      nudge += D.nudge * hit.depth * Math.sign(s * (hit.nx * fz - hit.nz * fx));     // the nose turns away from the wall
    }
  }
  if (nudge) { drive.yaw = wrapAngle(drive.yaw + nudge); }
  fx = Math.sin(drive.yaw); fz = Math.cos(drive.yaw);
  drive.impact = impact;
  if (impact > D.bumpSpeed && performance.now() - drive.lastBump > 200) { drive.lastBump = performance.now(); bump(); cam.shake = D.shake; }
  // height and the visible auto
  drive.y += (groundY(drive.x, drive.z) - drive.y) * (1 - Math.exp(-12 * dt));
  const accel = (drive.v - v0) / Math.max(dt, 1e-4), k = 1 - Math.exp(-D.bodyEase * dt);
  drive.roll += (Math.max(-D.rollMax, Math.min(D.rollMax, drive.v * drive.yawRate * D.rollK)) - drive.roll) * k;       // leans out of the turn
  drive.pitch += (Math.max(-D.pitchMax, Math.min(D.pitchMax, -accel * D.pitchK)) - drive.pitch) * k;
  g.position.set(drive.x, drive.y, drive.z); g.rotation.y = drive.yaw;
  body.rotation.set(drive.pitch, 0, drive.roll);
  const spin = drive.v * dt / D.wheelR;
  for (const n of ['wheelF', 'wheelL', 'wheelR']) g.getObjectByName(n)!.rotation.x += spin;
  g.getObjectByName('wheelF')!.rotation.y = -drive.delta; g.getObjectByName('fork')!.rotation.y = -drive.delta;
  setBrakeLight(brk > 0);
  setBlob(drive.blob, drive.x, drive.z, D.blob);
  // horn and engine
  horn(enabled && input.horn, 'auto'); engine(true, drive.v);
  // the player is the auto, as far as the rest of the game goes
  player.x = drive.x; player.z = drive.z; player.y = drive.y; player.yaw = drive.yaw; player.speed = Math.abs(drive.v);
  chaseYaw(dt);
}

// ---- seated pose: rotate thighs, shins and arms about the character's right axis, after the mixer has written the idle pose ----
const _ax = new THREE.Vector3(1, 0, 0), _pq = new THREE.Quaternion(), _rq = new THREE.Quaternion(), _dq = new THREE.Quaternion();
function bend(b: THREE.Object3D | undefined, ang: number) {
  if (!b || !b.parent) return;
  player.char!.root.getWorldQuaternion(_rq); const axis = _ax.set(1, 0, 0).applyQuaternion(_rq);
  b.parent.getWorldQuaternion(_pq);
  _dq.setFromAxisAngle(axis, ang);
  b.quaternion.premultiply(_dq.premultiply(_pq.clone().invert()).multiply(_pq).clone());   // local' = pq^-1 * delta * pq * local
  b.updateWorldMatrix(false, true);
}
export function applySeatPose() {
  if (!drive.active || !player.char) return;
  const c = player.char, P = D.pose;
  for (const s of ['L', 'R']) {
    bend(c.bone('UpperLeg' + s), P.thigh); bend(c.bone('LowerLeg' + s), P.shin);
    bend(c.bone('UpperArm' + s), P.arm); bend(c.bone('LowerArm' + s), P.forearm);
  }
}
