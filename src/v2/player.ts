import * as THREE from 'three';
import { PLAY, SEED, rng } from './config';
import { input } from './input';
import { makeCharacter, makeOutfit, isFemale, Character, CharKey } from './characters';
import { moveInWorld, resolveCircle, newHit, groundY, Dyn } from './collide';
import { allocBlob, setBlob } from './blobs';

// The player on foot. Position is the point between the feet (x, z on the ground, y the ground height).
export const player = {
  x: PLAY.player.spawn[0], z: PLAY.player.spawn[1], y: 0.2, yaw: PLAY.player.spawnYaw,
  vx: 0, vz: 0, speed: 0,
  onFoot: true,
  char: null as Character | null, blob: -1,
};
const hit = newHit(), P = PLAY.player;
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function createPlayer(parent: THREE.Object3D, key?: CharKey) {
  const k: CharKey = key ?? (new URLSearchParams(location.search).get('char') === 'f' ? 'women-casual' : 'men-casual');
  player.char = makeCharacter(k, makeOutfit(rng(SEED + 1), isFemale(k)));
  player.char.root.name = 'player'; parent.add(player.char.root);
  player.blob = allocBlob();
  player.y = groundY(player.x, player.z);
  placeVisual();
}
function placeVisual() {
  const c = player.char!; c.root.position.set(player.x, player.y, player.z); c.root.rotation.y = player.yaw;
}

// camYaw: the direction the camera looks (forward = (sin yaw, cos yaw)). enabled false = ignore input (debug camera).
// following: the camera is swinging behind the character this frame (followCam.ts). The input is then read against the camera
// frame of the moment the input last changed (frameYaw), not the swinging camera, or walking backward would keep turning the
// character round as the camera comes round. A fresh frame is taken when the input stops, when the camera is not swinging, or
// when the input direction changes by more than PLAY.cam.auto.relatch.
let frameYaw = 0, frameAng = 0, framed = false;
export function updatePlayer(dt: number, camYaw: number, enabled: boolean, dyn?: Dyn[], following = false) {
  const c = player.char; if (!c) return;
  if (player.onFoot) {
    let mx = enabled ? input.moveX : 0, my = enabled ? input.moveY : 0;
    const mag = Math.hypot(mx, my);
    if (mag > 1) { mx /= mag; my /= mag; }
    if (mag < 0.1) framed = false;
    else {
      const a = Math.atan2(mx, my);                            // 0 = forward, + = right
      if (!framed || !following || Math.abs(wrapAngle(a - frameAng)) > PLAY.cam.auto.relatch) { frameYaw = camYaw; frameAng = a; framed = true; }
    }
    const frame = framed ? frameYaw : camYaw;
    const fx = Math.sin(frame), fz = Math.cos(frame);          // forward on the ground, in that frame
    const dx = fx * my + -fz * mx, dz = fz * my + fx * mx;     // right = (-fz, fx)
    const m = Math.hypot(dx, dz);
    const top = (enabled && input.run) ? P.run : P.walk * Math.min(1, mag);   // stick pushed fully (hud.ts sets input.run) also runs
    const tvx = m > 1e-4 ? dx / m * top : 0, tvz = m > 1e-4 ? dz / m * top : 0;
    const k = 1 - Math.exp(-P.accel * dt);
    player.vx += (tvx - player.vx) * k; player.vz += (tvz - player.vz) * k;
    moveInWorld(player, player.x + player.vx * dt, player.z + player.vz * dt);
    hit.x = player.x; hit.z = player.z; resolveCircle(hit, P.radius, dyn);
    player.x = hit.x; player.z = hit.z;
    if (hit.hit) { const d = player.vx * hit.nx + player.vz * hit.nz; if (d < 0) { player.vx -= d * hit.nx; player.vz -= d * hit.nz; } }
    player.speed = Math.hypot(player.vx, player.vz);
    if (player.speed > 0.3) {
      const diff = wrapAngle(Math.atan2(player.vx, player.vz) - player.yaw), cap = P.turn * dt;
      player.yaw = wrapAngle(player.yaw + Math.max(-cap, Math.min(cap, diff * (1 - Math.exp(-P.turnEase * dt)))));
    }
    player.y += (groundY(player.x, player.z) - player.y) * (1 - Math.exp(-12 * dt));
    // animation
    const s = player.speed;
    c.locomote(s, dt);
    placeVisual();
    setBlob(player.blob, player.x, player.z, P.blob);
  } else c.locomote(0, dt);   // seated in the auto: idle, drive.ts bends the legs and arms afterwards
  c.update(dt);
}
