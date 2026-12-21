// WebAudio, everything synthesised. The context is created on the first pointerdown, touchstart or keydown (browsers block it before).
let ctx: AudioContext | null = null, master: GainNode;
let hornNodes: { osc: OscillatorNode[]; gain: GainNode } | null = null, hornOffAt = 0, hornHeld = false, hornKind = '';
let eng: { osc: OscillatorNode; gain: GainNode } | null = null;

function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || (window as any).webkitAudioContext; if (!AC) return null;
  ctx = new AC(); master = ctx.createGain(); master.gain.value = 1; master.connect(ctx.destination); return ctx;
}
export function initAudio() {
  const unlock = () => { ensure(); };
  // capture phase, so buttons that stop propagation still unlock it; touchend and click because iOS only allows audio from those
  for (const e of ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown']) addEventListener(e, unlock, { passive: true, capture: true });
}

// Horn: two square oscillators through a low-pass. Auto 420 + 530 Hz at gain 0.15, car 350 + 440 Hz. Sounds for at least 0.25 s.
const HORNS: Record<string, [number, number]> = { auto: [420, 530], car: [350, 440] };
export function horn(on: boolean, kind: 'auto' | 'car' = 'auto', gain = 0.15) {
  const c = ctx; if (!c) return;
  const now = c.currentTime;
  if (on && !hornNodes) {
    const g = c.createGain(); g.gain.value = gain; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2500;
    g.connect(lp); lp.connect(master);
    const osc = HORNS[kind].map((f) => { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(g); o.start(); return o; });
    hornNodes = { osc, gain: g }; hornKind = kind; hornOffAt = now + 0.25;
  }
  hornHeld = on;
}
// call every frame: ends the horn once released and the minimum length has passed
export function updateAudio() {
  if (!ctx) return;
  if (hornNodes && !hornHeld && ctx.currentTime >= hornOffAt) { const n = hornNodes; hornNodes = null; n.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.02); setTimeout(() => n.osc.forEach((o) => { try { o.stop(); } catch { /* already stopped */ } }), 120); }
}
export const hornPlaying = () => !!hornNodes;

// Traffic horn: a short one-off, `gain` already lowered for distance. Separate from the player's horn.
export function trafficHorn(kind: 'auto' | 'car', gain: number) {
  const c = ctx; if (!c) return;
  const now = c.currentTime, g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2000;
  g.gain.setValueAtTime(gain, now); g.gain.setTargetAtTime(0, now + 0.22, 0.02); g.connect(lp); lp.connect(master);
  for (const f of HORNS[kind]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f * 0.94; o.connect(g); o.start(now); o.stop(now + 0.35); }
}

// Engine: sawtooth at 55 + 6 |v| Hz, gain 0.03, low-pass 600 Hz.
export function engine(on: boolean, speed = 0) {
  const c = ctx; if (!c) return;
  if (on && !eng) {
    const o = c.createOscillator(); o.type = 'sawtooth'; const g = c.createGain(); g.gain.value = 0.03; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
    o.connect(lp); lp.connect(g); g.connect(master); o.start(); eng = { osc: o, gain: g };
  } else if (!on && eng) { const e = eng; eng = null; e.gain.gain.setTargetAtTime(0, c.currentTime, 0.05); setTimeout(() => { try { e.osc.stop(); } catch { /* already stopped */ } }, 300); }
  if (on && eng) eng.osc.frequency.setTargetAtTime(55 + 6 * Math.abs(speed), c.currentTime, 0.05);
}

// 80 ms noise burst, gain 0.2
export function bump() {
  const c = ctx; if (!c) return;
  const n = Math.floor(c.sampleRate * 0.08), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = c.createBufferSource(); s.buffer = buf; const g = c.createGain(); g.gain.value = 0.2; s.connect(g); g.connect(master); s.start();
}
export const audioState = () => ({ ctx: ctx?.state ?? 'none', horn: !!hornNodes, hornKind, engine: !!eng });
