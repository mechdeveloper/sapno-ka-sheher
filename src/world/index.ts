import * as THREE from 'three';
import { W, still } from './ctx';
import { R, mountCanvas, createComposer, onResize, comp, C } from './renderer';
import { buildPlace } from './places';
import { createNpcs, createStalls, initLabels, updateNearNpcs, updateBubbles } from './npcs';
import { createCrowd, createIdle, createHero, updateCrowd } from './people';
import { createVehicles, createTrain, updateVehicles } from './vehicles';
import { createRain, updateRain } from './rain';
import { initInput, updateHero } from './input';
import { updateCamera } from './camera';
import { mountMini, drawMini } from './minimap';
import { mountCityMap, initCityMap } from './cityMap';
import { bus } from '../types/events';
import { setTimeOfDay } from './timeOfDay';
import { initRemote, updateRemotes, updateBubbles2 } from './remote';
import { installProbe } from './probe';
import { setPerformanceMode, isPhone, samplePerf } from './perf';

export { cycleTime, toggleRain, setTimeOfDay } from './timeOfDay';
export { showBubble } from './remote';
export { setPerformanceMode, isPerformanceMode, togglePerformanceMode, isPhone } from './perf';

// Call after the UI markup is mounted. The construction order below is the concept's order:
// it fixes the random-number sequence, so the city looks exactly the same.
export function initWorld(dialogue: any) {
  installProbe();
  mountCanvas(); mountMini(); mountCityMap();
  createNpcs(dialogue);
  createStalls();
  createVehicles();
  createCrowd();
  createIdle();
  createHero();
  createTrain();
  createRain();
  createComposer();
  initLabels();
  initCityMap();
  initInput();
  buildPlace('andheri');
  initRemote();
  bus.on('time.advance', e => setTimeOfDay(e.timeOfDay));
  bus.on('net.time', e => setTimeOfDay(e.timeOfDay));
  bus.on('net.welcome', e => setTimeOfDay(e.timeOfDay));
  bus.on('game.new', () => setTimeOfDay('Morning'));
  bus.on('perf.set', e => setPerformanceMode(e.on));
  setPerformanceMode(isPhone());
  addEventListener('resize', onResize); addEventListener('orientationchange', () => setTimeout(onResize, 120));
  window.visualViewport?.addEventListener('resize', onResize);
  new ResizeObserver(onResize).observe(R.domElement);
  const resize2 = () => { onResize(); requestAnimationFrame(onResize); };
  addEventListener('resize', resize2); addEventListener('orientationchange', resize2);
  onResize();
  C.position.set(-9.5, 3.2, 0.2);
  frame();
}

const clock = new THREE.Clock();
let lastMs = performance.now();
function frame() {
  const nowMs = performance.now(); samplePerf(nowMs - lastMs); lastMs = nowMs;
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
  updateHero(dt, t);
  updateNearNpcs(t);
  updateRemotes(dt, t);
  if (!still) {
    updateCrowd(dt, t);
    updateVehicles(dt);
    updateRain(dt);
    for (const s of W.steam) { s.userData.t = (s.userData.t + dt * .5) % 1; const k = s.userData.t; s.position.set(-.4 + Math.sin(k * 9) * .1, 1.4 + k * 1.4, 0); s.material.opacity = .3 * (1 - k); s.scale.setScalar(.6 + k * 1.6) }
    W.ring.material.opacity = .45 + Math.sin(t * 4) * .25;
  }
  updateCamera(dt);
  C.updateMatrixWorld();
  updateBubbles(dt, t); updateBubbles2();
  drawMini(); comp.render(); requestAnimationFrame(frame);
}
