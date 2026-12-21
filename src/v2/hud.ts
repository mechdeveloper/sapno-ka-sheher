import { renderer } from './renderer';
import { PLAY } from './config';
import { input } from './input';

// Touch controls. A floating joystick (left side), look-drag (right half) and a contextual round button.
// Everything writes into `input`, the same state the keyboard fills, so the game code does not know the difference.
const STICK = { base: 120, knob: 52, maxR: 50, dead: 0.12, run: 0.85 };
let touchUI = false, playMode = true;
let stickId = -1, lookId = -1, ox = 0, oy = 0, sx = 0, sy = 0, mag = 0, lx = 0, ly = 0;
let base: HTMLElement, knob: HTMLElement, act: HTMLButtonElement, actHandler: (() => void) | null = null;

export function mountHud() {
  document.body.insertAdjacentHTML('beforeend',
    `<div id="v2-stick"><div id="v2-knob"></div></div><button id="v2-act" type="button" hidden></button>`);
  base = document.getElementById('v2-stick')!; knob = document.getElementById('v2-knob')!; act = document.getElementById('v2-act') as HTMLButtonElement;
  act.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); actHandler?.(); });
  const q = new URLSearchParams(location.search);
  if (q.get('touch') === '1' || matchMedia('(pointer: coarse)').matches) enableTouchUI();
  const el = renderer.domElement;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    if (!touchUI) enableTouchUI();
    if (!playMode) return;
    const W = innerWidth, H = innerHeight;
    if (stickId < 0 && e.clientX < W * 0.45 && e.clientY > H * 0.4) {
      stickId = e.pointerId; el.setPointerCapture(e.pointerId);
      const r = STICK.base / 2, m = 8;   // keep the whole base on screen
      ox = Math.max(r + m, Math.min(W - r - m, e.clientX)); oy = Math.max(r + m, Math.min(H - r - m, e.clientY));
      base.style.left = ox - r + 'px'; base.style.top = oy - r + 'px'; base.style.bottom = 'auto'; base.classList.add('on');
      moveStick(e.clientX, e.clientY);
    } else if (lookId < 0 && e.clientX >= W * 0.5) {
      lookId = e.pointerId; el.setPointerCapture(e.pointerId); lx = e.clientX; ly = e.clientY; input.lookSens = PLAY.cam.touchSens;
    }
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId === stickId) moveStick(e.clientX, e.clientY);
    else if (e.pointerId === lookId) { input.lookDX += e.clientX - lx; input.lookDY += e.clientY - ly; lx = e.clientX; ly = e.clientY; }
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId === stickId) releaseStick();
    if (e.pointerId === lookId) lookId = -1;
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  addEventListener('blur', () => { releaseStick(); lookId = -1; });
}

function enableTouchUI() { touchUI = true; document.body.classList.add('touch'); }
function moveStick(x: number, y: number) {
  sx = x - ox; sy = y - oy;
  const len = Math.hypot(sx, sy), k = len > STICK.maxR ? STICK.maxR / len : 1;
  knob.style.transform = `translate(${sx * k}px, ${sy * k}px)`;
  mag = Math.min(1, len / STICK.maxR);
}
function releaseStick() {
  stickId = -1; mag = 0; sx = sy = 0;
  if (!base) return;
  knob.style.transform = ''; base.classList.remove('on'); base.style.left = base.style.top = ''; base.style.bottom = '';
}

// call every frame after updateInput(): a held stick replaces the keyboard walking input
export function updateHud() {
  if (stickId < 0) return;
  const len = Math.hypot(sx, sy) || 1;
  const m = mag < STICK.dead ? 0 : (mag - STICK.dead) / (1 - STICK.dead);
  input.moveX = sx / len * m; input.moveY = -sy / len * m;
  input.run = mag > STICK.run;
  input.steer = input.moveX; input.throttle = Math.max(0, input.moveY); input.brake = Math.max(0, -input.moveY);
}

// the round button on the right: label null hides it
export function setActionButton(label: string | null, handler?: () => void) {
  if (!act) return;
  if (label === null) { act.hidden = true; actHandler = null; return; }
  act.hidden = false; act.textContent = label; actHandler = handler ?? null;
}
export function setHudMode(play: boolean) {
  playMode = play; document.body.classList.toggle('mode-play', play);
  if (!play) { releaseStick(); lookId = -1; }
}
export const touchEnabled = () => touchUI;
