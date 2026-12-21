import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const q = new URLSearchParams(location.search);
export const perfMode: boolean = q.get('perf') === '1' ? true
  : q.get('perf') === '0' ? false
  : (innerWidth < 700 || (navigator.hardwareConcurrency || 8) <= 4);
export const pixelCap = perfMode ? 1.5 : 2;

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, pixelCap));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.domElement.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;height:100dvh;display:block';

export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, 700);
export const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.screenSpacePanning = false;
controls.minDistance = 4; controls.maxDistance = 260; controls.maxPolarAngle = 1.5;
const TMIN = new THREE.Vector3(-240, 0, -70), TMAX = new THREE.Vector3(70, 30, 70);
export function updateControls() { controls.update(); controls.target.clamp(TMIN, TMAX); }
// the orbit camera is the debug view; in play the follow camera drives the camera
export function setOrbitEnabled(on: boolean) { controls.enabled = on; }

export let composer: EffectComposer | null = null;
export let bloom: UnrealBloomPass | null = null;
if (!perfMode) {
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.15, 0.4, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
}

export function mountCanvas() { document.body.prepend(renderer.domElement); }

export function render() {
  if (composer) composer.render(); else renderer.render(scene, camera);
}

export function onResize() {
  const vv = window.visualViewport, el = renderer.domElement;
  const w = Math.round(el.clientWidth || vv?.width || innerWidth), h = Math.round(el.clientHeight || vv?.height || innerHeight);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  const pr = Math.min(devicePixelRatio, pixelCap);
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  if (composer) { composer.setPixelRatio(pr); composer.setSize(w, h); }
  if (bloom) bloom.resolution.set(w, h);
}
addEventListener('resize', onResize);
window.visualViewport?.addEventListener('resize', onResize);
