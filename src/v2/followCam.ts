import * as THREE from 'three';
import { camera } from './renderer';
import { PLAY } from './config';
import { input, takeLook } from './input';
import { segmentTall, groundY } from './collide';

// Third-person camera: orbits a pivot above the target. Drag rotates it, tall buildings pull it in. Used on foot
// and (with other numbers, set by drive.ts) in the auto.
export interface CamParams { dist: number; distPortrait: number; pitch: number; pivotH: number; fov: number; fovPortrait: number; }
export const cam = { yaw: PLAY.player.spawnYaw, pitch: PLAY.cam.foot.pitch, curDist: PLAY.cam.foot.dist, pivot: new THREE.Vector3(), fresh: true, shake: 0 };
const _want = new THREE.Vector3(), _look = new THREE.Vector3();
const C = PLAY.cam;

export function resetFollowCam(x: number, y: number, z: number, params: CamParams) { cam.pivot.set(x, y + params.pivotH, z); cam.fresh = true; cam.pitch = params.pitch; }

// target: where to look at (feet position). lookEnabled false = ignore drags.
export function updateFollowCam(dt: number, tx: number, ty: number, tz: number, params: CamParams, lookEnabled = true) {
  const look = takeLook(), sens = input.lookSens;   // set by whoever is dragging (mouse or touch)
  if (lookEnabled) {
    cam.yaw -= look.dx * sens;
    cam.pitch = Math.max(C.pitchMin, Math.min(C.pitchMax, cam.pitch + look.dy * sens));
  }
  const portrait = camera.aspect < 0.8;
  const dist = portrait ? params.distPortrait : params.dist, fov = portrait ? params.fovPortrait : params.fov;
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  _want.set(tx, ty + params.pivotH, tz);
  if (cam.fresh) { cam.pivot.copy(_want); cam.fresh = false; cam.curDist = dist; }
  else cam.pivot.lerp(_want, 1 - Math.exp(-C.follow * dt));
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
  // how far can the camera go back before it meets a tall building?
  const bx = cam.pivot.x - fx * dist * cp, bz = cam.pivot.z - fz * dist * cp;
  const t = segmentTall(cam.pivot.x, cam.pivot.z, bx, bz, C.wallPad);
  const allowed = t < 1 ? Math.max(C.minDist, t * dist - C.wallPad) : dist;
  cam.curDist = allowed < cam.curDist ? allowed : Math.min(allowed, cam.curDist + C.easeOut * dt);
  const d = cam.curDist;
  let cx = cam.pivot.x - fx * d * cp, cy = cam.pivot.y + d * sp, cz = cam.pivot.z - fz * d * cp;
  if (cam.shake > 0) { cam.shake = Math.max(0, cam.shake - dt); const a = cam.shake * 0.5; cx += (Math.random() - 0.5) * a; cy += (Math.random() - 0.5) * a; }
  cy = Math.max(cy, groundY(cx, cz) + 0.4);
  camera.position.set(cx, cy, cz);
  _look.copy(cam.pivot); camera.lookAt(_look);
}
