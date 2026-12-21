import * as THREE from 'three';
import { renderer, scene, camera, controls, updateControls, mountCanvas, render, onResize, perfMode } from './renderer';
import { mountUI } from './ui';
import { TIME_KEYS, TIME_LABEL, TimeKey } from './config';
import { setTime, cycleTime, updateLighting, getTime } from './timeOfDay';

const q = new URLSearchParams(location.search);
const TEST = q.get('test') === '1';

mountCanvas(); onResize();
camera.position.set(30, 14, 34); controls.target.set(0, 3, 0);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshStandardMaterial({ color: 0x8a8478 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const cube = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), new THREE.MeshStandardMaterial({ color: 0xd98b6b }));
cube.position.y = 2; cube.castShadow = true; scene.add(cube);
const startTime = (TIME_KEYS.includes(q.get('time') as TimeKey) ? q.get('time') : 'day') as TimeKey;
setTime(startTime);

const ui = mountUI({ onTime: cycleTime, onView: () => 'Street' }, TIME_LABEL[startTime], 'Street');
ui.hideLoading();

const frames: number[] = []; let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now(); frames.push(now - last); last = now; if (frames.length > 120) frames.shift();
  updateControls(); updateLighting(); render();
});

if (TEST) {
  (window as any).v2 = {
    ready: Promise.resolve(),
    setTime: (k: TimeKey) => { setTime(k); ui.setTimeLabel(TIME_LABEL[k]); }, getTime, setView() {},
    info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, avgFrameMs: frames.reduce((a, b) => a + b, 0) / Math.max(1, frames.length), perfMode }),
  };
}
