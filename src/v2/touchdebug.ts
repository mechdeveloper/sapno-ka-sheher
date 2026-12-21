import { input } from './input';
import { hudState } from './hud';
import { diag } from './diag';
import { player } from './player';

// ?touchdebug=1: a small overlay with the raw events, the stick, the input values and whether the game loop and the
// player update are running. Capturing, passive listeners on window: it sees every event and changes none of them.
export function mountTouchDebug() {
  const pre = document.createElement('pre'); pre.id = 'v2-touchdebug'; document.body.appendChild(pre);
  const log: string[] = []; let lastKey = '', repeat = 0;
  const desc = (t: EventTarget | null) => t instanceof Element ? t.tagName + (t.id ? '#' + t.id : '') : String(t);
  const add = (line: string, key: string) => {
    if (key === lastKey && log.length) { repeat++; log[log.length - 1] = line + '  x' + (repeat + 1); }
    else { repeat = 0; lastKey = key; log.push(line); if (log.length > 9) log.shift(); }
  };
  const top = (x: number, y: number) => ' top:' + desc(document.elementFromPoint(x, y));   // which element is really under the finger
  const onPointer = (e: PointerEvent) => add(`${e.type} ${e.pointerType} #${e.pointerId} ${desc(e.target)} ${Math.round(e.clientX)},${Math.round(e.clientY)}${e.type === 'pointerdown' ? top(e.clientX, e.clientY) : ''}`, e.type + e.pointerId);
  const onTouch = (e: TouchEvent) => {
    const t = e.changedTouches[0];
    add(`${e.type} n=${e.touches.length} #${t ? t.identifier : '?'} ${desc(e.target)} ${t ? Math.round(t.clientX) + ',' + Math.round(t.clientY) : ''}${e.type === 'touchstart' && t ? top(t.clientX, t.clientY) : ''}${e.cancelable ? '' : ' NOT-CANCELABLE'}`, e.type + (t ? t.identifier : ''));
  };
  const opt = { capture: true, passive: true } as AddEventListenerOptions;
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) addEventListener(t, onPointer as EventListener, opt);
  for (const t of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) addEventListener(t, onTouch as EventListener, opt);
  let lastFrames = 0, lastUpdates = 0, fps = 0, ups = 0, lastT = performance.now();
  setInterval(() => {
    const now = performance.now(), k = 1000 / (now - lastT); lastT = now;
    fps = (diag.frames - lastFrames) * k; ups = (diag.playerUpdates - lastUpdates) * k; lastFrames = diag.frames; lastUpdates = diag.playerUpdates;
    const h = hudState(), f = (n: number) => n.toFixed(2);
    pre.textContent = [
      `PointerEvent:${'PointerEvent' in window ? 'yes' : 'NO'} ontouchstart:${h.ontouchstart ? 'yes' : 'no'} coarse:${matchMedia('(pointer: coarse)').matches ? 'yes' : 'no'} touchSeen:${h.touchSeen ? 'yes' : 'no'}`,
      `loaded:${diag.loaded ? 'yes' : 'NO'} mode:${diag.mode} touchUI:${h.touchUI ? 'yes' : 'no'} hudPlay:${h.playMode ? 'yes' : 'no'}`,
      `loop ${fps.toFixed(0)}/s  playerUpdate ${ups.toFixed(0)}/s  errors:${diag.errors}${diag.lastError ? ' ' + diag.lastError : ''}`,
      `stick owner:${h.stickOwner || '-'} look:${h.lookOwner || '-'} mag:${f(h.mag)} dx,dy:${Math.round(h.sx)},${Math.round(h.sy)}`,
      `input move:(${f(input.moveX)}, ${f(input.moveY)}) run:${input.run ? 'yes' : 'no'} lookSens:${input.lookSens}`,
      `player ${f(player.x)}, ${f(player.z)}  speed ${f(player.speed)}`,
      `win ${innerWidth}x${innerHeight} dpr ${devicePixelRatio}`,
      '--- last events (newest at the bottom)',
      ...log,
    ].join('\n');
  }, 125);
}
