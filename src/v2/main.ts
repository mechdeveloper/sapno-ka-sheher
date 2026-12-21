import * as THREE from 'three';
import { renderer, scene, camera, controls, updateControls, setOrbitEnabled, mountCanvas, render, onResize, perfMode } from './renderer';
import { mountUI } from './ui';
import { TIME_KEYS, TIME_LABEL, TimeKey, VIEWS, ViewKey, PLAY, placeAt } from './config';
import { loadAll, MANIFEST, sizeTable } from './assets';
import { buildRoads, buildGround } from './roads';
import { buildBlocks } from './blocks';
import { buildProps } from './props';
import { buildVehicles } from './vehicles';
import { loadRickshaw } from './rickshaw';
import { buildJuhu, updateJuhu } from './juhu';
import { buildBackdrop } from './backdrop';
import { buildGlow } from './glow';
import { buildColliderDebug, colliderCount, groundY, camBoxes, pointSolid, allColliders } from './collide';
import { buildBlobs } from './blobs';
import { loadCharacters, buildCharacterLineup, updateCharacterTest } from './characters';
import { input, updateInput, takeEdge, pushEdge, holdKeys, takeLook } from './input';
import { mountHud, updateHud, setHudMode, setDriveUI, setOutEnabled, setHint, setActionButton, startHelp, setHelpMode, setRunBadge, showCard, gameReady, touchEnabled } from './hud';
import { initAudio, updateAudio, audioState } from './audio';
import { drive, initDrive, findNearAuto, getIn, getOut, canGetOut, updateDrive, applySeatPose, chaseParams } from './drive';
import { parkedAutos } from './vehicles';
import { diag, reportError } from './diag';
import { mountTouchDebug } from './touchdebug';
import { player, createPlayer, updatePlayer } from './player';
import { cam, updateFollowCam, resetFollowCam } from './followCam';
import { mountStatus, updateStatus, hudText } from './status';
import { mountMinimap, buildMinimapLayer, updateMinimap, toggleMap, mapOpen, setMapProbe, mapProbeData, mapStats } from './minimap';
import { initTraffic, updateTraffic, trafficBumped, trafficDyn, traffic, trafficStats, resetTraffic, simulate, Watch } from './traffic';
import { setTime, refreshShadows, cycleTime, updateLighting, getTime } from './timeOfDay';

const q = new URLSearchParams(location.search);
const TEST = q.get('test') === '1';

mountCanvas(); onResize(); initAudio();
let view: ViewKey = (q.get('view') === 'beach' ? 'beach' : 'street');
function setView(k: ViewKey) {
  view = k; const v = VIEWS[k];
  camera.position.set(...v.pos); controls.target.set(...v.target);
  // portrait screens see a narrow slice: back the camera off along its view direction
  if (innerWidth / innerHeight < 0.8) { const t = controls.target, d = camera.position.clone().sub(t); camera.position.copy(t).addScaledVector(d, k === 'beach' ? 1.9 : 1.6); camera.position.y += k === 'beach' ? 6 : 3; }
  controls.update(); return v.label;
}
setView(view);
const startTime = (TIME_KEYS.includes(q.get('time') as TimeKey) ? q.get('time') : 'day') as TimeKey;
setTime(startTime);

const world = new THREE.Group(); scene.add(world);
const camParam = q.get('cam'); // test only: cam=x,y,z,tx,ty,tz
if (TEST && camParam) { const v = camParam.split(',').map(Number); camera.position.set(v[0], v[1], v[2]); controls.target.set(v[3], v[4], v[5]); }

// ---- camera mode: play (follow camera) or debug (the Evening 1 orbit camera and its two views) ----
type Mode = 'play' | 'debug';
let mode: Mode = (q.has('view') || q.has('cam') || q.has('debug')) ? 'debug' : 'play';
const CAM_LABEL: Record<Mode, string> = { play: 'Play', debug: 'Debug' };
const focus = new THREE.Vector3();
function setMode(m: Mode) {
  mode = m; setOrbitEnabled(m === 'debug'); takeLook();
  if (m === 'debug') { controls.target.set(player.x, 1, player.z); controls.update(); }
  else resetFollowCam(player.x, player.y, player.z, drive.active ? chaseParams(drive.v) : PLAY.cam.foot);
  ui.setCamLabel(CAM_LABEL[m]); ui.showViewButton(m === 'debug'); setHudMode(m === 'play');
  return CAM_LABEL[m];
}

const ready = (async () => {
  await Promise.all([loadAll(MANIFEST), loadCharacters(), loadRickshaw()]);
  if (TEST) console.log('MODEL SIZES ' + JSON.stringify(sizeTable()));
  buildGround(world); buildRoads(world);
  await buildBlocks(world);
  buildProps(world);
  buildVehicles(world); buildMinimapLayer();
  buildJuhu(world); buildBackdrop(world);
  buildBlobs(world);
  createPlayer(world);
  initDrive(world);
  initTraffic(world, [...PLAY.traffic.mix[perfMode ? 'phone' : 'desktop']]);
  if (TEST && q.get('chars') === '1') buildCharacterLineup(world, -30, -3.8);   // test only: 10 characters in a row
  if (TEST && q.get('debug') === 'colliders') buildColliderDebug(world);
  buildGlow(world);   // last: every module has registered its pools and bulbs by now
  refreshShadows();
  resetFollowCam(player.x, player.y, player.z, PLAY.cam.foot);
})();
const ui = mountUI({ onTime: cycleTime, onView: () => setView(view === 'street' ? 'beach' : 'street'), onCam: () => setMode(mode === 'play' ? 'debug' : 'play') },
  TIME_LABEL[startTime], VIEWS[view].label, CAM_LABEL[mode]);
setOrbitEnabled(mode === 'debug'); ui.showViewButton(mode === 'debug');
mountHud(); mountStatus(); mountMinimap(); setHudMode(mode === 'play');
ready.then(() => { ui.hideLoading(); startHelp(); gameReady(); });

// what traffic has to give way to
const frustum = new THREE.Frustum(), viewMatrix = new THREE.Matrix4(), seen = new THREE.Sphere(new THREE.Vector3(), 3);
const onScreen = (x: number, z: number) => { seen.center.set(x, 1, z); return frustum.intersectsSphere(seen); };
function watch(): Watch {
  frustum.setFromProjectionMatrix(viewMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  return { foot: player.onFoot ? player : null, auto: drive.active ? drive : null, visible: onScreen, eye: player, sound: true };
}

// E / the "Get in" button: get into the nearest parked auto, or out of the one we drive (only when it is nearly stopped)
function toggleAuto() {
  if (mode !== 'play') return;
  if (drive.active) { if (getOut(world, trafficDyn)) { setDriveUI(false); setHelpMode('foot'); } return; }
  const a = findNearAuto(); if (a) { getIn(a); setDriveUI(true, () => pushEdge('interact')); setHelpMode('car'); }
}
let promptKey = '', nearCardShown = false;
function updatePrompt() {
  let key = '';
  if (mode !== 'play') key = 'none';
  else if (drive.active) key = canGetOut() ? 'out' : 'out-dim';
  else { drive.near = findNearAuto(); key = drive.near ? 'in' : 'none'; }
  if (key === promptKey) return;
  promptKey = key;
  if (key === 'none') { setHint(null); setActionButton(null); }
  else if (key === 'in') { setHint('E  Get in'); setActionButton('Get in', () => pushEdge('interact')); if (!nearCardShown && touchEnabled()) { nearCardShown = true; showCard('Tap Get in to drive', 4000); } }
  else { setHint('E  Get out', key === 'out-dim'); setOutEnabled(key === 'out'); }
}

let loaded = false; ready.then(() => { loaded = true; diag.loaded = true; });
diag.mode = mode;
if (q.get('touchdebug') === '1') mountTouchDebug();
const frames: number[] = []; let last = performance.now();
// three schedules the next frame only after this callback returns, so an exception would stop the game for good: catch it
function frame() {
  diag.frames++; diag.mode = mode;
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); frames.push(now - last); last = now; if (frames.length > 120) frames.shift();
  if (loaded) {
    updateInput(); updateHud();
    if (takeEdge('cam')) ui.setCamLabel(setMode(mode === 'play' ? 'debug' : 'play'));
    if (takeEdge('interact')) toggleAuto();
    if (takeEdge('map') && mode === 'play') toggleMap();
    const around = watch();
    updateTraffic(dt, around);
    updatePlayer(dt, cam.yaw, mode === 'play', trafficDyn, cam.frameOff); diag.playerUpdates++;
    updateDrive(dt, mode === 'play', trafficDyn); applySeatPose();
    if (drive.impact > 0.5) trafficBumped(around);
    updateCharacterTest(dt);
    if (mode === 'play') {
      if (drive.active) updateFollowCam(dt, drive.x, drive.y, drive.z, chaseParams(drive.v));
      else updateFollowCam(dt, player.x, player.y, player.z, PLAY.cam.foot, true, { yaw: player.yaw, speed: player.speed });
      focus.set(player.x, 0, player.z); updateLighting(focus);
    } else { updateControls(); updateLighting(); }
    updatePrompt(); updateAudio(); updateStatus(); if (mode === 'play') updateMinimap(dt);
    setRunBadge(mode === 'play' && player.onFoot && input.run && player.speed > 2.6);
  } else { updateControls(); updateLighting(); }
  updateJuhu(now / 1000); render();
}
renderer.setAnimationLoop(() => { try { frame(); } catch (err) { reportError(err); } });

if (TEST) {
  setMapProbe(true);
  (window as any).v2 = {
    toggleMap, hud: () => ({ ...hudText, big: mapOpen(), stats: mapStats(), probe: mapProbeData() }),
    ready, colliders: colliderCount,
    setTime: (k: TimeKey) => { setTime(k); ui.setTimeLabel(TIME_LABEL[k]); }, getTime, setView: (k: ViewKey) => ui.setViewLabel(setView(k)),
    setCam: (m: Mode) => { ui.setCamLabel(setMode(m)); },
    // the same input layer as the real keyboard: hold key codes for ms milliseconds
    keys: (codes: string[], ms: number) => holdKeys(codes, ms),
    walk: () => ({ x: input.moveX, y: input.moveY, run: input.run, lookSens: input.lookSens }),
    interact: () => pushEdge('interact'),   // same as pressing E
    tp: (x: number, z: number, yaw?: number) => {   // debug only: put the player somewhere for screenshots
      player.x = x; player.z = z; player.vx = player.vz = 0; player.y = groundY(x, z);
      if (yaw !== undefined) { player.yaw = yaw; cam.yaw = yaw; }
      if (drive.active) { drive.x = x; drive.z = z; drive.v = 0; if (yaw !== undefined) drive.yaw = yaw; }   // driving: the auto moves, not the (seated) player
      resetFollowCam(player.x, player.y, player.z, drive.active ? chaseParams(0) : PLAY.cam.foot);
    },
    camYaw: (y: number) => { cam.yaw = y; },
    state: () => ({ mode, onFoot: player.onFoot, pos: { x: +player.x.toFixed(2), z: +player.z.toFixed(2) }, yaw: +player.yaw.toFixed(2), speed: +player.speed.toFixed(2),
      place: placeAt(player.x).en, camYaw: +cam.yaw.toFixed(2), camDist: +cam.curDist.toFixed(2), camPos: camera.position.toArray().map(v => +v.toFixed(2)), peds: 0, traffic: traffic.length,
      driving: drive.active, near: !!drive.near, car: { x: +drive.x.toFixed(2), z: +drive.z.toFixed(2), yaw: +drive.yaw.toFixed(2), v: +drive.v.toFixed(2), steer: +drive.steer.toFixed(2), delta: +drive.delta.toFixed(3), roll: +drive.roll.toFixed(3), pitch: +drive.pitch.toFixed(3), sand: drive.sand, impact: +drive.impact.toFixed(2) }, audio: audioState() }),
    trafficList: () => traffic.map(c => ({ kind: c.kind, x: +c.box.x.toFixed(2), z: +c.box.z.toFixed(2), yaw: +Math.atan2(c.box.fx, c.box.fz).toFixed(2), v: +c.v.toFixed(2), blocker: c.blocker, waited: +c.waited.toFixed(1) })),
    trafficStats: () => ({ ...trafficStats }),
    // fresh traffic stepped `seconds` of game time at once. withPlayer false = out of the way, true = where they are now
    trafficSim: (seconds: number, n: 'desktop' | 'phone', withPlayer: boolean, seed?: number, dt?: number) => {
      resetTraffic([...PLAY.traffic.mix[n]], seed);
      const here = { x: player.x, z: player.z, vx: 0, vz: 0 };
      return simulate(seconds, { foot: withPlayer ? here : null, auto: null, visible: () => false, eye: withPlayer ? here : { x: 1e4, z: 1e4 }, sound: false }, dt);
    },
    colliderList: () => allColliders().map(c => ({ k: c.kind, x: +c.x.toFixed(2), z: +c.z.toFixed(2), hw: +c.hw.toFixed(2), hd: +c.hd.toFixed(2), r: +c.r.toFixed(2), tall: c.tall, who: c.who, on: c.active })),
    // read-only: is the camera inside a camera blocker (awning, sign, ceiling), and the smallest sideways gap to one at its height
    camInfo: () => {
      const p = camera.position; let inside = 0, gap = 1e9;
      for (const c of camBoxes()) {
        if (p.y < c.y0 || p.y > c.y1) continue;
        const g = Math.max(Math.abs(p.x - c.x) - c.hw, Math.abs(p.z - c.z) - c.hd); gap = Math.min(gap, g); if (g < 0) inside++;
      }
      return { inside, gap: gap > 1e8 ? null : +gap.toFixed(2), pos: camera.position.toArray().map(v => +v.toFixed(2)), dist: +cam.curDist.toFixed(2) };
    },
    // read-only: the four body corners and the nose tip of the driven auto (2.7 x 1.3 m), and whether each is inside a solid box a vehicle must not enter
    autoCorners: () => {
      const s = Math.sin(drive.yaw), c = Math.cos(drive.yaw);
      return ([[0.65, 1.35], [-0.65, 1.35], [0.65, -1.35], [-0.65, -1.35], [0, 1.35]] as [number, number][]).map(([lx, lz]) => {
        const x = drive.x + lx * c + lz * s, z = drive.z - lx * s + lz * c;
        return { x: +x.toFixed(2), z: +z.toFixed(2), solid: pointSolid(x, z, true) };
      });
    },
    autos: () => parkedAutos.map((a) => ({ x: +a.x.toFixed(2), z: +a.z.toFixed(2), yaw: +a.yaw.toFixed(2), parked: a.handle.active })),
    // draw calls and triangles of ONE scene render (the composer's post passes would hide them); shadow map not redrawn
    info: () => {
      renderer.info.reset(); renderer.render(scene, camera);
      const calls = renderer.info.render.calls, triangles = renderer.info.render.triangles;
      const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      return { calls, triangles, avgFrameMs: frames.reduce((a, b) => a + b, 0) / Math.max(1, frames.length), perfMode, gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown' };
    },
  };
}
