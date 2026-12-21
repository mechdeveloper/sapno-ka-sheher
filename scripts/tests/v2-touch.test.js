// v2 touch controls test. Run it through the Playwright MCP tool:  browser_run_code_unsafe { filename: "scripts/tests/v2-touch.test.js" }
// (or paste the function into any Playwright script). Needs `npm run dev` on http://localhost:5173.
// Three isolated browser contexts, each must pass the same checks:
//   A  synthetic Pointer Events only   (pointerType 'touch', no Touch Events)   -> devices that never send Touch Events
//   B  synthetic Touch Events only     (touchstart / touchmove / touchend)       -> what iOS Safari always sends
//   C  real touches from the browser   (CDP Input.dispatchTouchEvent: both Touch and Pointer Events, like a finger)
// Checks: stick walks the player, a full push sets run, a second finger turns the camera by dx * 0.006 while the stick is
// held, releasing zeroes the input, the ?touchdebug=1 overlay shows events, and the page logged no errors.
async (page) => {
  const BASE = 'http://localhost:5173/v2/?test=1&touch=1&perf=1&time=day&touchdebug=1';
  const browser = page.context().browser();
  const results = [];
  const check = (name, ok, detail) => results.push({ name, pass: !!ok, detail });

  const scenarios = {
    A: { ctx: { viewport: { width: 390, height: 844 } }, kind: 'pointer' },
    B: { ctx: { viewport: { width: 390, height: 844 } }, kind: 'touch' },
    C: { ctx: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }, kind: 'cdp' },
  };

  for (const [label, sc] of Object.entries(scenarios)) {
    const ctx = await browser.newContext(sc.ctx), p = await ctx.newPage(), errors = [];
    p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await p.goto(BASE); await p.evaluate(() => window.v2.ready); await p.waitForTimeout(800);
    const cdp = sc.kind === 'cdp' ? await ctx.newCDPSession(p) : null;

    // one "finger" API for all three kinds: down(id,x,y) move(id,x,y) up(id)
    const fingers = {};
    const send = async (type, id, x, y) => {
      if (sc.kind === 'cdp') {
        if (type === 'down') fingers[id] = { x, y, id }; else if (type === 'move') fingers[id] = { x, y, id };
        const pts = Object.values(fingers);
        const t = type === 'down' ? 'touchStart' : type === 'move' ? 'touchMove' : 'touchEnd';
        if (type === 'up') { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); delete fingers[id]; if (Object.keys(fingers).length) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: Object.values(fingers) }); return; }
        await cdp.send('Input.dispatchTouchEvent', { type: t, touchPoints: pts });
      } else {
        await p.evaluate(([kind, type, id, x, y]) => {
          const c = document.querySelector('canvas');
          if (kind === 'pointer') {
            const name = { down: 'pointerdown', move: 'pointermove', up: 'pointerup' }[type];
            c.dispatchEvent(new PointerEvent(name, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, bubbles: true, cancelable: true }));
          } else {
            const name = { down: 'touchstart', move: 'touchmove', up: 'touchend' }[type];
            const t = new Touch({ identifier: id, target: c, clientX: x, clientY: y, pageX: x, pageY: y });
            c.dispatchEvent(new TouchEvent(name, { touches: type === 'up' ? [] : [t], targetTouches: type === 'up' ? [] : [t], changedTouches: [t], bubbles: true, cancelable: true }));
          }
        }, [sc.kind, type, id, x, y]);
      }
    };
    const st = () => p.evaluate(() => window.v2.state()), walk = () => p.evaluate(() => window.v2.walk());
    const tag = (s) => label + ' ' + s;

    // 1. partial push forward (up): walks east, speed about 0.55 * 2.2 m/s
    const a = await st();
    await send('down', 1, 90, 700); await send('move', 1, 90, 670);
    await p.waitForTimeout(1200);
    const w = await walk(), b = await st();
    check(tag('stick: moveY about 0.55 and the player walks east'), w.y > 0.4 && w.y < 0.7 && b.pos.x - a.pos.x > 0.8, { moveY: +w.y.toFixed(2), dx: +(b.pos.x - a.pos.x).toFixed(2) });
    // 2. full push: run
    await send('move', 1, 90, 640); await p.waitForTimeout(600);
    check(tag('full push sets run'), (await walk()).run === true, await walk());
    // 3. second finger in the right half looks around while the stick is held
    const yaw0 = (await st()).camYaw;
    await send('down', 2, 280, 400); await send('move', 2, 330, 420); await p.waitForTimeout(250);
    const dyaw = (await st()).camYaw - yaw0;
    check(tag('look finger turns the camera by -0.3 rad (50 px x 0.006) with the stick held'), Math.abs(dyaw + 0.3) < 0.02, { dyaw: +dyaw.toFixed(3) });
    // 4. release
    await send('up', 2, 330, 420); await send('up', 1, 90, 640); await p.waitForTimeout(400);
    const r = await walk();
    check(tag('release zeroes the input'), r.x === 0 && r.y === 0 && r.run === false, r);
    // 5. overlay
    const overlay = await p.evaluate(() => (document.getElementById('v2-touchdebug') || {}).textContent || '');
    check(tag('touchdebug overlay shows loop, events and the stick'), /playerUpdate [1-9]/.test(overlay) && /touch|pointer/.test(overlay.split('last events')[1] || ''), overlay.split('\n').slice(0, 4).join(' | '));
    check(tag('no page errors'), errors.length === 0, errors.slice(0, 3));
    await ctx.close();
  }
  const failed = results.filter((r) => !r.pass);
  return { passed: results.length - failed.length, failed: failed.length, results };
}
