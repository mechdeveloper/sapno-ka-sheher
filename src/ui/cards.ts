// Player card, incoming offer card (20 s ring), audition scoring, chat bubbles, city event banner, deal toasts.
import { bus } from '../types/events';
import type { OfferView } from '../types/GameState';
import type { PlaceId, PlayerInfo, RoleId } from '../types/net';
import { BALANCE } from '../systems/balance';
import { $, el, st, toast, isMe, playerName } from './ctx';
import { CHIPS, MAX_CHAT, OPEN_PLACES, PLACE_NAME, ROLES, clamp, esc, kindBlurb, oopsLine, rs, winLine, roleName, KIND_LABEL } from './data';

// Chat bubbles are drawn by the world (src/world/remote.ts); the UI no longer shows chat itself.
export const setChatAnchor = (_fn?: any) => {};

// ================= generic modal card helper
function openCard(cls: string, html: string): { wrap: HTMLElement; close: () => void } {
  const wrap = el('div', 'modal');
  wrap.innerHTML = `<div class="card ${cls}" role="dialog">${html}</div>`;
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('click', (e: any) => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
  return { wrap, close };
}
let playerCardClose: (() => void) | null = null;

// ================= player card
export function openPlayerCard(clientId: string) {
  const s = st();
  const p: PlayerInfo = s.players.find((x) => x.clientId === clientId);
  if (!p || isMe(clientId)) return;
  playerCardClose?.();
  const role = s.myRole as RoleId | null;
  const R = ROLES[p.role];
  const here = p.place === s.place;
  const act = role && role !== 'naya' ? ROLES[role].action : '';
  const placeOpts = OPEN_PLACES.filter((k) => k !== s.place).map((k) => `<option value="${k}">${PLACE_NAME[k]}</option>`).join('');
  const actionHTML = !act ? '' : `<div class="sec"><p class="lbl">${esc(act)}</p>${
    role === 'pappu' ? `<div class="ride"><label>Fare (\u20B9)<input id="pcPrice" type="number" inputmode="numeric" min="1" max="5000" value="120"></label><label>Drop at<select id="pcDest">${placeOpts}</select></label></div>` :
    role === 'raju' ? `<p class="sub small">${rs(-BALANCE.chai.money)} cutting chai, buyer gets +${BALANCE.chai.energy} energy.</p>` :
    role === 'sunita' ? `<p class="sub small">${rs(-BALANCE.vadapav.money)} vada pav, buyer gets +${BALANCE.vadapav.energy} energy.</p>` :
    `<p class="sub small">They give a filmy line, you score it 1 to 10. ${BALANCE.audition.passScore}+ pays ${rs(BALANCE.audition.pay)}.</p>`}
<button class="btn big b1" id="pcAct" type="button" ${here ? '' : 'disabled'}>${esc(act)}</button>${here ? '' : `<p class="sub small">${esc(p.name)} is in ${PLACE_NAME[p.place]}. Go there first.</p>`}</div>`;
  const { wrap, close } = openCard('pcard', `<div class="ch"><span class="av" style="background:${R?.col || '#888'}"></span><div><b>${esc(p.name)}</b><small>${roleName(p.role)}${R ? ' \u00B7 ' + R.title : ''}</small></div><button class="x" type="button" data-close aria-label="Close">\u2715</button></div>
<div class="sec"><p class="lbl">Chat</p><div class="chips wrapchips">${CHIPS.map((c) => `<button type="button" data-chip>${c}</button>`).join('')}</div>
<form id="pcForm" class="inrow"><label for="pcText" style="position:absolute;left:-9999px">Message</label><input id="pcText" maxlength="${MAX_CHAT}" placeholder="Say something (${MAX_CHAT} chars)" autocomplete="off"><button class="go" aria-label="Send">\u2192</button></form></div>${actionHTML}`);
  playerCardClose = close;
  const say = (text: string) => { text = text.trim().slice(0, MAX_CHAT); if (!text) return; bus.emit('chat.send', { text }); toast('Bol diya: ' + text, 'info', 1600); close(); };
  wrap.querySelectorAll('[data-chip]').forEach((b: any) => b.addEventListener('click', () => say(b.textContent)));
  wrap.querySelector('#pcForm').addEventListener('submit', (e) => { e.preventDefault(); say((wrap.querySelector('#pcText') as HTMLInputElement).value); });
  const ab = wrap.querySelector('#pcAct') as HTMLButtonElement;
  if (ab) ab.addEventListener('click', () => {
    let kind: any, price = 0, dest: PlaceId | undefined;
    if (role === 'raju') { kind = 'chai'; price = -BALANCE.chai.money; }
    else if (role === 'sunita') { kind = 'vadapav'; price = -BALANCE.vadapav.money; }
    else if (role === 'dolly') { kind = 'audition'; price = BALANCE.audition.pay; }
    else if (role === 'pappu') {
      kind = 'ride';
      price = clamp(Math.round(Number((wrap.querySelector('#pcPrice') as HTMLInputElement).value) || 0), BALANCE.price.min, BALANCE.price.max);
      dest = (wrap.querySelector('#pcDest') as HTMLSelectElement).value as PlaceId;
    } else return;
    bus.emit('offer.send', { to: clientId, kind, price, ...(dest ? { dest } : {}) });
    toast(`Offer bhej diya: ${p.name}`, 'info'); close();
  });
}

// ================= incoming offer card (20 s ring)
let offerEl: HTMLElement | null = null, offerId = '', offerTimer: any;
const seen = new Set<string>();

function offerText(o: OfferView): { title: string; line: string } {
  const who = o.from ? playerName(o.from) : (o.npcId || 'Someone');
  const dest = o.dest ? PLACE_NAME[o.dest] : '';
  switch (o.kind) {
    case 'chai': return { title: `${who} offers chai`, line: `Cutting chai for ${rs(o.price)}. Garam garam!` };
    case 'vadapav': return { title: `${who} offers vada pav`, line: `Vada pav for ${rs(o.price)}. Extra chutney free.` };
    case 'ride': return { title: `${who} offers a ride`, line: `Auto to ${dest || 'the next stop'} for ${rs(o.price)}.` };
    case 'audition': return { title: `${who} wants to audition you`, line: `Give one filmy line. Score ${BALANCE.audition.passScore}+ and you earn ${rs(BALANCE.audition.pay)}.` };
    default: return { title: `${who}: ${KIND_LABEL[o.kind] || o.kind}`, line: kindBlurb(o.kind, o.price, o.dest) };
  }
}

function hideOffer() { clearInterval(offerTimer); offerEl?.remove(); offerEl = null; offerId = ''; }

function showOffer(o: OfferView) {
  if (!o || seen.has(o.id)) return;
  seen.add(o.id);
  hideOffer();
  offerId = o.id;
  const { title, line } = offerText(o);
  const buyerPays = ['chai', 'vadapav', 'ride'].includes(o.kind);
  const broke = buyerPays && st().money < o.price;
  const total = BALANCE.room.offerExpirySec;
  const C = 2 * Math.PI * 22;
  offerEl = el('div', 'card offer');
  offerEl.setAttribute('role', 'alertdialog'); offerEl.setAttribute('aria-label', title);
  offerEl.innerHTML = `<div class="oh"><div class="rw"><svg class="ring" viewBox="0 0 54 54" aria-hidden="true"><circle cx="27" cy="27" r="22" class="bg"/><circle cx="27" cy="27" r="22" class="fg" id="ofRing" stroke-dasharray="${C}" stroke-dashoffset="0"/></svg><b class="secs" id="ofSecs">${total}</b></div>
<div><b class="t">${esc(title)}</b><small>${esc(line)}</small></div></div>
${o.kind === 'audition' ? `<input id="ofLine" maxlength="${MAX_CHAT}" placeholder="Apni filmy line (e.g. Mere paas maa hai)" autocomplete="off">` : ''}
${broke ? `<p class="err">Itne paise nahi hain. Need ${rs(o.price)}.</p>` : ''}
<div class="orow"><button class="btn big b1" id="ofYes" type="button" ${broke ? 'disabled' : ''}>Accept</button><button class="btn big b2" id="ofNo" type="button">Decline</button></div>`;
  document.body.appendChild(offerEl);
  const answer = (accept: boolean) => {
    const id = offerId; if (!id) return;
    const line = (offerEl.querySelector('#ofLine') as HTMLInputElement)?.value.trim();
    if (accept && o.kind === 'audition' && !line) { (offerEl.querySelector('#ofLine') as HTMLInputElement).focus(); return; }
    hideOffer();
    bus.emit('offer.answer', { offerId: id, accept, ...(accept && line ? { line } : {}) });
  };
  offerEl.querySelector('#ofYes').addEventListener('click', () => answer(true));
  offerEl.querySelector('#ofNo').addEventListener('click', () => answer(false));
  const t0 = performance.now();
  offerTimer = setInterval(() => {
    const left = Math.max(0, total - (performance.now() - t0) / 1000);
    const secs = document.getElementById('ofSecs'), ring = document.getElementById('ofRing');
    if (secs) secs.textContent = String(Math.ceil(left));
    if (ring) ring.setAttribute('stroke-dashoffset', String(C * (1 - left / total)));
    if (left <= 0) { hideOffer(); toast('Offer expire ho gaya', 'info'); }
  }, 200);
}

// ================= audition scoring (Dolly)
let scoreEl: HTMLElement | null = null;
function showScore(offerId: string, from: string, line: string) {
  scoreEl?.remove();
  scoreEl = el('div', 'card score');
  scoreEl.innerHTML = `<div class="ch"><b>Audition: ${esc(playerName(from))}</b></div><blockquote>\u201C${esc(line)}\u201D</blockquote><p class="lbl">Your score (${BALANCE.audition.passScore}+ gets them cast)</p>
<div class="grid10">${Array.from({ length: 10 }, (_, i) => `<button type="button" class="n" data-n="${i + 1}">${i + 1}</button>`).join('')}</div>`;
  document.body.appendChild(scoreEl);
  scoreEl.addEventListener('click', (e: any) => {
    const b = e.target.closest('.n'); if (!b) return;
    bus.emit('audition.score', { offerId, score: Number(b.dataset.n) });
    scoreEl.remove(); scoreEl = null; toast('Score bhej diya: ' + b.dataset.n, 'info');
  });
}

// ================= city event banner
let bannerT: any;
function showEvent(title: string, text: string) {
  const b = $('banner');
  b.innerHTML = `<small>City event</small><b>${esc(title)}</b><span>${esc(text)}</span>`;
  const hud = document.getElementById('hud');
  b.style.top = (hud ? Math.ceil(hud.getBoundingClientRect().bottom) + 8 : 72) + 'px';
  b.classList.add('on');
  clearTimeout(bannerT);
  bannerT = setTimeout(() => b.classList.remove('on'), 10000);
}

// ================= arrival prompt (3 chips) shown once after joining a room
let arriveEl: HTMLElement | null = null, arriveT: any;
function hideArrive() { clearTimeout(arriveT); arriveEl?.remove(); arriveEl = null; }
function showArrive() {
  hideArrive();
  if (!st().roomCode) return;
  arriveEl = el('div', 'card arrive');
  arriveEl.setAttribute('role', 'status');
  arriveEl.innerHTML = `<button class="x" type="button" data-x aria-label="Close">\u2715</button><b>Mumbai mein swagat hai!</b><small>Tap someone nearby, or say hello to the room.</small><div class="chips wrapchips">${CHIPS.map((c) => `<button type="button" data-chip>${c}</button>`).join('')}</div>`;
  document.body.appendChild(arriveEl);
  const hud = document.getElementById('hud');
  arriveEl.style.top = (hud ? Math.ceil(hud.getBoundingClientRect().bottom) + 8 : 72) + 'px';
  arriveEl.addEventListener('click', (e: any) => {
    const c = e.target.closest('[data-chip]');
    if (c) { bus.emit('chat.send', { text: c.textContent }); hideArrive(); }
    else if (e.target.closest('[data-x]')) hideArrive();
  });
  arriveT = setTimeout(hideArrive, 15000);
}

export function initCards() {
  bus.on('net.welcome', () => setTimeout(showArrive, 400));
  bus.on('room.leave', hideArrive);
  document.body.appendChild(el('div', 'banner')).id = 'banner';
  $('banner').addEventListener('click', () => $('banner').classList.remove('on'));
  bus.on('player.tap', ({ clientId }) => openPlayerCard(clientId));
  bus.on('net.offer', (m) => showOffer({ id: m.id, from: m.from, kind: m.kind, price: m.price, dest: m.dest }));
  for (const n of ['room.join', 'room.leave', 'net.welcome']) bus.on(n as any, () => seen.clear());
  bus.on('state.changed', () => { const o = st().incomingOffer; if (o && !seen.has(o.id)) showOffer(o); });
  bus.on('net.declined', (m) => { if (m.offerId === offerId) hideOffer(); toast(m.reason || 'Offer decline ho gaya. ' + oopsLine(), 'bad', 5000); });
  bus.on('net.audition_line', (m) => showScore(m.offerId, m.from, m.line));
  bus.on('net.event', (m) => showEvent(m.title, m.text));
  bus.on('net.deal', (m) => {
    if (m.offerId === offerId) hideOffer();
    const me = st().clientId;
    if (m.from !== me && m.to !== me) return;
    const other = playerName(m.from === me ? m.to : m.from);
    const pays = m.to === me && m.kind !== 'audition';
    const label = KIND_LABEL[m.kind] || m.kind;
    if (m.kind === 'audition') toast(m.to === me ? `${winLine()} Cast by ${other}! +${rs(m.effects?.money || BALANCE.audition.pay)}` : `${winLine()} ${other} is cast! You scored them well.`, 'good', 5000);
    else if (pays) toast(`${winLine()} ${label} from ${other}: -${rs(m.price)}`, 'good');
    else toast(`${winLine()} ${label} to ${other}: +${rs(m.price)}`, 'good');
  });
}
