// Room client: one WebSocket to the sapno-room Worker. Listens to bus intents, emits net.* events.
import { bus } from '../types/events';
import type { ClientMsg, PlaceId, RoleId, ServerMsg } from '../types/net';

const ROOM_URL: string = ((import.meta as any).env?.VITE_ROOM_URL || 'ws://localhost:8787').replace(/\/+$/, '');
const POS_INTERVAL_MS = 100;
const MAX_SENDS_PER_SEC = 18;
const GIVE_UP_MS = 75_000; // the room frees a dropped role after 60 s

let ws: WebSocket | null = null;
let code = '';
let joinInfo: { name: string; role: RoleId } | null = null;
let status: 'off' | 'connecting' | 'online' | 'reconnecting' = 'off';
let wantOnline = false;
let attempts = 0;
let firstDropAt = 0;
let retryTimer: any = null;
let pingTimer: any = null;
let lastPosAt = 0;
let lastPosMoving = false;
let sendWindow = { sec: 0, n: 0 };
let clientId = '';
let started = false;

export function getClientId(): string {
  if (clientId) return clientId;
  const cid = new URLSearchParams(location.search).get('cid');
  if (cid) { clientId = cid.slice(0, 64); return clientId; }
  try { clientId = localStorage.getItem('sapno.clientId') || ''; } catch { /* storage blocked */ }
  if (!clientId) {
    clientId = 'c' + Array.from(crypto.getRandomValues(new Uint8Array(8))).map((b) => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem('sapno.clientId', clientId); } catch { /* ignore */ }
  }
  return clientId;
}

export const isInRoom = () => status === 'online' || status === 'reconnecting' || status === 'connecting';
export const getRoomCode = () => code;

const savedKey = () => `sapno.room.${getClientId()}`;
function saveRoom() { try { localStorage.setItem(savedKey(), JSON.stringify({ code, name: joinInfo?.name, role: joinInfo?.role, at: Date.now() })); } catch { /* ignore */ } }
function clearSaved() { try { localStorage.removeItem(savedKey()); } catch { /* ignore */ } }
/** The room this clientId was last in, for rejoin after a reload. Cleared on leave, reject and give-up. */
export function getSavedRoom(): { code: string; name: string; role: RoleId } | null {
  try {
    const o = JSON.parse(localStorage.getItem(savedKey()) || 'null');
    if (!o || !o.code || !o.name || !o.role) return null;
    if (o.at && Date.now() - o.at > 6 * 3600_000) { clearSaved(); return null; } // a day is over long before this
    return o;
  } catch { return null; }
}

function setStatus(s: typeof status) {
  if (s === status) return;
  status = s;
  bus.emit('net.status', { status: s });
}

function send(msg: ClientMsg): boolean {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  const sec = Math.floor(Date.now() / 1000);
  if (sendWindow.sec !== sec) sendWindow = { sec, n: 0 };
  if (++sendWindow.n > MAX_SENDS_PER_SEC) return false;
  ws.send(JSON.stringify(msg));
  return true;
}

/** Report that a local action used up one time slot (the room also advances time itself on rides, auditions and jobs). */
export function sendTimeAdvance() { send({ type: 'time_advance' }); }

function clearTimers() {
  clearTimeout(retryTimer); clearInterval(pingTimer);
  retryTimer = null; pingTimer = null;
}

function connect() {
  if (!code || !joinInfo) return;
  clearTimers();
  const sock = new WebSocket(`${ROOM_URL}/room/${code}`);
  ws = sock;
  sock.onopen = () => {
    if (ws !== sock) return;
    send({ type: 'join', clientId: getClientId(), name: joinInfo!.name, role: joinInfo!.role });
    pingTimer = setInterval(() => { try { if (sock.readyState === WebSocket.OPEN) sock.send('ping'); } catch { /* ignore */ } }, 30_000);
  };
  sock.onmessage = (ev) => {
    if (ws !== sock || typeof ev.data !== 'string' || ev.data === 'pong') return;
    let m: ServerMsg;
    try { m = JSON.parse(ev.data); } catch { return; }
    dispatch(m);
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    clearInterval(pingTimer);
    if (!wantOnline) return;
    if (!firstDropAt) firstDropAt = Date.now();
    if (Date.now() - firstDropAt > GIVE_UP_MS) { wantOnline = false; firstDropAt = 0; clearSaved(); setStatus('off'); return; }
    setStatus('reconnecting');
    const delay = Math.min(8000, 500 * 2 ** attempts++) + Math.random() * 300;
    retryTimer = setTimeout(connect, delay);
  };
  sock.onerror = () => { /* onclose follows */ };
}

function dispatch(m: ServerMsg) {
  switch (m.type) {
    case 'welcome': saveRoom(); attempts = 0; firstDropAt = 0; setStatus('online'); bus.emit('net.welcome', m); break;
    case 'reject':
      wantOnline = false; clearTimers();
      try { ws?.close(); } catch { /* ignore */ }
      ws = null; code = ''; clearSaved();
      setStatus('off');
      bus.emit('net.reject', { reason: m.reason });
      break;
    case 'players': bus.emit('net.players', { players: m.players, rolesTaken: m.rolesTaken }); break;
    case 'stats': bus.emit('net.stats', m); break;
    case 'time': bus.emit('net.time', { timeOfDay: m.timeOfDay }); break;
    case 'pos': bus.emit('net.pos', m); break;
    case 'chat': bus.emit('net.chat', m); break;
    case 'offer': bus.emit('net.offer', m); break;
    case 'audition_line': bus.emit('net.audition_line', m); break;
    case 'deal': bus.emit('net.deal', m); break;
    case 'declined': bus.emit('net.declined', m); break;
    case 'travel': bus.emit('net.travel', m); break;
    case 'event_request': bus.emit('net.event_request', { recentDeals: m.recentDeals }); break;
    case 'event': bus.emit('net.event', { title: m.title, text: m.text, effects: m.effects }); break;
    case 'day_over': bus.emit('net.day_over', { logs: m.logs }); break;
    case 'newspaper': bus.emit('net.newspaper', { paper: m.paper }); break;
    case 'left': bus.emit('net.left', { clientId: m.clientId }); break;
  }
}

function leave() {
  wantOnline = false; clearTimers();
  const sock = ws; ws = null;
  clearSaved();
  try { sock?.close(4000, 'leave'); } catch { /* ignore */ }
  code = ''; joinInfo = null; attempts = 0; firstDropAt = 0;
  setStatus('off');
}

const peeking = new Set<string>();
function peek(c: string) {
  if (peeking.has(c)) return; // one read-only socket per code at a time
  peeking.add(c);
  const sock = new WebSocket(`${ROOM_URL}/room/${c}`);
  const done = () => { peeking.delete(c); clearTimeout(t); try { sock.close(); } catch { /* ignore */ } };
  const t = setTimeout(done, 15_000);
  sock.onopen = () => { try { sock.send(JSON.stringify({ type: 'peek' })); } catch { done(); } };
  sock.onmessage = (ev) => {
    try {
      const m = JSON.parse(ev.data);
      if (m.type === 'players') bus.emit('net.players', { players: m.players, rolesTaken: m.rolesTaken });
    } catch { /* ignore */ }
    done();
  };
  sock.onerror = done;
}

export function initNet() {
  if (started) return;
  started = true;
  getClientId();

  bus.on('room.join', ({ code: c, name, role }) => {
    const wanted = (c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!wanted) { bus.emit('net.reject', { reason: 'Enter a room code' }); return; }
    if (ws || wantOnline) leave();
    code = wanted;
    joinInfo = { name, role };
    wantOnline = true; attempts = 0; firstDropAt = 0;
    setStatus('connecting');
    connect();
  });
  bus.on('room.leave', leave);

  // Phone screen lock or a network change: reconnect at once instead of waiting for the backoff timer.
  const wake = () => {
    if (!wantOnline || !code || !joinInfo) return;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    clearTimeout(retryTimer); attempts = 0;
    connect();
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });
  window.addEventListener('pageshow', wake);
  window.addEventListener('online', wake);
  bus.on('room.peek', ({ code: c }) => {
    const w = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (w) peek(w);
  });

  bus.on('pos.local', (p) => {
    if (status !== 'online') return;
    const now = performance.now();
    if (p.moving) {
      if (now - lastPosAt < POS_INTERVAL_MS) return;
      lastPosAt = now; lastPosMoving = true;
      send({ type: 'pos', ...p });
    } else if (lastPosMoving) { // one final "stopped" update, then silence
      lastPosMoving = false; lastPosAt = now;
      send({ type: 'pos', ...p });
    }
  });
  bus.on('offer.send', (o) => {
    // never drop an offer silently: tell the sender when it could not even leave this device
    if (!send({ type: 'offer', to: o.to, kind: o.kind, price: o.price, dest: o.dest })) {
      bus.emit('net.declined', { type: 'declined', offerId: '', reason: status === 'online' ? 'Network busy, try again' : 'Reconnecting, try again in a moment' });
    }
  });
  bus.on('offer.answer', (a) => { send({ type: 'answer', offerId: a.offerId, accept: a.accept, line: a.line }); });
  bus.on('audition.score', (a) => { send({ type: 'score', offerId: a.offerId, score: a.score }); });
  bus.on('chat.send', ({ text }) => { send({ type: 'chat', text: String(text).slice(0, 80) }); });
  bus.on('room.event', (e) => { send({ type: 'event', title: e.title, text: e.text, effects: e.effects }); });
  bus.on('room.job', (j) => { send({ type: 'job', kind: j.kind as any, effects: j.effects }); });
  bus.on('room.logline', ({ text }) => { send({ type: 'logline', text }); });
  bus.on('day.end', () => { send({ type: 'end_day' }); });
  bus.on('room.newspaper', ({ paper }) => { send({ type: 'newspaper', paper }); });
  bus.on('travel', ({ place }: { place: PlaceId }) => { if (status === 'online') send({ type: 'travel', place }); });
}
