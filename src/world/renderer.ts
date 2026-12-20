import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { G } from './ctx';

export const R = new THREE.WebGLRenderer({ antialias: true });
R.setPixelRatio(Math.min(devicePixelRatio, 1.75)); R.setSize(innerWidth, innerHeight);
R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.1;
export const S = new THREE.Scene(); S.background = new THREE.Color(0x141a3d); S.fog = new THREE.FogExp2(0x141a3d, 0.02);
export const C = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 160);
export const hemi = new THREE.HemisphereLight(0x7d8fe0, 0x2a1a20, 0.75); S.add(hemi);
export const dl = new THREE.DirectionalLight(0x9fb2ff, 0.55); dl.position.set(-10, 20, 8); S.add(dl);
S.add(G);

export let comp: EffectComposer;
export let bloom: UnrealBloomPass;

export function mountCanvas() { document.body.prepend(R.domElement); }

export function createComposer() {
  comp = new EffectComposer(R); comp.addPass(new RenderPass(S, C));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .7, .5, .85);
  comp.addPass(bloom); comp.addPass(new OutputPass());
}

export function onResize() {
  C.aspect = innerWidth / innerHeight; C.updateProjectionMatrix();
  R.setSize(innerWidth, innerHeight); comp.setSize(innerWidth, innerHeight);
}
