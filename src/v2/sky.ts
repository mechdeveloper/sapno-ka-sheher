import * as THREE from 'three';
import { scene, camera } from './renderer';

const group = new THREE.Group(); scene.add(group);

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() } },
  vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 horizon; varying vec3 vDir; void main(){ float h = pow(max(vDir.y, 0.0), 0.55); gl_FragColor = vec4(mix(horizon, top, h), 1.0); }',
});
const dome = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 12), skyMat);
dome.renderOrder = -10; dome.frustumCulled = false; group.add(dome);

function discTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!; const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,240,1)'); r.addColorStop(0.18, 'rgba(255,240,200,1)');
  r.addColorStop(0.3, 'rgba(255,200,140,0.5)'); r.addColorStop(1, 'rgba(255,160,90,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const disc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTexture(), fog: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
disc.scale.setScalar(45); group.add(disc);

const N = 400, pos = new Float32Array(N * 3);
let s = 12345; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < N; i++) {
  const a = rnd() * Math.PI * 2, y = 0.12 + rnd() * 0.88, r = Math.sqrt(1 - y * y);
  pos.set([Math.cos(a) * r * 550, y * 550, Math.sin(a) * r * 550], i * 3);
}
const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
export const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, depthWrite: false, transparent: true, opacity: 0.9 }));
stars.frustumCulled = false; group.add(stars);

export function setSky(top: number, horizon: number, sunDir: THREE.Vector3, discOn: boolean, starsOn: boolean, discColor: number, starCount: number) {
  skyMat.uniforms.top.value.set(top); skyMat.uniforms.horizon.value.set(horizon);
  disc.visible = discOn; disc.position.copy(sunDir).multiplyScalar(450); disc.material.color.set(discColor);
  stars.visible = starsOn; stars.geometry.setDrawRange(0, starCount);
}
export function updateSky() { group.position.copy(camera.position); }
