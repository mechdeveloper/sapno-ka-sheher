import * as THREE from 'three';
import { renderer, scene, camera, controls, updateControls, mountCanvas, render, onResize, perfMode } from './renderer';
import { mountUI } from './ui';
import { TIME_KEYS, TIME_LABEL, TimeKey, VIEWS, ViewKey } from './config';
import { loadAll, MANIFEST, sizeTable } from './assets';
import { buildRoads, buildGround } from './roads';
import { buildBlocks } from './blocks';
import { buildProps } from './props';
import { buildVehicles } from './vehicles';
import { buildJuhu, updateJuhu } from './juhu';
import { buildBackdrop } from './backdrop';
import { buildGlow } from './glow';
import { buildColliderDebug, colliderCount } from './collide';
import { buildBlobs } from './blobs';
import { loadCharacters, buildCharacterLineup, updateCharacterTest } from './characters';
import { setTime, refreshShadows, cycleTime, updateLighting, getTime } from './timeOfDay';

const q = new URLSearchParams(location.search);
const TEST = q.get('test') === '1';

mountCanvas(); onResize();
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
const ready = (async () => {
  await Promise.all([loadAll(MANIFEST), loadCharacters()]);
  if (TEST) console.log('MODEL SIZES ' + JSON.stringify(sizeTable()));
  buildGround(world); buildRoads(world);
  await buildBlocks(world);
  buildProps(world);
  buildVehicles(world);
  buildJuhu(world); buildBackdrop(world);
  if (TEST && q.get('chars') === '1') buildCharacterLineup(world, -30, -3.8);   // test only: 10 characters in a row
  buildBlobs(world);
  if (TEST && q.get('debug') === 'colliders') buildColliderDebug(world);
  buildGlow(world);   // last: every module has registered its pools and bulbs by now
  refreshShadows();
})();
const ui = mountUI({ onTime: cycleTime, onView: () => setView(view === 'street' ? 'beach' : 'street') }, TIME_LABEL[startTime], VIEWS[view].label);
ready.then(() => ui.hideLoading());

const frames: number[] = []; let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); frames.push(now - last); last = now; if (frames.length > 120) frames.shift();
  updateCharacterTest(dt); updateControls(); updateLighting(); updateJuhu(now / 1000); render();
});

if (TEST) {
  (window as any).v2 = {
    ready, colliders: colliderCount,
    setTime: (k: TimeKey) => { setTime(k); ui.setTimeLabel(TIME_LABEL[k]); }, getTime, setView: (k: ViewKey) => ui.setViewLabel(setView(k)),
    // draw calls and triangles of ONE scene render (the composer's post passes would hide them); shadow map not redrawn
    info: () => {
      renderer.info.reset(); renderer.render(scene, camera);
      const calls = renderer.info.render.calls, triangles = renderer.info.render.triangles;
      const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      return { calls, triangles, avgFrameMs: frames.reduce((a, b) => a + b, 0) / Math.max(1, frames.length), perfMode, gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown' };
    },
  };
}
