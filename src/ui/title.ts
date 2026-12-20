// Title screen, room code + QR, name and role picker, and the in-game room sheet (code, QR, players).
import QRCode from 'qrcode';
import { bus } from '../types/events';
import type { PlayerInfo, RoleId } from '../types/net';
import { $, el, st, emitPending, roomLink, toast } from './ctx';
import { ROLES, ROLE_ORDER, PLACE_NAME, esc, roleName } from './data';

let root: HTMLElement;
let taken: Partial<Record<RoleId, string>> = {};
let sel: RoleId | null = null;
let joining = false;
let joinTimer: any;
let curCode = '';

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const makeCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

export const hideTitle = () => { if (root) root.style.display = 'none'; document.body.classList.remove('intitle'); };
export const showTitle = () => { if (root) root.style.display = 'flex'; document.body.classList.add('intitle'); };

/** Back to the home panel of the title screen (after leaving a room). Drops ?room=CODE so a reload stays on the title. */
export function returnToTitle() {
  history.replaceState(null, '', location.pathname + location.search.replace(/[?&]room=[^&]*/, '').replace(/^&/, '?'));
  document.querySelectorAll('.modal').forEach((m) => m.remove());
  home();
  showTitle();
}

/** Name of the player who holds a role (rolesTaken values may be a name or a clientId). */
function holder(role: RoleId): string {
  const v = taken[role];
  if (!v) return '';
  const p = st().players.find((x) => x.clientId === v);
  return p ? p.name : v;
}

export function initTitle() {
  root = el('section', 'title');
  root.id = 'title';
  root.setAttribute('aria-label', 'Sapno Ka Sheher');
  document.body.appendChild(root);
  document.body.classList.add('intitle');

  bus.on('net.players', (m) => { if (root.style.display === 'none' && !document.getElementById('pkRoles')) return; taken = m.rolesTaken || {}; refreshRoles(); });
  bus.on('net.welcome', (m) => { taken = m.rolesTaken || {}; clearTimeout(joinTimer); joining = false; hideTitle(); });
  bus.on('net.reject', (m) => {
    clearTimeout(joinTimer); joining = false;
    const e = document.getElementById('pkErr');
    if (e) e.textContent = m.reason || 'Room ne mana kar diya.';
    const go = document.getElementById('pkGo') as HTMLButtonElement;
    if (go) go.textContent = 'Enter the city';
    refreshRoles();
    if (curCode && root.style.display !== 'none') bus.emit('room.peek', { code: curCode });
  });
  // Anything that proves the game is running hides the title (test hooks skip the buttons).
  for (const n of ['travel', 'talk.reply', 'story.card', 'state.changed'] as const) {
    bus.on(n as any, () => { const s = st(); if (n !== 'state.changed' || s.netStatus === 'online') hideTitle(); });
  }

  const q = new URLSearchParams(location.search).get('room');
  if (q && /^[A-Za-z0-9]{4,6}$/.test(q)) showPicker(q.toUpperCase(), false); else home();
}

function home(err = '') {
  root.innerHTML = `<div class="rainbg" aria-hidden="true"></div><div class="skyline" aria-hidden="true"></div>
<div class="tin"><p class="kick">Mumbai \u00B7 ek din, ek saath</p>
<h1 aria-label="Sapno Ka Sheher"><span aria-hidden="true">Sapno Ka <br>Sheher</span></h1>
<p class="sub">City of Dreams. Send a link, pick who you are in Mumbai and live one day together. Whoever isn't a player is Claude.</p>
<div class="tbtns">
<button class="btn big b1" id="tCreate" type="button">Create a city</button>
<form class="joinrow" id="tJoin"><input id="tCode" maxlength="6" placeholder="CODE" size="6" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-label="Room code"><button class="btn big b2" type="submit">Join</button></form>
<button class="btn big b2" id="tSolo" type="button">Play solo</button></div>
<p class="err" id="tErr" role="alert">${esc(err)}</p>
<label class="demo"><input type="checkbox" id="tDemo"> Demo mode (income x3)</label></div>`;
  $('tCreate').addEventListener('click', () => { bus.emit('room.create', {}); showPicker(st().roomCode || makeCode(), true); });
  const code = $('tCode') as HTMLInputElement;
  code.addEventListener('input', () => { code.value = code.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase(); });
  $('tJoin').addEventListener('submit', (e) => {
    e.preventDefault();
    if (code.value.length < 4) { $('tErr').textContent = 'Code kam se kam 4 akshar ka hota hai, jaise CHAI.'; code.focus(); return; }
    showPicker(code.value.toUpperCase(), false);
  });
  $('tSolo').addEventListener('click', () => {
    emitPending('game.new', { demoMode: (document.getElementById('tDemo') as HTMLInputElement).checked });
    hideTitle();
  });
}

function rolesHTML() {
  return ROLE_ORDER.map((r) => {
    const R = ROLES[r];
    return `<button type="button" class="role" data-r="${r}" style="--rc:${R.col}"><i class="dot"></i><span><b>${R.name}</b><small>${R.title}</small></span><em></em></button>`;
  }).join('');
}

function showPicker(code: string, isHost: boolean) {
  curCode = code; sel = null; joining = false; taken = {};
  const link = roomLink(code);
  const saved = localStorage.getItem('sapno.name') || '';
  root.innerHTML = `<div class="rainbg" aria-hidden="true"></div><div class="skyline" aria-hidden="true"></div>
<div class="tin wide"><button class="back" id="pkBack" type="button">\u2190 Back</button>
<div class="split">
<div class="codebox"><p class="kick">${isHost ? 'Your city is ready' : 'Joining city'}</p>
<div class="bigcode" aria-label="Room code ${code.split('').join(' ')}">${code}</div>
${isHost ? `<img class="qr" id="pkQr" alt="QR code to join room ${code}" width="220" height="220"><p class="link">${esc(link)}</p><button class="btn b2" id="pkCopy" type="button">Copy link</button><p class="sub small">Friends scan this on their phones.</p>` : `<p class="sub small">Pick who you are in Mumbai.</p>`}</div>
<form class="picker" id="pkForm" autocomplete="off"><label for="pkName">Your name</label>
<input id="pkName" maxlength="16" placeholder="Naam kya hai?" value="${esc(saved)}">
<p class="lbl">Who are you in Mumbai?</p><div class="roles" id="pkRoles">${rolesHTML()}</div>
<p class="err" id="pkErr" role="alert"></p>
<button class="btn big b1" id="pkGo" type="submit" disabled>Enter the city</button></form>
</div></div>`;
  if (isHost) QRCode.toDataURL(link, { margin: 1, width: 440, color: { dark: '#0b0e26', light: '#F4F1EA' } }).then((u) => { const i = document.getElementById('pkQr') as HTMLImageElement; if (i) i.src = u; }).catch(() => {});
  $('pkBack').addEventListener('click', () => { if (isHost) bus.emit('room.leave', {}); history.replaceState(null, '', location.pathname + location.search.replace(/[?&]room=[^&]*/, '').replace(/^&/, '?')); home(); });
  const copy = document.getElementById('pkCopy');
  if (copy) copy.addEventListener('click', () => navigator.clipboard?.writeText(link).then(() => toast('Link copy ho gaya', 'good', 1800)).catch(() => {}));
  $('pkRoles').addEventListener('click', (e: any) => {
    const b = e.target.closest('.role'); if (!b || b.disabled) return;
    sel = b.dataset.r; refreshRoles();
  });
  $('pkName').addEventListener('input', refreshRoles);
  $('pkForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = ($('pkName') as HTMLInputElement).value.trim().slice(0, 16);
    if (!name || !sel || joining) return;
    localStorage.setItem('sapno.name', name);
    joining = true; $('pkErr').textContent = ''; $('pkGo').textContent = 'Joining\u2026'; refreshRoles();
    bus.emit('room.join', { code: curCode, name, role: sel });
    joinTimer = setTimeout(() => { joining = false; $('pkErr').textContent = 'Room se connect nahi ho paya. Code check karo ya dobara try karo.'; $('pkGo').textContent = 'Enter the city'; refreshRoles(); }, 12000);
  });
  refreshRoles();
  if (!isHost) bus.emit('room.peek', { code });
}

function refreshRoles() {
  const box = document.getElementById('pkRoles');
  if (!box) return;
  if (sel && ROLES[sel] && sel !== 'naya' && taken[sel]) sel = null;
  box.querySelectorAll('.role').forEach((b: any) => {
    const r = b.dataset.r as RoleId;
    const who = r !== 'naya' && taken[r] ? holder(r) : '';
    b.disabled = !!who || joining;
    b.classList.toggle('taken', !!who);
    b.classList.toggle('on', sel === r);
    b.setAttribute('aria-pressed', String(sel === r));
    b.querySelector('em').textContent = who ? 'Taken \u00B7 ' + who : sel === r ? 'Selected' : r === 'naya' ? 'Open to all' : 'Open';
  });
  const go = document.getElementById('pkGo') as HTMLButtonElement;
  const name = (document.getElementById('pkName') as HTMLInputElement)?.value.trim();
  if (go) go.disabled = !sel || !name || joining;
}

// ---- in-game room sheet: code, QR, players (tap a player to open their card)
export function openRoomSheet() {
  const s = st();
  if (!s.roomCode) return;
  const link = roomLink(s.roomCode);
  const wrap = el('div', 'modal');
  const rows = s.players.map((p: PlayerInfo) => {
    const me = p.clientId === s.clientId;
    return `<button type="button" class="prow" data-id="${esc(p.clientId)}" ${me ? 'disabled' : ''}><i class="dot" style="background:${ROLES[p.role]?.col || '#888'}"></i><span><b>${esc(p.name)}${me ? ' (you)' : ''}${p.isHost ? ' \u00B7 host' : ''}</b><small>${roleName(p.role)} \u00B7 ${PLACE_NAME[p.place] || ''}${p.online === false ? ' \u00B7 offline' : ''}</small></span></button>`;
  }).join('');
  wrap.innerHTML = `<div class="card roomsheet" role="dialog" aria-label="Room ${esc(s.roomCode)}"><div class="ch"><b>City ${esc(s.roomCode)}</b><button class="x" type="button" aria-label="Close">\u2715</button></div>
<div class="rs"><div class="rq"><img class="qr" id="rsQr" alt="QR code for room ${esc(s.roomCode)}" width="180" height="180"><p class="link">${esc(link)}</p><button class="btn b2" id="rsCopy" type="button">Copy link</button></div>
<div class="plist"><p class="lbl">In this city (${s.players.length})</p>${rows || '<p class="sub small">Just you so far.</p>'}</div></div></div>`;
  document.body.appendChild(wrap);
  const close = () => wrap.remove();
  wrap.addEventListener('click', (e: any) => {
    if (e.target === wrap || e.target.closest('.x')) return close();
    const b = e.target.closest('.prow'); if (b && !b.disabled) { close(); bus.emit('player.tap', { clientId: b.dataset.id }); }
  });
  wrap.querySelector('#rsCopy').addEventListener('click', () => navigator.clipboard?.writeText(link).then(() => toast('Link copy ho gaya', 'good', 1800)).catch(() => {}));
  QRCode.toDataURL(link, { margin: 1, width: 360, color: { dark: '#0b0e26', light: '#F4F1EA' } }).then((u) => { (wrap.querySelector('#rsQr') as HTMLImageElement).src = u; }).catch(() => {});
}
