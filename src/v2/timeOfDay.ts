import * as THREE from 'three';
import { renderer, scene, camera, controls, bloom, perfMode } from './renderer';
import { PRESETS, TIME_KEYS, TIME_LABEL, TimeKey, Preset } from './config';
import { setSky, updateSky } from './sky';

export const hemi = new THREE.HemisphereLight(0xffffff, 0x9a8468, 1); scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.castShadow = true; scene.add(sun, sun.target);
const HALF = perfMode ? 30 : 45, MAP = perfMode ? 1024 : 2048;
sun.shadow.mapSize.set(MAP, MAP);
Object.assign(sun.shadow.camera, { left: -HALF, right: HALF, top: HALF, bottom: -HALF, near: 1, far: 260 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
scene.fog = new THREE.FogExp2(0xcfe0e8, 0.0035);

// Other modules register what they own; they get the preset on every change.
const listeners: ((p: Preset, k: TimeKey) => void)[] = [];
export const onTimeChange = (fn: (p: Preset, k: TimeKey) => void) => { listeners.push(fn); if (current) fn(PRESETS[current], current); };

let current: TimeKey | null = null;
const dir = new THREE.Vector3();
export const getTime = () => current!;

export function setTime(k: TimeKey) {
  const p = PRESETS[k]; current = k;
  dir.set(...p.sunDir).normalize();
  (scene.fog as THREE.FogExp2).color.set(p.fog); (scene.fog as THREE.FogExp2).density = p.fogDensity;
  scene.background = new THREE.Color(p.fog);
  hemi.color.set(p.hemiSky); hemi.groundColor.set(p.hemiGround); hemi.intensity = p.hemiI;
  sun.color.set(p.sun); sun.intensity = p.sunI;
  renderer.toneMappingExposure = p.exposure;
  if (bloom) bloom.strength = p.bloom;
  setSky(p.skyTop, p.skyHorizon, dir, p.sunDisc, p.stars, p.sun, perfMode ? 200 : 400);
  lastKey = ''; // force a shadow refresh
  listeners.forEach(fn => fn(p, k));
}
export function cycleTime(): string {
  setTime(TIME_KEYS[(TIME_KEYS.indexOf(current!) + 1) % TIME_KEYS.length]); return TIME_LABEL[current!];
}

// Shadows only near the camera: re-render the shadow map only when the snapped target moves.
let lastKey = '';
// focus: what the shadow map is centred on (the player or the auto in play, the orbit target in debug)
export function updateLighting(focus: THREE.Vector3 = controls.target) {
  updateSky();
  const g = perfMode ? 8 : 4, x = Math.round(focus.x / g) * g, z = Math.round(focus.z / g) * g, key = x + ',' + z;
  if (key !== lastKey) {
    lastKey = key;
    sun.target.position.set(x, 0, z); sun.target.updateMatrixWorld();
    sun.position.set(x + dir.x * 120, dir.y * 120, z + dir.z * 120);
    renderer.shadowMap.needsUpdate = true;
  }
}
// Call after the scene geometry changes (assets finish loading).
export const refreshShadows = () => { lastKey = ''; };
