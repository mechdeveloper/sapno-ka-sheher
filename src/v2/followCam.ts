import * as THREE from 'three';
import { camera } from './renderer';
import { PLAY } from './config';
import { input, takeLook } from './input';
import { segmentCam, clearCam, groundY } from './collide';

// Third-person camera: orbits a pivot above the target. Drag rotates it, tall buildings pull it in. Used on foot
// and (with other numbers, set by drive.ts) in the auto.
export interface CamParams { dist: number; distPortrait: number; pitch: number; pivotH: number; fov: number; fovPortrait: number; }
export const cam = { yaw: PLAY.player.spawnYaw, pitch: PLAY.cam.foot.pitch, curDist: PLAY.cam.foot.dist, pivot: new THREE.Vector3(), fresh: true, shake: 0, pushX: 0, pushZ: 0,
  idle: 99,          // seconds since the player last dragged the camera
  following: false,  // true while the camera is swinging behind the character this frame
  frameOff: 0,       // walking frame = cam.yaw + frameOff. Non-zero only while pulling back (see below), so the swing does not turn the walk round
};
const _want = new THREE.Vector3(), _look = new THREE.Vector3(), _push = { x: 0, z: 0 };
const C = PLAY.cam;

export function resetFollowCam(x: number, y: number, z: number, params: CamParams) { cam.pivot.set(x, y + params.pivotH, z); cam.fresh = true; cam.pitch = params.pitch; cam.idle = 99; cam.following = false; cam.frameOff = 0; }

// target: where to look at (feet position). lookEnabled false = ignore drags.
// heading (on foot only): the character's facing direction and speed. While it moves, the camera yaw eases toward that heading
// (GTA style), but not while the player drags the camera, nor for C.auto.idle seconds after the last drag, nor when standing still.
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export function updateFollowCam(dt: number, tx: number, ty: number, tz: number, params: CamParams, lookEnabled = true, heading?: { yaw: number; speed: number }) {
  const look = takeLook(), sens = input.lookSens;   // set by whoever is dragging (mouse or touch)
  if (lookEnabled) {
    cam.yaw -= look.dx * sens;
    cam.pitch = Math.max(C.pitchMin, Math.min(C.pitchMax, cam.pitch + look.dy * sens));
    if (look.dx || look.dy || input.looking) cam.idle = 0; else cam.idle += dt;
  }
  cam.following = false;
  const mag = Math.hypot(input.moveX, input.moveY);
  if (!heading || !lookEnabled || mag < 0.1) cam.frameOff = 0;   // standing still (or driving, debug camera): walk relative to the camera
  else {
    const a = Math.abs(Math.atan2(input.moveX, input.moveY));    // input angle from forward: 0 forward, PI pulling back
    const back = a > C.auto.backFrom;
    let delta = 0;
    if (cam.idle > C.auto.idle && heading.speed > C.auto.minSpeed) {
      // follow strength: full going forward, gentle sideways (a wide circle), full again when pulling back
      const w = a <= Math.PI / 2 ? 1 - (1 - C.auto.side) * a / (Math.PI / 2)
        : a < C.auto.backFrom ? C.auto.side : C.auto.side + (1 - C.auto.side) * Math.min(1, (a - C.auto.backFrom) / (C.auto.backFull - C.auto.backFrom));
      const cap = C.auto.maxRate * dt;
      delta = Math.max(-cap, Math.min(cap, wrap(heading.yaw - cam.yaw) * (1 - Math.exp(-C.auto.rate * dt)) * w));
      cam.yaw = wrap(cam.yaw + delta); cam.following = true;
    }
    if (back) cam.frameOff = wrap(cam.frameOff - delta);         // pulling back: the walk keeps the frame it started in, or it would circle for ever
    else { const r = C.auto.releaseMax * dt; cam.frameOff -= Math.max(-r, Math.min(r, cam.frameOff * (1 - Math.exp(-C.auto.release * dt)))); }
  }
  const portrait = camera.aspect < 0.8;
  const dist = portrait ? params.distPortrait : params.dist, fov = portrait ? params.fovPortrait : params.fov;
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  _want.set(tx, ty + params.pivotH, tz);
  const fresh = cam.fresh;
  if (fresh) { cam.pivot.copy(_want); cam.fresh = false; cam.curDist = dist; }
  else cam.pivot.lerp(_want, 1 - Math.exp(-C.follow * dt));
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
  // 1. the wanted spot behind the target. Awnings, signs and room ceilings are camera blockers: if the spot is within C.clear of
  //    one (at its height), lean the camera sideways, away from it (toward the road centre when driving along the kerb). Eased.
  const wx = cam.pivot.x - fx * dist * cp, wy = cam.pivot.y + dist * sp, wz = cam.pivot.z - fz * dist * cp;
  clearCam(wx, wy, wz, cam.pivot.x, cam.pivot.y, cam.pivot.z, C.clear, C.clearY, _push);
  const kx = 1 - Math.exp(-(Math.abs(_push.x) > Math.abs(cam.pushX) ? C.leanIn : C.leanOut) * dt), kz = 1 - Math.exp(-(Math.abs(_push.z) > Math.abs(cam.pushZ) ? C.leanIn : C.leanOut) * dt);
  if (fresh) { cam.pushX = _push.x; cam.pushZ = _push.z; } else { cam.pushX += (_push.x - cam.pushX) * kx; cam.pushZ += (_push.z - cam.pushZ) * kz; }
  const tx2 = wx + cam.pushX, tz2 = wz + cam.pushZ;
  // 2. how far along the line from the pivot to that spot before it meets a tall building, an awning, a sign or a ceiling?
  const lx = tx2 - cam.pivot.x, ly = wy - cam.pivot.y, lz = tz2 - cam.pivot.z, len = Math.hypot(lx, ly, lz);
  const t = segmentCam(cam.pivot.x, cam.pivot.y, cam.pivot.z, tx2, wy, tz2, C.wallPad);
  const allowed = t < 1 ? Math.max(C.minDist, t * len - C.wallPad) : len;
  cam.curDist = fresh ? len : allowed < cam.curDist ? allowed : Math.min(allowed, cam.curDist + C.easeOut * dt);
  const k = len > 1e-6 ? Math.min(1, cam.curDist / len) : 1;
  let cx = cam.pivot.x + lx * k, cy = cam.pivot.y + ly * k, cz = cam.pivot.z + lz * k;
  if (cam.shake > 0) { cam.shake = Math.max(0, cam.shake - dt); const a = cam.shake * 0.5; cx += (Math.random() - 0.5) * a; cy += (Math.random() - 0.5) * a; }
  cy = Math.max(cy, groundY(cx, cz) + 0.4);
  camera.position.set(cx, cy, cz);
  // look partly along the lean too, so leaning away from the shops does not also turn the view toward them
  _look.copy(cam.pivot); _look.x += cam.pushX * C.leanLook; _look.z += cam.pushZ * C.leanLook; camera.lookAt(_look);
}
