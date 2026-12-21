// v2 on-foot circle test. Run through the Playwright MCP: browser_run_code_unsafe { filename: "scripts/tests/v2-circle.test.js" }
// Needs `npm run dev` on http://localhost:5173. Edit VIEW / MODE below (or set globalThis-free: they are plain constants).
// Runs the character in a full circle of input in 3 s (W, W+A, A, S+A, S, S+D, D, W+D, W) and logs, every animation frame,
// the character heading, speed and camera yaw. MODE: 'shift' (Shift held), 'double' (double-tap W), 'stick' (touch joystick, CDP touches).
// Checks: speed never under 80% of the run speed (4.3 m/s) once running, heading follows the input without freezes or jitter.
async (page) => {
  const VIEW = { width: 1440, height: 900 }, MODE = 'shift';
  const RUN = 4.3, STEP = 3000 / 9;
  const browser = page.context().browser();
  const ctx = await browser.newContext({ viewport: VIEW, hasTouch: MODE === 'stick', isMobile: MODE === 'stick' });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto('http://localhost:5173/v2/?test=1&time=day' + (MODE === 'stick' ? '&touch=1' : ''));
  await p.evaluate(() => window.v2.ready); await p.waitForTimeout(800);
  await p.evaluate(() => window.v2.tp(-118, 0.6, Math.PI / 2));   // main road, open ground to run on
  await p.waitForTimeout(300);
  await p.evaluate(() => {   // per-frame logger
    window.__log = []; const t0 = performance.now();
    const f = () => { const s = window.v2.state(), w = window.v2.walk(); window.__log.push({ t: Math.round(performance.now() - t0), yaw: s.yaw, spd: s.speed, cam: s.camYaw, mx: w.x, my: w.y, x: s.pos.x, z: s.pos.z }); window.__raf = requestAnimationFrame(f); };
    window.__raf = requestAnimationFrame(f);
  });
  const SEQ = [['KeyW'], ['KeyW', 'KeyA'], ['KeyA'], ['KeyS', 'KeyA'], ['KeyS'], ['KeyS', 'KeyD'], ['KeyD'], ['KeyW', 'KeyD'], ['KeyW']];
  const ANG = SEQ.map(k => Math.atan2((k.includes('KeyD') ? 1 : 0) - (k.includes('KeyA') ? 1 : 0), (k.includes('KeyW') ? 1 : 0) - (k.includes('KeyS') ? 1 : 0)));
  let mark = 0;
  if (MODE === 'stick') {
    const cdp = await ctx.newCDPSession(p), cx = 90, cy = VIEW.height - 130, R = 50;
    const touch = (type, a) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: cx + Math.sin(a) * R, y: cy - Math.cos(a) * R, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 1 }] });   // the stick base appears where the finger lands
    await touch('touchMove', 0); await p.waitForTimeout(1500);      // push fully forward (runs) first
    mark = await p.evaluate(() => performance.now());
    const t0 = Date.now(); const total = 3000;
    while (Date.now() - t0 < total) { const u = (Date.now() - t0) / total; await touch('touchMove', u * 2 * Math.PI); await p.waitForTimeout(16); }
    await touch('touchMove', 2 * Math.PI); await p.waitForTimeout(300); await touch('touchEnd');
  } else {
    if (MODE === 'shift') await p.keyboard.down('Shift');
    else { await p.keyboard.down('KeyW'); await p.keyboard.up('KeyW'); await p.waitForTimeout(80); }
    await p.keyboard.down('KeyW'); await p.waitForTimeout(1500);   // run straight ahead first
    mark = await p.evaluate(() => performance.now());
    let held = ['KeyW'];
    for (const k of SEQ) {
      for (const c of k) if (!held.includes(c)) await p.keyboard.down(c);
      for (const c of held) if (!k.includes(c)) await p.keyboard.up(c);
      held = k.slice(); await p.waitForTimeout(STEP);
    }
    await p.waitForTimeout(300);
    for (const c of held) await p.keyboard.up(c);
    if (MODE === 'shift') await p.keyboard.up('Shift');
  }
  const log = await p.evaluate(() => { cancelAnimationFrame(window.__raf); return window.__log; });
  const t = (await p.evaluate(() => performance.now())) - mark;
  await ctx.close();   // do not leave pages rendering in the background
  const start = log[log.length - 1].t - t;                      // log time of the sweep start
  const sw = log.filter(r => r.t >= start);
  const spd = sw.map(r => r.spd), minSpd = Math.min(...spd);
  const W = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  let net = 0, maxStep = 0, stalls = 0;
  for (let i = 1; i < sw.length; i++) { const d = W(sw[i].yaw - sw[i - 1].yaw); net += d; maxStep = Math.max(maxStep, Math.abs(d)); if (sw[i].t - sw[i - 1].t > 100) stalls++; }
  const frameMs = sw.slice(1).map((r, i) => r.t - sw[i].t);
  // 20 evenly spaced rows for the report
  const rows = Array.from({ length: 21 }, (_, i) => sw[Math.min(sw.length - 1, Math.round(i * (sw.length - 1) / 20))]).map(r => `${String(r.t - start).padStart(5)}ms in(${r.mx.toFixed(1)},${r.my.toFixed(1)}) heading ${(r.yaw * 57.3).toFixed(0).padStart(5)}° cam ${(r.cam * 57.3).toFixed(0).padStart(5)}° speed ${r.spd.toFixed(2)}`);
  return { mode: MODE, view: VIEW, frames: sw.length, avgFrameMs: +(frameMs.reduce((a, b) => a + b, 0) / frameMs.length).toFixed(1), maxFrameMs: Math.max(...frameMs),
    minSpeed: minSpd, minSpeedPct: Math.round(minSpd / RUN * 100), netHeadingTurnDeg: Math.round(net * 57.3), maxHeadingStepDegPerFrame: +(maxStep * 57.3).toFixed(1), stalls, errors, rows,
    endPos: [sw[sw.length - 1].x, sw[sw.length - 1].z], startPos: [sw[0].x, sw[0].z] };
}
