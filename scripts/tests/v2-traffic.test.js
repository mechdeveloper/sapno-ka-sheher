// v2 traffic test. Run through the Playwright MCP: browser_run_code_unsafe { filename: "scripts/tests/v2-traffic.test.js" }
// Needs `npm run dev` on http://localhost:5173. Takes about two minutes.
// 1. 10 simulated minutes (12 and 8 vehicles): no overlaps, nothing off the asphalt, nothing stuck over 20 s, no jumps.
// 2. 2 simulated minutes with the player standing at the start: traffic flows past, nothing stops or honks for them.
// 3. Real controls, in real time: standing in the road, the auto blocking a lane for 30 s, ramming a vehicle.
async (page) => {
  const b = page.context().browser(), errors = [], out = {};
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
  const load = async () => { await p.goto('http://localhost:5173/v2/?test=1&time=day'); await p.waitForFunction(() => window.v2); await p.evaluate(() => window.v2.ready); await p.waitForTimeout(1000); };
  await load();
  const sim = (s, n, withPlayer, seed, dt) => p.evaluate((a) => window.v2.trafficSim(...a), [s, n, withPlayer, seed, dt]);
  out.desktop10min = await sim(600, 'desktop', false);
  out.phone10min = await sim(600, 'phone', false);
  out.start2min = await sim(120, 'desktop', true);
  out.otherSeeds = [];
  for (const [seed, dt] of [[1, 1 / 30], [2, 1 / 60], [3, 1 / 20], [4, 1 / 30], [5, 1 / 30]]) {
    const r = await sim(600, 'desktop', false, seed, dt);
    out.otherSeeds.push({ seed, overlaps: r.overlaps, offRoad: r.offRoad, stuck: r.stuck, jumps: r.jumps, relocations: r.relocations, longestStop: r.longestStop, where: r.where.slice(0, 4) });
  }

  // ---- standing in the road ----
  const stats = () => p.evaluate(() => window.v2.trafficStats());
  const list = () => p.evaluate(() => window.v2.trafficList());
  const state = () => p.evaluate(() => window.v2.state());
  const watch = async (seconds) => {   // sample the traffic against the player every 250 ms
    let minGap = 99, stopped = 0, waiting = 0;
    for (let i = 0; i < seconds * 4; i++) {
      await p.waitForTimeout(250);
      const [l, s] = [await list(), await state()];
      for (const c of l) minGap = Math.min(minGap, Math.hypot(c.x - s.pos.x, c.z - s.pos.z));
      waiting = l.filter((c) => c.blocker === 'player' || c.blocker === 'auto').length; stopped = Math.max(stopped, waiting);
    }
    return { nearestCentre: +minGap.toFixed(2), mostStoppedForPlayer: stopped };
  };
  // the 30 s start once a vehicle has stopped for the player (traffic is sparse: one may take a while to arrive)
  const firstStop = (who) => p.waitForFunction((w) => window.v2.trafficList().some((c) => c.blocker === w && c.v < 0.1), who, { timeout: 90000 });
  await load();
  await p.evaluate(() => window.v2.tp(-20, -1, Math.PI / 2));   // middle of the eastbound lane
  const s0 = await stats();
  await firstStop('player');
  const inRoad = await watch(30), s1 = await stats(), pos = (await state()).pos;
  await p.evaluate(() => window.v2.tp(-30, -2.6, Math.PI / 2));
  await p.waitForTimeout(12000);
  out.standingInRoad = { ...inRoad, honks: s1.playerHonks - s0.playerHonks, playerPushedTo: pos, stillWaitingAfterLeaving: (await list()).filter((c) => c.blocker === 'player').length };

  // ---- the auto blocking a lane for 30 s ----
  await load();
  await p.evaluate(() => window.v2.tp(-21, 2.9, -Math.PI / 2)); await p.waitForTimeout(300);
  await p.evaluate(() => window.v2.interact()); await p.waitForTimeout(500);
  await p.evaluate(() => window.v2.tp(-60, -1, Math.PI / 2));   // across the eastbound lane of Juhu Road
  const a0 = await stats();
  await firstStop('auto');
  const blocked = await watch(30), a1 = await stats();
  await p.evaluate(() => window.v2.tp(-21, 2.9, -Math.PI / 2));
  await p.waitForTimeout(12000);
  out.autoInLane = { ...blocked, honks: a1.playerHonks - a0.playerHonks, stillWaitingAfterLeaving: (await list()).filter((c) => c.blocker === 'auto').length, autoMoved: (await state()).car };

  // ---- ram a vehicle: wait behind it in its lane, then drive into it ----
  await load();
  await p.evaluate(() => window.v2.tp(-21, 2.9, -Math.PI / 2)); await p.waitForTimeout(300);
  await p.evaluate(() => window.v2.interact()); await p.waitForTimeout(500);
  await p.evaluate(() => window.v2.tp(-70, -1, Math.PI / 2));   // traffic queues behind the auto
  await p.waitForFunction(() => window.v2.trafficList().some((c) => c.blocker === 'auto' && c.v < 0.1 && Math.abs(c.z + 1) < 0.3), null, { timeout: 90000 });
  await p.evaluate(() => window.v2.tp(-70, -1, -Math.PI / 2));   // turn to face it
  const h0 = await stats(); let top = 0, after = 99, impact = 0;
  await p.keyboard.down('KeyW');
  for (let i = 0; i < 80; i++) {
    await p.waitForTimeout(50);
    const s = await state(); impact = Math.max(impact, s.car.impact); if ((await stats()).hits > h0.hits) { after = s.car.v; break; } top = Math.max(top, s.car.v);
  }
  await p.keyboard.up('KeyW'); await p.waitForTimeout(300);
  const before = (await state()).car;
  await p.keyboard.down('KeyS'); await p.waitForTimeout(2500); await p.keyboard.up('KeyS');
  const back = (await state()).car;
  out.ram = { hits: (await stats()).hits - h0.hits, speedBefore: top, speedAfter: after, reversedMetres: +Math.hypot(back.x - before.x, back.z - before.z).toFixed(2) };
  await ctx.close();
  return { out, errors };
}
