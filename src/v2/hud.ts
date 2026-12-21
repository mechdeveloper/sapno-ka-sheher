import { renderer } from './renderer';
import { PLAY } from './config';
import { input } from './input';

// Touch controls: a floating joystick (left), look-drag (right half) and a contextual round button.
// Everything writes into `input`, the same state the keyboard fills, so the game code does not know the difference.
//
// Two sources feed the same "contact" logic. Touch Events are the primary source: on iOS Safari they always arrive, while
// Pointer Events can be cancelled when the browser claims a gesture. Pointer Events are used for touch only on devices
// that never send Touch Events. A contact is owned by exactly one control (stick or look) for its whole life.
const STICK = { base: 120, knob: 52, maxR: 50, dead: 0.12, run: 0.85 };
let touchUI = false, playMode = true, touchSeen = false;
let stickOwner = '', lookOwner = '', ox = 0, oy = 0, sx = 0, sy = 0, mag = 0, lx = 0, ly = 0;
let base: HTMLElement, knob: HTMLElement, act: HTMLButtonElement, actHandler: (() => void) | null = null;
// driving buttons (touch): held state of each, written into `input` by updateHud
const dk = { left: false, right: false, gas: false, brake: false, horn: false };
let driveUI = false, outBtn: HTMLButtonElement, hint: HTMLElement, outHandler: (() => void) | null = null;

export function mountHud() {
  document.body.insertAdjacentHTML('beforeend',
    `<div id="v2-stick"><div id="v2-knob"></div></div><button id="v2-act" type="button" hidden></button>
     <div id="v2-hint" hidden></div>
     <div id="v2-drive">
       <button class="dv" id="dv-left" data-k="left" type="button">◀</button><button class="dv" id="dv-right" data-k="right" type="button">▶</button>
       <button class="dv" id="dv-brake" data-k="brake" type="button">Brake</button><button class="dv" id="dv-gas" data-k="gas" type="button">Gas</button>
       <button class="dv" id="dv-horn" data-k="horn" type="button">Horn</button><button class="dv" id="dv-out" type="button">Out</button>
     </div>`);
  hint = document.getElementById('v2-hint')!; outBtn = document.getElementById('dv-out') as HTMLButtonElement;
  for (const b of document.querySelectorAll<HTMLButtonElement>('#v2-drive .dv[data-k]')) holdButton(b, b.dataset.k as keyof typeof dk);
  const out = (e: Event) => { e.preventDefault(); e.stopPropagation(); outHandler?.(); };
  outBtn.addEventListener('touchstart', out, { passive: false }); outBtn.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' || !touchSeen) out(e); });
  base = document.getElementById('v2-stick')!; knob = document.getElementById('v2-knob')!; act = document.getElementById('v2-act') as HTMLButtonElement;
  const press = (e: Event) => { e.preventDefault(); e.stopPropagation(); actHandler?.(); };
  act.addEventListener('touchstart', press, { passive: false }); act.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' || !touchSeen) press(e); });
  const q = new URLSearchParams(location.search);
  if (q.get('touch') === '1' || matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window) enableTouchUI();
  const el = renderer.domElement;

  // --- Touch Events (primary). passive: false so preventDefault stops scroll, zoom, text selection and the long-press callout
  const each = (list: TouchList, fn: (t: Touch) => void) => { for (let i = 0; i < list.length; i++) fn(list[i]); };
  el.addEventListener('touchstart', (e) => { touchSeen = true; e.preventDefault(); each(e.changedTouches, (t) => contactDown('t' + t.identifier, t.clientX, t.clientY)); }, { passive: false });
  el.addEventListener('touchmove', (e) => { e.preventDefault(); each(e.changedTouches, (t) => contactMove('t' + t.identifier, t.clientX, t.clientY)); }, { passive: false });
  const tend = (e: TouchEvent) => { e.preventDefault(); each(e.changedTouches, (t) => contactUp('t' + t.identifier)); };
  el.addEventListener('touchend', tend, { passive: false }); el.addEventListener('touchcancel', tend, { passive: false });
  // nothing on this page scrolls or zooms: stop page-level touch moves and the iOS pinch gesture events
  document.addEventListener('touchmove', (e) => { e.preventDefault(); }, { passive: false });
  for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(g, (e) => e.preventDefault());

  // --- Pointer Events (touch and pen only when the device never sends Touch Events)
  const usePointer = (e: PointerEvent) => e.pointerType !== 'mouse' && !touchSeen && !('ontouchstart' in window);
  el.addEventListener('pointerdown', (e) => {
    if (!usePointer(e)) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic or already released pointer */ }
    contactDown('p' + e.pointerId, e.clientX, e.clientY);
  });
  el.addEventListener('pointermove', (e) => { if (usePointer(e)) contactMove('p' + e.pointerId, e.clientX, e.clientY); });
  const pup = (e: PointerEvent) => { if (e.pointerType !== 'mouse') contactUp('p' + e.pointerId); };
  el.addEventListener('pointerup', pup); el.addEventListener('pointercancel', pup);
  addEventListener('blur', () => { releaseStick(); lookOwner = ''; });
}

// a button that stays pressed while at least one finger (or the mouse) is on it; several buttons can be held at once
function holdButton(b: HTMLButtonElement, key: keyof typeof dk) {
  const ids = new Set<string>(), set = () => { dk[key] = ids.size > 0; b.classList.toggle('down', dk[key]); };
  const down = (id: string, e: Event) => { e.preventDefault(); e.stopPropagation(); ids.add(id); set(); };
  const up = (id: string, e: Event) => { e.preventDefault(); ids.delete(id); set(); };
  b.addEventListener('touchstart', (e) => { touchSeen = true; for (let i = 0; i < e.changedTouches.length; i++) down('t' + e.changedTouches[i].identifier, e); }, { passive: false });
  const tend = (e: TouchEvent) => { for (let i = 0; i < e.changedTouches.length; i++) up('t' + e.changedTouches[i].identifier, e); };
  b.addEventListener('touchend', tend, { passive: false }); b.addEventListener('touchcancel', tend, { passive: false });
  b.addEventListener('pointerdown', (e) => { if (touchSeen && e.pointerType !== 'mouse') return; try { b.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } down('p' + e.pointerId, e); });
  const pup = (e: PointerEvent) => { if (touchSeen && e.pointerType !== 'mouse') return; up('p' + e.pointerId, e); };
  b.addEventListener('pointerup', pup); b.addEventListener('pointercancel', pup);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}
function releaseDrive() { for (const k of Object.keys(dk) as (keyof typeof dk)[]) dk[k] = false; document.querySelectorAll('#v2-drive .dv.down').forEach((b) => b.classList.remove('down')); }

function enableTouchUI() { touchUI = true; document.body.classList.add('touch'); }

function contactDown(id: string, x: number, y: number) {
  if (!touchUI) enableTouchUI();
  if (!playMode) return;
  const W = innerWidth, H = innerHeight;
  if (!driveUI && !stickOwner && x < W * 0.45 && y > H * 0.4) {
    stickOwner = id;
    const r = STICK.base / 2, m = 8;   // keep the whole base on screen
    ox = Math.max(r + m, Math.min(W - r - m, x)); oy = Math.max(r + m, Math.min(H - r - m, y));
    base.style.left = ox - r + 'px'; base.style.top = oy - r + 'px'; base.style.bottom = 'auto'; base.classList.add('on');
    moveStick(x, y);
  } else if (!lookOwner && x >= W * 0.5) {
    lookOwner = id; lx = x; ly = y; input.lookSens = PLAY.cam.touchSens;
  }
}
function contactMove(id: string, x: number, y: number) {
  if (id === stickOwner) moveStick(x, y);
  else if (id === lookOwner) { input.lookDX += x - lx; input.lookDY += y - ly; lx = x; ly = y; }
}
function contactUp(id: string) {
  if (id === stickOwner) releaseStick();
  if (id === lookOwner) lookOwner = '';
}

function moveStick(x: number, y: number) {
  sx = x - ox; sy = y - oy;
  const len = Math.hypot(sx, sy), k = len > STICK.maxR ? STICK.maxR / len : 1;
  knob.style.transform = `translate(${sx * k}px, ${sy * k}px)`;
  mag = Math.min(1, len / STICK.maxR);
}
function releaseStick() {
  stickOwner = ''; mag = 0; sx = sy = 0;
  if (!base) return;
  knob.style.transform = ''; base.classList.remove('on'); base.style.left = base.style.top = ''; base.style.bottom = '';
}

// call every frame after updateInput(): a held stick replaces the keyboard walking input
export function updateHud() {
  if (driveUI) {   // touch driving buttons add to whatever the keyboard set
    const st = (dk.right ? 1 : 0) - (dk.left ? 1 : 0);
    if (st) input.steer = st;
    if (dk.gas) input.throttle = 1;
    if (dk.brake) input.brake = 1;
    if (dk.horn) input.horn = true;
    return;
  }
  if (!stickOwner) return;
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
// driving: the joystick and the round button give way to the six driving buttons. onOut runs when "Out" is tapped.
export function setDriveUI(on: boolean, onOut?: () => void) {
  driveUI = on; outHandler = onOut ?? null; document.body.classList.toggle('driving', on);
  releaseStick(); releaseDrive();
  if (on) setActionButton(null);
}
export function setOutEnabled(ok: boolean) { outBtn?.classList.toggle('dim', !ok); }
// desktop prompt chip, bottom centre ("E  Get in"); null hides it
export function setHint(text: string | null, dim = false) {
  if (!hint) return;
  if (text === null) { hint.hidden = true; return; }
  hint.hidden = false; hint.textContent = text; hint.classList.toggle('dim', dim);
}
export function setHudMode(play: boolean) {
  playMode = play; document.body.classList.toggle('mode-play', play);
  if (!play) { releaseStick(); releaseDrive(); lookOwner = ''; }
}
export const touchEnabled = () => touchUI;
// for the ?touchdebug=1 overlay
export const hudState = () => ({ touchUI, playMode, touchSeen, stickOwner, lookOwner, mag, sx, sy, ox, oy, ontouchstart: 'ontouchstart' in window });
