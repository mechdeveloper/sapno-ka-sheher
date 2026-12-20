// WebAudio: rain loop, auto horns, vendor jingle, train horn, two-tone station chime, small UI sounds.
// Everything is synthesised; the context is created on the first tap (browser autoplay rules).
import { bus } from '../types/events';

let ac: AudioContext | null = null;
let master: GainNode, rainGain: GainNode;
let muted = false;
let getS: () => any = () => ({});
const timers: any[] = [];

const now = () => ac!.currentTime;

function tone(freq: number, t0: number, dur: number, type: OscillatorType, vol: number, to?: number) {
  const o = ac!.createOscillator(), g = ac!.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
}

export const sfx = {
  /** Auto-rickshaw horn: two short square honks. */
  horn() { if (!ac) return; const t = now(), f = 380 + Math.random() * 120; tone(f, t, 0.18, 'square', 0.05); tone(f * 1.02, t + 0.26, 0.28, 'square', 0.05); },
  /** Vendor call: a bouncy five-note phrase. */
  jingle() { if (!ac) return; const t = now(); [523, 659, 784, 659, 880].forEach((f, i) => tone(f, t + i * 0.13, 0.2, 'triangle', 0.08)); },
  /** Local train horn: a low double blast. */
  train() { if (!ac) return; const t = now(); [0, 0.7].forEach((d) => { tone(196, t + d, 0.55, 'sawtooth', 0.06); tone(247, t + d, 0.55, 'sawtooth', 0.045); }); },
  /** Two-tone station chime (ding-dong). */
  chime() { if (!ac) return; const t = now(); tone(784, t, 0.9, 'sine', 0.14); tone(587, t + 0.45, 1.3, 'sine', 0.14); },
  coin() { if (!ac) return; const t = now(); tone(988, t, 0.12, 'square', 0.05); tone(1319, t + 0.09, 0.3, 'square', 0.05); },
  ping() { if (!ac) return; const t = now(); tone(880, t, 0.15, 'sine', 0.1); tone(1175, t + 0.12, 0.25, 'sine', 0.1); },
  pop() { if (!ac) return; tone(300, now(), 0.1, 'sine', 0.08, 600); },
};

function startRain() {
  const len = ac!.sampleRate * 2, buf = ac!.createBuffer(1, len, ac!.sampleRate), d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
  const src = ac!.createBufferSource(); src.buffer = buf; src.loop = true;
  const lp = ac!.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1200;
  rainGain = ac!.createGain(); rainGain.gain.value = 0.4;
  src.connect(lp).connect(rainGain).connect(master); src.start();
}

/** Rain level follows the Monsoon toggle and performance mode (rain halved). */
function updateRain() {
  if (!ac) return;
  const monsoon = /: on/i.test(document.getElementById('rainBtn')?.textContent || '');
  const base = monsoon ? 0.6 : 0.25;
  rainGain.gain.setTargetAtTime(getS().performanceMode ? base / 2 : base, now(), 0.5);
}

const loop = (fn: () => void, min: number, max: number, first: number) => {
  const run = () => { if (ac && !muted && document.visibilityState === 'visible') fn(); timers.push(setTimeout(run, min + Math.random() * (max - min))); };
  timers.push(setTimeout(run, first));
};

function start() {
  if (ac) { ac.resume?.(); return; }
  try {
    ac = new AudioContext();
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(ac.destination);
    startRain(); updateRain();
    timers.push(setInterval(updateRain, 2000));
    loop(sfx.horn, 3500, 9000, 2000);
    loop(() => { if (getS().place === 'andheri') sfx.jingle(); }, 22000, 45000, 9000);
    loop(() => { if (getS().place === 'andheri') sfx.train(); }, 45000, 80000, 20000);
  } catch { ac = null; }
}

export function initSound(getState?: () => any) {
  if (getState) getS = getState;
  const btn = document.getElementById('snd') as HTMLButtonElement;
  const label = () => { btn.textContent = muted ? 'Sound on' : 'Sound off'; btn.setAttribute('aria-pressed', String(!muted)); };
  muted = true; label();   // sound starts off until the first tap enables it
  const first = () => { muted = false; start(); if (master) master.gain.value = 0.9; label(); };
  addEventListener('pointerdown', function once(e: Event) {
    if ((e.target as HTMLElement)?.closest?.('#snd')) return;   // the button handles itself
    removeEventListener('pointerdown', once); first();
  });
  btn.addEventListener('click', () => {
    if (!ac) { first(); return; }
    muted = !muted; master.gain.setTargetAtTime(muted ? 0 : 0.9, now(), 0.05); label();
  });

  bus.on('travel', () => sfx.chime());
  bus.on('net.travel', () => sfx.pop());
  bus.on('net.offer', () => sfx.ping());
  bus.on('net.deal', () => sfx.coin());
  bus.on('net.event', () => sfx.chime());
  bus.on('net.chat', () => sfx.pop());
  bus.on('net.audition_line', () => sfx.ping());
  bus.on('story.card', () => sfx.jingle());
  bus.on('net.newspaper', () => sfx.chime());
  bus.on('talk.reply', (m) => { if (m.offer) sfx.pop(); });
}
