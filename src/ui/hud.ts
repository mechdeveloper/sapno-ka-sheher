// HUD markup (element ids used by src/world are kept) and its binding to GameState.
import { bus } from '../types/events';
import { $, st, inRoom, emitPending, toast } from './ctx';
import { PLACE_NAME, rs } from './data';
import { returnToTitle } from './title';

const REACTIONS = ['\u{1F602}', '\u{1F44F}', '\u2764\uFE0F', '\u{1F525}', '\u{1F64F}'];

const MARKUP = `<div class="hud" id="hud">
<div class="row"><span class="place" id="placeName">Andheri West</span>
<span class="chip" id="hMoney" title="Money">\u20B92,000</span>
<span class="chip" id="hEnergy" title="Energy">Energy <span class="bar"><i id="hBar"></i></span> <span id="hEn">80</span></span>
<span class="chip" id="hRep" title="Reputation">Rep 0</span>
<button class="chip tb" id="timeBtn" type="button" title="Time of day">Morning</button>
<button class="chip tb" id="rainBtn" type="button">Monsoon: off</button>
<button class="chip tb" id="hRoom" type="button" hidden>Room</button></div>
<div class="row"><button class="btn b1" id="mapBtn" type="button">City map</button>
<button class="btn b2" id="actBtn" type="button">Kuch karo</button>
<button class="btn b2" id="perfBtn" type="button" aria-pressed="false">Performance: off</button>
<button class="btn b2" id="fs" type="button">Full screen</button>
<button class="btn b2" id="endBtn" type="button">End my story</button>
<button class="btn b2" id="leaveBtn" type="button" hidden>Leave</button></div>
</div>
<div id="uiLay"></div>
<button class="react" id="reactBtn" type="button" aria-label="Reactions" aria-expanded="false">\u{1F60A}</button>
<div class="reactpop" id="reactPop" hidden role="group" aria-label="Reactions">${REACTIONS.map((e) => `<button type="button" data-e="${e}" aria-label="React ${e}">${e}</button>`).join('')}</div>
<div id="recon" role="status" hidden>Reconnecting\u2026</div>
<div id="lay"></div>
<button class="talk" id="talk" type="button">Talk</button>
<section class="sheet" id="sheet" aria-label="Conversation">
<div class="sh"><span class="av" id="av"></span><div><b id="who">Raju</b><small id="role">Chaiwala</small></div><button class="x" id="close" type="button" aria-label="Close conversation">\u2715</button></div>
<div class="msgs" id="msgs"></div>
<form id="f"><label for="q" style="position:absolute;left:-9999px">Say something</label><input id="q" maxlength="200" placeholder="Say anything\u2026" autocomplete="off"><button class="go" aria-label="Send">\u2192</button></form>
<div class="chips" id="chips"></div>
</section>
<p class="hint" id="hint">Tap to walk \u00B7 drag to look around \u00B7 tap people or shop signs \u00B7 circle map to travel \u00B7 laptop: WASD, Shift to run, Q/E to turn, scroll to zoom</p>
<button class="btn b2 snd" id="snd" type="button">Sound on</button>`;

export function mountUI() { document.body.insertAdjacentHTML('beforeend', MARKUP); }

export function initHud(opts: { openRoom: () => void; openAction: () => void }) {
  $('hRoom').addEventListener('click', opts.openRoom);
  $('actBtn').addEventListener('click', opts.openAction);
  const perf = $('perfBtn');
  perf.addEventListener('click', () => {
    const on = !st().performanceMode;
    emitPending('perf.set', { on });
    perf.setAttribute('aria-pressed', String(on)); perf.textContent = 'Performance: ' + (on ? 'on' : 'off');
    toast(on ? 'Performance mode on: halka phulka' : 'Performance mode off: full masala', 'info', 2200);
  });
  const rb = $('reactBtn'), rp = $('reactPop');
  const closeReact = () => { rp.hidden = true; rb.setAttribute('aria-expanded', 'false'); };
  rb.addEventListener('click', (e) => { e.stopPropagation(); rp.hidden = !rp.hidden; rb.setAttribute('aria-expanded', String(!rp.hidden)); });
  rp.addEventListener('click', (e: any) => {
    const b = e.target.closest('[data-e]'); if (!b) return;
    bus.emit('chat.send', { text: b.dataset.e }); closeReact();
    if (!inRoom()) toast(b.dataset.e, 'info', 1200);
  });
  document.addEventListener('click', (e: any) => { if (!rp.hidden && !e.target.closest('#reactPop')) closeReact(); });
  let armed = 0, armT: any;
  const end = $('endBtn');
  end.addEventListener('click', () => {
    const label = inRoom() ? 'End the day' : 'End my story';
    if (!armed) {
      armed = 1; end.textContent = inRoom() ? 'Tap again to end the day' : 'Tap again to end my story'; end.classList.add('warn');
      armT = setTimeout(() => { armed = 0; end.classList.remove('warn'); end.textContent = label; }, 4000);
      return;
    }
    clearTimeout(armT); armed = 0; end.classList.remove('warn'); end.textContent = label;
    bus.emit('day.end', {});
  });
  $('leaveBtn').addEventListener('click', () => {
    if (document.getElementById('leaveAsk')) return;
    const wrap = document.createElement('div');
    wrap.className = 'modal'; wrap.id = 'leaveAsk';
    wrap.innerHTML = '<div class="card" role="dialog" aria-label="Leave this city?"><b>Leave this city?</b><p class="sub small">Aap room chhod denge. Dobara judne ke liye code chahiye.</p><div class="inrow"><button class="btn big b1" id="leaveYes" type="button">Yes</button><button class="btn big b2" id="leaveNo" type="button">No</button></div></div>';
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.addEventListener('click', (e: any) => { if (e.target === wrap) close(); });
    $('leaveNo').addEventListener('click', close);
    $('leaveYes').addEventListener('click', () => {
      close();
      bus.emit('room.leave', {}); // net: closes the socket with the leave code and clears sapno.room.<clientId>; systems resets room state
      returnToTitle();
    });
  });
  bus.on('net.status', ({ status }: any) => { const r = $('recon'); r.hidden = !(status === 'reconnecting' || status === 'connecting'); r.textContent = status === 'connecting' ? 'Connecting\u2026' : 'Reconnecting\u2026'; });
  bus.on('state.changed', render);
  bus.on('net.players', render);
  bus.on('net.welcome', render);
  bus.on('net.time', render);
  addEventListener('resize', render);
  setInterval(render, 1000); // keeps the time chip in step with the world's own writes
  render();
}

let lastMoney = -1;
export function render() {
  const s = st();
  $('hMoney').textContent = rs(s.money);
  if (lastMoney >= 0 && s.money !== lastMoney) { const m = $('hMoney'); m.classList.remove('pulse'); void m.offsetWidth; m.classList.add('pulse'); }
  lastMoney = s.money;
  const e = Math.max(0, Math.min(100, Math.round(s.energy)));
  ($('hBar') as HTMLElement).style.width = e + '%';
  ($('hBar') as HTMLElement).style.background = e < 25 ? '#E4572E' : '#5DCAA5';
  $('hEn').textContent = String(e);
  $('hRep').textContent = 'Rep ' + Math.round(s.reputation);
  $('timeBtn').textContent = s.timeOfDay;
  if (PLACE_NAME[s.place]) $('placeName').textContent = PLACE_NAME[s.place];
  const perf = $('perfBtn');
  perf.setAttribute('aria-pressed', String(!!s.performanceMode)); perf.textContent = 'Performance: ' + (s.performanceMode ? 'on' : 'off');
  const room = $('hRoom');
  const inR = inRoom();
  room.hidden = !inR;
  if (inR) { const n = s.players.filter((p) => p.online !== false).length || s.players.length || 1; room.textContent = `${s.roomCode} \u00B7 ${n} player${n === 1 ? '' : 's'}`; }
  const end = $('endBtn');
  const showEnd = !inR || s.isHost;
  end.hidden = !showEnd;
  $('leaveBtn').hidden = !inR;
  if (!end.classList.contains('warn')) end.textContent = inR ? 'End the day' : 'End my story';
}
