import { renderer } from './renderer';
import { PLAY } from './config';

// One input state that everything reads. Keyboard and mouse here; touch is added by hud.ts (it writes into `input`).
export const input = {
  moveX: 0, moveY: 0,          // -1..1, x right, y forward (walking; also steering and gas when driving)
  run: false,
  lookDX: 0, lookDY: 0,        // pixels dragged since last consumed
  looking: false,              // a finger or the mouse is down on the look area (even if it is not moving right now)
  lookSens: PLAY.cam.mouseSens,   // rad per pixel, set by whoever is dragging (mouse or touch)
  throttle: 0, brake: 0, steer: 0, horn: false,   // driving
};
const held = new Set<string>();
const virt = new Map<string, number>();   // test holds: code -> how many holds are active
const edges: Record<string, boolean> = {};
export const pushEdge = (name: string) => { edges[name] = true; };
export const takeEdge = (name: string) => { const v = !!edges[name]; edges[name] = false; return v; };

// Double-tap W (or Up) within 300 ms latches running; it ends when all movement keys are released (the player stops).
// Real key presses and the test holds both come through press(), so the test hook behaves like a real keyboard.
let lastFwd = -1e9, runLatch = false;
const FWD = new Set(['KeyW', 'ArrowUp']);
function press(code: string) {
  if (!FWD.has(code)) return;
  const t = performance.now(); if (t - lastFwd < 300) runLatch = true; lastFwd = t;
}
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyH', 'KeyC', 'KeyM']);
addEventListener('keydown', (e) => {
  if (!GAME_KEYS.has(e.code)) return;
  e.preventDefault();
  if (!e.repeat) { if (e.code === 'KeyE') pushEdge('interact'); if (e.code === 'KeyC') pushEdge('cam'); if (e.code === 'KeyM') pushEdge('map'); if (!held.has(e.code)) press(e.code); }
  held.add(e.code);
});
addEventListener('keyup', (e) => { held.delete(e.code); });
addEventListener('blur', () => { held.clear(); input.lookDX = input.lookDY = 0; input.looking = false; });

// call once per frame before anything reads `input`; touch (hud.ts) may then override fields
export function updateInput() {
  const k = (c: string) => held.has(c) || virt.has(c);
  const fw = k('KeyW') || k('ArrowUp'), bk = k('KeyS') || k('ArrowDown'), lt = k('KeyA') || k('ArrowLeft'), rt = k('KeyD') || k('ArrowRight');
  input.moveY = (fw ? 1 : 0) - (bk ? 1 : 0); input.moveX = (rt ? 1 : 0) - (lt ? 1 : 0);
  if (!(fw || bk || lt || rt)) runLatch = false;       // stopped: the double-tap run ends
  input.run = k('ShiftLeft') || k('ShiftRight') || runLatch;
  input.throttle = fw ? 1 : 0; input.brake = bk || k('Space') ? 1 : 0; input.steer = input.moveX; input.horn = k('KeyH');
}
export const takeLook = () => { const d = { dx: input.lookDX, dy: input.lookDY }; input.lookDX = input.lookDY = 0; return d; };

// test only: hold keys for ms milliseconds through the same layer as the real keyboard
export function holdKeys(codes: string[], ms: number) {
  return new Promise<void>((res) => {
    for (const c of codes) { if (!virt.has(c)) press(c); virt.set(c, (virt.get(c) || 0) + 1); }
    setTimeout(() => { for (const c of codes) { const n = (virt.get(c) || 1) - 1; if (n) virt.set(c, n); else virt.delete(c); } res(); }, ms);
  });
}

// mouse look: drag with any button on the canvas (touch drags are handled in hud.ts)
const el = renderer.domElement;
el.style.touchAction = 'none';
el.addEventListener('contextmenu', (e) => e.preventDefault());
let lookId = -1, lx = 0, ly = 0;
el.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'mouse') return;
  lookId = e.pointerId; lx = e.clientX; ly = e.clientY; el.setPointerCapture(e.pointerId); input.lookSens = PLAY.cam.mouseSens; input.looking = true;
});
el.addEventListener('pointermove', (e) => {
  if (e.pointerId !== lookId) return;
  input.lookDX += e.clientX - lx; input.lookDY += e.clientY - ly; lx = e.clientX; ly = e.clientY;
});
const end = (e: PointerEvent) => { if (e.pointerId === lookId) { lookId = -1; input.looking = false; } };
el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
