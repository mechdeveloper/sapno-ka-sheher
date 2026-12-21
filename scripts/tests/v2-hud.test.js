// v2 HUD and minimap test (Step 7). Run through the Playwright MCP: browser_run_code_unsafe { filename: "scripts/tests/v2-hud.test.js" }
// Needs `npm run dev` on http://localhost:5173. Change IDX (0 = 1440x900 mouse, 1 = 390x844 touch, 2 = 844x390 touch).
// What it checks, per window size:
//  1. start values (Rs 2,000, Andheri West, On foot), then a real walk west (held keys) until the area reads Juhu Road,
//     walk to an auto, get in with the real Get in button (touch) or E, drive until the area reads Juhu Beach, speed in km/h matches the auto;
//  2. DIRECTION TEST, on foot and driving, facing north, east, south and west: the player's position is recorded before and after
//     moving. The matrices are read back from the canvas context that really drew the maps (not recomputed). It checks that
//     (a) the world position moved the compass way, (b) on the round map the move, drawn with the map's own matrix, is parallel to the
//     arrow, (c) on the big map (north up, arrow rotated by PI - yaw) the arrow's position moved the way the arrow points and that way is
//     the compass way (north = up the screen), (d) yellow auto dots are really painted where the maps' matrices say the parked autos are;
//  3. the arrow with the camera turned 90 degrees away from the player's heading, the big map opening and closing (tap map, tap panel,
//     tap map, M key), no overlaps between any two visible HUD elements in several states, resize mid-session, draw calls, triangles, console errors.
async (page) => {
  const IDX = 0;
  const VIEWS = [{ w: 1440, h: 900, touch: false }, { w: 390, h: 844, touch: true }, { w: 844, h: 390, touch: true }];
  const V = VIEWS[IDX], tag = V.w + 'x' + V.h, SHOT = '/Users/ash/claude/cgh20dec/sapno-ka-sheher/test-screenshots/v2/e3-hud-';
  const browser = page.context().browser();
  const ctx = await browser.newContext({ viewport: { width: V.w, height: V.h }, hasTouch: V.touch, isMobile: V.touch, deviceScaleFactor: V.touch ? 2 : 1 });
  const p = await ctx.newPage(), errors = [], results = [], notes = {};
  p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const ok = (name, pass, info) => results.push({ name, pass: !!pass, info: info === undefined ? '' : info });
  const wait = (ms) => p.waitForTimeout(ms);
  await p.goto('http://localhost:5173/v2/?test=1&time=day' + (V.touch ? '&touch=1&hints=1' : ''));
  await p.evaluate(() => window.v2.ready); await wait(1200);

  // ---------- helpers ----------
  const snap = () => p.evaluate(() => { const s = window.v2.state(), h = window.v2.hud(); return { pos: s.pos, yaw: s.yaw, camYaw: s.camYaw, driving: s.driving, near: s.near, car: s.car, hud: h }; });
  const pt = (m, x, z) => ({ x: m.a * x + m.c * z + m.e, y: m.b * x + m.d * z + m.f });                  // world metres -> device px through a canvas matrix
  const dirOf = (m) => ({ x: -m.c, y: -m.d });                                                          // where the arrow's tip points: matrix * (0,-1) minus matrix * (0,0)
  const cosAng = (u, v) => (u.x * v.x + u.y * v.y) / ((Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) || 1);
  const COMPASS = { N: { x: 0, y: -1 }, E: { x: 1, y: 0 }, S: { x: 0, y: 1 }, W: { x: -1, y: 0 } };        // world: x east, z south; screen of the big map: right = east, down = south
  const YAW = { N: Math.PI, E: Math.PI / 2, S: 0, W: -Math.PI / 2 };                                     // facing = (sin yaw, cos yaw)
  const X0 = -220, Z0 = -80, MW = 280;                                                                    // what the map covers (independent copy of HUD.map)

  async function pixel(sel, x, y, dpr) {   // is there a yellow pixel within 1 device px of css (x, y)? (returns the centre pixel and the verdict)
    return p.evaluate(([s, x, y, d]) => {
      const c = document.querySelector(s), g = c.getContext('2d'), cx = Math.round(x * d), cy = Math.round(y * d), v = g.getImageData(cx - 1, cy - 1, 3, 3).data;
      let any = false; for (let i = 0; i < 9; i++) if (v[i * 4] > 190 && v[i * 4 + 1] > 150 && v[i * 4 + 2] < 120) any = true;
      return { any, c: [v[16], v[17], v[18]] };
    }, [sel, x, y, dpr]);
  }
  const yellow = (r) => r.any;

  // moves the player: tp (debug, sets position and heading), then real held keys. Returns the snapshots before and after.
  async function moveTest(label, dir, x, z, keys, ms) {
    await p.evaluate(([x, z, y]) => window.v2.tp(x, z, y), [x, z, YAW[dir]]); await wait(500);
    const a = await snap(); await p.evaluate(([k, ms]) => window.v2.keys(k, ms), [keys, ms]); const b = await snap();
    const d = { x: b.pos.x - a.pos.x, z: b.pos.z - a.pos.z }, moved = Math.hypot(d.x, d.z), want = COMPASS[dir];
    ok(label + ' ' + dir + ': world position moved the compass way', moved > 2.5 && cosAng({ x: d.x, y: d.z }, want) > 0.97, 'moved ' + moved.toFixed(1) + ' m, d=(' + d.x.toFixed(1) + ',' + d.z.toFixed(1) + ')');
    // round minimap: the same two world positions drawn with the matrix that was really used for the AFTER frame
    const R = b.hud.probe, dpr = R.dpr, L = R.roundLayer, A = R.roundArrow;
    const p0 = pt(L, a.pos.x, a.pos.z), p1 = pt(L, b.pos.x, b.pos.z), D = { x: p1.x - p0.x, y: p1.y - p0.y }, arrow = dirOf(A);
    ok(label + ' ' + dir + ': round map, position moved the way the arrow points', Math.hypot(D.x, D.y) / dpr > 2 && cosAng(D, arrow) > 0.97, 'shift ' + (Math.hypot(D.x, D.y) / dpr).toFixed(1) + ' px, cos ' + cosAng(D, arrow).toFixed(3));
    ok(label + ' ' + dir + ': round map, the player is at the centre', Math.hypot(p1.x / dpr - R.size / 2, p1.y / dpr - R.size / 2) < 1.5, 'off by ' + Math.hypot(p1.x / dpr - R.size / 2, p1.y / dpr - R.size / 2).toFixed(2));
    // N marker really is where north is: the map's own matrix sends world (0,-1) direction to this screen vector
    const nUp = { x: L.c * -1, y: L.d * -1 }, nMark = { x: R.roundN.x - R.size / 2, y: R.roundN.y - R.size / 2 };
    ok(label + ' ' + dir + ': round map, N marker lies toward world north', cosAng(nUp, nMark) > 0.97, 'cos ' + cosAng(nUp, nMark).toFixed(3));
    // big map: open it, measure the same way (north up)
    if (!(await snap()).hud.big) await p.evaluate(() => window.v2.toggleMap());
    await p.evaluate(([x, z, y]) => window.v2.tp(x, z, y), [x, z, YAW[dir]]); await wait(500);
    const c = await snap(); await p.evaluate(([k, ms]) => window.v2.keys(k, ms), [keys, ms]); const e = await snap();
    const B = e.hud.probe, bd = { x: B.bigPlayer.x - c.hud.probe.bigPlayer.x, y: B.bigPlayer.y - c.hud.probe.bigPlayer.y }, barrow = dirOf(B.bigArrow);
    ok(label + ' ' + dir + ': big map, arrow position moved the way the arrow points', Math.hypot(bd.x, bd.y) > 2 && cosAng(bd, barrow) > 0.97, 'shift ' + Math.hypot(bd.x, bd.y).toFixed(1) + ' px, cos ' + cosAng(bd, barrow).toFixed(3));
    ok(label + ' ' + dir + ': big map, arrow and movement point to ' + dir + ' on a north-up map', cosAng(barrow, want) > 0.97 && cosAng(bd, want) > 0.97, 'arrow cos ' + cosAng(barrow, want).toFixed(3) + ', shift cos ' + cosAng(bd, want).toFixed(3));
    await p.evaluate(() => window.v2.toggleMap());
  }

  // ---------- 1. start values ----------
  let s = await snap();
  ok('start: money', s.hud.money === '₹2,000', s.hud.money); ok('start: area', s.hud.area === 'Andheri West', s.hud.area); ok('start: mode', s.hud.mode === 'Day · On foot', s.hud.mode);
  const overlaps = async (state) => {
    const r = await p.evaluate(() => {
      const sels = ['#v2-status', '#v2-map', '#v2-bar', '#v2-stick', '#v2-act', '#v2-hint', '#v2-run', '#v2-help', '#v2-helpbtn', '#v2-card', '#v2-drive .dv', '#v2-bigmap'];
      const out = [];
      for (const sel of sels) for (const el of document.querySelectorAll(sel)) {
        const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || el.hidden) continue;
        if ((sel === '#v2-help' || sel === '#v2-card') && !el.classList.contains('on')) continue;
        const b = el.getBoundingClientRect(); if (b.width < 2 || b.height < 2) continue;
        out.push({ id: el.id || sel + ':' + (el.id || el.textContent.trim()), l: b.left, t: b.top, r: b.right, b: b.bottom });
      }
      return out;
    });
    const bad = [];
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
      const a = r[i], b = r[j]; if ((a.id === 'v2-bigmap' || b.id === 'v2-bigmap') && !V.touch) continue;   // desktop: the big map is a deliberate overlay; on phones it must not cover any control
      if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) bad.push(a.id + ' x ' + b.id);
    }
    const off = r.filter(e => e.l < -1 || e.t < -1 || e.r > V.w + 1 || e.b > V.h + 1).map(e => e.id);
    ok('no overlaps, ' + state, bad.length === 0 && off.length === 0, bad.concat(off.map(x => 'offscreen ' + x)).join('; ') || r.map(e => e.id).join(' '));
  };
  await overlaps('start (' + (V.touch ? 'hint card' : 'help panel') + ' showing)');
  await p.screenshot({ path: SHOT + 'start-' + tag + '.png' });

  // ---------- walk west from Andheri to Juhu Road with held keys ----------
  await p.evaluate(() => window.v2.tp(-36, 0.6, -Math.PI / 2)); await wait(400);
  await p.evaluate(() => window.v2.keys(['ShiftLeft', 'KeyW'], 4200)); s = await snap();
  ok('walk: area is Juhu Road after walking west', s.hud.area === 'Juhu Road', s.hud.area + ' at x=' + s.pos.x);
  await overlaps('on foot running (RUN badge)');
  await p.screenshot({ path: SHOT + 'walk-juhu-road-' + tag + '.png' });
  for (let i = 0; i < 20 && s.pos.x > -88.5; i++) { await p.evaluate(() => window.v2.keys(['ShiftLeft', 'KeyW'], 500)); s = await snap(); }
  await wait(300); s = await snap();
  ok('walk: reached the auto on Juhu Road', s.near, 'x=' + s.pos.x + ' z=' + s.pos.z);
  await overlaps('near an auto (Get in)');
  await p.screenshot({ path: SHOT + 'near-auto-' + tag + '.png' });
  // get in with the real button (touch: Get in) or the E key
  if (V.touch) { const bb = await p.locator('#v2-act').boundingBox(); await p.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2); } else await p.keyboard.press('KeyE');
  await wait(600); s = await snap();
  ok('drive: got in', s.driving, '');
  await p.evaluate(() => window.v2.tp(-90, 0.3, -Math.PI / 2)); await wait(400);

  // ---------- drive west to Juhu Beach ----------
  let t = 0, maxKmh = 0, kmhOk = true;
  while (t < 12000) {
    await p.evaluate(() => window.v2.keys(['KeyW'], 250)); t += 250; s = await snap();
    const car = Math.round(Math.abs(s.car.v) * 3.6); maxKmh = Math.max(maxKmh, s.hud.kmh);
    if (Math.abs(s.hud.kmh - car) > 4 && s.hud.speed) kmhOk = false;
    if (s.hud.area === 'Juhu Beach' || s.pos.x < -144) break;
  }
  ok('drive: mode reads Driving with a speed', s.hud.mode === 'Day · Driving' && /km\/h/.test(s.hud.speed) && maxKmh > 10, s.hud.mode + ' | ' + s.hud.speed + ' | max ' + maxKmh);
  ok('drive: km/h matches the auto', kmhOk, 'hud ' + s.hud.kmh + ' vs auto ' + (Math.abs(s.car.v) * 3.6).toFixed(1));
  ok('drive: area is Juhu Beach', s.hud.area === 'Juhu Beach', s.hud.area + ' at x=' + s.pos.x);
  await p.screenshot({ path: SHOT + 'drive-beach-' + tag + '.png' });
  await overlaps('driving (' + (V.touch ? 'driving buttons' : 'car help panel') + ')');
  await p.evaluate(() => window.v2.toggleMap()); await wait(300);
  await p.screenshot({ path: SHOT + 'bigmap-beach-' + tag + '.png' });
  await overlaps('driving with the big map open (map overlay excluded)');
  await p.evaluate(() => window.v2.toggleMap());

  // ---------- 2. direction tests: driving (still in the auto), then on foot ----------
  const P = { N: [0, 25], E: [-30, 0], S: [0, -30], W: [-20, 0] };
  for (const d of ['N', 'E', 'S', 'W']) await moveTest('driving', d, P[d][0], P[d][1], ['KeyW'], 1500);
  await p.screenshot({ path: SHOT + 'drive-west-' + tag + '.png' });
  for (let i = 0; i < 20 && Math.abs(s.car.v) > 0.8; i++) { await p.evaluate(() => window.v2.keys(['Space'], 150)); s = await snap(); }   // brake to a stop (held Space would reverse) before getting out
  await p.evaluate(() => window.v2.interact()); await wait(600); s = await snap();
  ok('drive: got out (on foot again)', !s.driving && s.hud.mode === 'Day · On foot', s.hud.mode);
  const F = { N: [0, 20], E: [-30, 0.6], S: [0, -25], W: [-20, 0.6] };
  for (const d of ['N', 'E', 'S', 'W']) await moveTest('on foot', d, F[d][0], F[d][1], ['ShiftLeft', 'KeyW'], 1500);

  // ---------- yellow dots are painted where the matrices say the autos are (4 headings, auto stand) ----------
  const autos = await p.evaluate(() => window.v2.autos());
  for (const d of ['N', 'E', 'S', 'W']) {
    await p.evaluate(([y]) => window.v2.tp(-45, 0.6, y), [YAW[d]]); await wait(500);
    s = await snap(); const R = s.hud.probe, L = R.roundLayer, half = R.size / 2; let n = 0, hit = 0; const miss = [];
    for (const a of autos) {
      if (!a.parked) continue; const q = pt(L, a.x, a.z), cx = q.x / R.dpr, cy = q.y / R.dpr;
      if (Math.hypot(cx - half, cy - half) > half - 8) continue; n++;
      const px = await pixel('#v2-map canvas', cx, cy, R.dpr); if (yellow(px)) hit++; else miss.push(JSON.stringify([a.x, a.z, px]));
    }
    ok('round map ' + d + ': yellow dots painted on every parked auto in view', n >= 3 && hit === n, hit + '/' + n + (miss.length ? ' miss ' + miss.join(' ') : ''));
  }
  await p.evaluate(() => window.v2.toggleMap()); await wait(300); s = await snap();
  {
    const R = s.hud.probe, k = R.bigW / MW; let n = 0, hit = 0;
    for (const a of autos) { if (!a.parked) continue; n++; const px = await pixel('#v2-bigmap canvas', (a.x - X0) * k, (a.z - Z0) * k, R.dpr); if (yellow(px)) hit++; }
    ok('big map: yellow dots painted on every parked auto (positions from world metres)', n >= 7 && hit === n, hit + '/' + n);
  }
  await p.evaluate(() => window.v2.toggleMap());

  // ---------- arrow with the camera turned away from the heading ----------
  await p.evaluate(() => window.v2.tp(-25.5, 0.6, 0)); await wait(300);       // faces south
  await p.evaluate(() => window.v2.camYaw(0)); await wait(300);
  await p.evaluate(() => window.v2.tp(-25.5, 0.6, -Math.PI / 2)); await p.evaluate(() => window.v2.camYaw(0)); await wait(400);   // player faces west, camera looks south
  s = await snap(); { const a = dirOf(s.hud.probe.roundArrow); ok('round map: player faces the camera\'s right, arrow points right', a.x > 0.97 * Math.hypot(a.x, a.y), 'arrow (' + a.x.toFixed(2) + ',' + a.y.toFixed(2) + '), yaw ' + s.yaw + ' cam ' + s.camYaw); }
  await p.evaluate(() => window.v2.camYaw(Math.PI)); await wait(400);   // camera looks north: west is now on the camera's left
  s = await snap(); { const a = dirOf(s.hud.probe.roundArrow); ok('round map: camera turned round, arrow points left', a.x < -0.97 * Math.hypot(a.x, a.y), 'arrow (' + a.x.toFixed(2) + ',' + a.y.toFixed(2) + ')'); }
  await p.evaluate(() => window.v2.camYaw(-Math.PI / 2)); await wait(400);   // camera looks west, same as the player
  s = await snap(); { const a = dirOf(s.hud.probe.roundArrow); ok('round map: camera and player both face west, arrow points up', a.y < -0.97 * Math.hypot(a.x, a.y), 'arrow (' + a.x.toFixed(2) + ',' + a.y.toFixed(2) + ')'); }

  // ---------- big map open and close ----------
  const tap = async (sel) => { const bb = await p.locator(sel).boundingBox(); const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2; if (V.touch) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y); await wait(250); };
  const isBig = async () => (await snap()).hud.big && await p.locator('#v2-bigmap').isVisible();
  await tap('#v2-map'); ok('big map: tap the minimap opens it', await isBig(), '');
  await p.screenshot({ path: SHOT + 'bigmap-andheri-' + tag + '.png' });
  const bb = await p.locator('#v2-bigmap').boundingBox();
  ok('big map: fits inside the window', bb.x >= 0 && bb.y >= 0 && bb.x + bb.width <= V.w && bb.y + bb.height <= V.h, JSON.stringify(bb));
  await tap('#v2-bigmap'); ok('big map: tap the map closes it', !(await isBig()), '');
  await tap('#v2-map'); await tap('#v2-map'); ok('big map: tap the minimap again closes it', !(await isBig()), '');
  if (!V.touch) { await p.keyboard.press('KeyM'); await wait(250); const o = await isBig(); await p.keyboard.press('KeyM'); await wait(250); ok('big map: M opens and closes it', o && !(await isBig()), ''); }

  // ---------- resize mid-session ----------
  await tap('#v2-map'); await p.setViewportSize({ width: V.h, height: V.w }); await wait(600);
  { const b2 = await p.locator('#v2-bigmap').boundingBox(), m2 = await p.locator('#v2-map').boundingBox(), cvs = await p.evaluate(() => { const c = renderer_canvas(); return c; function renderer_canvas() { const c = document.querySelector('canvas'); return [c.width, c.height, innerWidth, innerHeight, c.clientWidth, c.clientHeight]; } });
    ok('resize (' + V.h + 'x' + V.w + '): big map still fits', b2.x >= 0 && b2.y >= 0 && b2.x + b2.width <= V.h + 1 && b2.y + b2.height <= V.w + 1, JSON.stringify(b2));
    ok('resize: minimap inside the window', m2.x >= 0 && m2.y >= 0 && m2.x + m2.width <= V.h + 1 && m2.y + m2.height <= V.w + 1, JSON.stringify(m2));
    ok('resize: canvas fills the window', cvs[4] === cvs[2] && cvs[5] === cvs[3], JSON.stringify(cvs)); }
  await p.screenshot({ path: SHOT + 'resized-bigmap-' + V.h + 'x' + V.w + '.png' });
  await tap('#v2-bigmap'); await wait(300);
  const wasW = V.w, wasH = V.h; V.w = wasH; V.h = wasW; await overlaps('after resize to ' + V.w + 'x' + V.h + ' (running overlaps in the swapped window)'); V.w = wasW; V.h = wasH;
  await p.screenshot({ path: SHOT + 'resized-' + wasH + 'x' + wasW + '.png' });
  await p.setViewportSize({ width: V.w, height: V.h }); await wait(600);
  { const m3 = await p.locator('#v2-map').boundingBox(); ok('resize back: minimap in place', m3.x + m3.width <= V.w + 1 && m3.y + m3.height <= V.h + 1, JSON.stringify(m3)); }
  await overlaps('after resizing back');

  // ---------- budgets ----------
  await p.evaluate(() => window.v2.tp(-36, 0.6, Math.PI / 2)); await p.evaluate(() => window.v2.setTime('night')); await wait(1000);
  const info = await p.evaluate(() => window.v2.info()), st = (await snap()).hud.stats;
  ok('draw calls <= 150', info.calls <= 150, info.calls); ok('triangles <= 500k', info.triangles <= 500000, info.triangles);
  ok('map cost < 1 ms per frame', st.avgMs < 1, JSON.stringify(st));
  ok('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  notes.fails = results.filter(r => !r.pass).length; notes.total = results.length; notes.info = info;
  await ctx.close();
  return { view: tag, notes, fails: results.filter(r => !r.pass), all: results.map(r => (r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.info !== '' ? '  [' + r.info + ']' : '')) };
}
