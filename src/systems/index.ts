// Systems: the game rules. Listens on the event bus, owns GameState, applies every offer and deal.
// Solo: effects are applied locally. In a room the room is authoritative: we send room.job and mirror its numbers.
import { bus } from '../types/events';
import type { OfferView } from '../types/GameState';
import type { Effects, MoneyLedgerEntry, OfferKind, PlaceId, PlayerInfo, PlayerLog, TimeOfDay } from '../types/net';
import { BALANCE as B } from './balance';
import { getState, mutate, resetState } from './state';
import { NPC_OFFERS, applyLocal, blocker, canon, clamp, clampAct, isOpenPlace, nextSlot, resolveNpcOffer } from './offers';
import * as ai from './aiBridge';
import { saveGame, clearSave } from './save';
import { getSavedRoom } from '../net/client';

export { getState } from './state';
export * from './save';

let inited = false;
let seq = 0;
let pendingJobs = 0;
let suppressTravel = false;
let resuming = false;                         // true from resumeRoom() until the first welcome restores place and position
export let dealSeq = 0;                       // bumps on every net.deal / net.declined (test hooks wait on it)
export let lastReject = '';
export const chatLog: { from: string; text: string }[] = [];
const incomingById = new Map<string, OfferView>();
const sentOffers: { to: string; kind: string; dest?: PlaceId }[] = [];

const inRoom = () => !!getState().roomCode && getState().netStatus !== 'off';
const me = () => getState().players.find((p) => p.clientId === getState().clientId);
const nameOf = (id: string) => getState().players.find((p) => p.clientId === id)?.name || 'someone';

function addLog(text: string) {
  mutate((s) => { s.lifeLog.push(text); if (s.lifeLog.length > B.logMax) s.lifeLog.shift(); });
  if (inRoom()) bus.emit('room.logline', { text });
}

function advanceSlot() {
  const s = getState();
  const t = nextSlot(s.timeOfDay);
  if (t === s.timeOfDay) return;
  mutate((st) => { st.timeOfDay = t; });
  bus.emit('time.advance', { timeOfDay: t });
}

function mirror(ledger: MoneyLedgerEntry[]) {
  const s = getState();
  mutate((st) => {
    for (const e of ledger) {
      const p = st.players.find((x) => x.clientId === e.clientId);
      if (p) p.stats = e.stats;
      if (e.clientId === st.clientId) { st.money = e.stats.money; st.energy = e.stats.energy; st.reputation = e.stats.reputation; }
    }
  });
  pendingJobs = 0;
  void s;
}

function say(text: string) {
  mutate((s) => { s.lastReply = text; });
}

/** Apply effects the way the mode requires: local when solo, a room job when in a room. */
function applyEffects(kind: string, e: Effects) {
  if (inRoom()) {
    pendingJobs++;
    setTimeout(() => { if (pendingJobs > 0) pendingJobs--; }, 4000);
    bus.emit('room.job', { kind, effects: e });
    return;
  }
  mutate((s) => applyLocal(s, e));
  if (e.timeCost) advanceSlot();
}

function setPlace(place: PlaceId, announce: boolean) {
  const s = getState();
  if (s.place === place) return;
  mutate((st) => { st.place = place; });
  if (announce) {
    suppressTravel = true;
    try { bus.emit('travel', { place }); } finally { suppressTravel = false; }
  }
}

// ------------------------------------------------------------------ game flow

export function newGame(demoMode: boolean) {
  // A solo game must not stay attached to a room: net leaves (closes the socket, clears sapno.room.<cid>), world drops remote avatars.
  if (getState().roomCode || getState().netStatus !== 'off') { resuming = false; bus.emit('room.leave', {}); }
  const prev = getState().place;
  resetState(!!demoMode);
  chatLog.length = 0; incomingById.clear(); sentOffers.length = 0;
  bus.emit('time.advance', { timeOfDay: getState().timeOfDay });
  if (prev !== getState().place) { suppressTravel = true; try { bus.emit('travel', { place: getState().place }); } finally { suppressTravel = false; } }
  clearSave();
  saveGame();
}

async function onTalk(npcId: string, text: string) {
  const s0 = getState();
  const key = npcId;
  const mem = s0.npcs[key] || { relationship: 0, memories: [] };
  const res = await ai.talk(ai.isShop(npcId) ? npcId : canon(npcId), text, {
    money: s0.money, energy: s0.energy, reputation: s0.reputation, timeOfDay: s0.timeOfDay, place: s0.place,
    relationship: mem.relationship, memories: mem.memories.slice(-B.clamp.memoriesSent),
  });
  let offer: OfferView | undefined;
  const o = res.offer;
  const dollyOk = canon(npcId) !== 'dolly' || (res.score !== undefined && res.score >= B.audition.passScore);
  if (o && NPC_OFFERS[canon(npcId)]?.includes(o.kind) && dollyOk) {
    const view: OfferView = { id: `npc-${++seq}`, npcId, kind: o.kind, price: 0, dest: o.dest };
    const r = resolveNpcOffer(getState(), { ...view, price: o.price });
    if (r.ok) {
      view.price = Math.abs(r.effects.money ?? 0) || (r.kind === 'ride' ? 0 : 0);
      if (r.kind === 'ride') view.price = Math.abs(r.effects.money ?? 0);
      view.dest = r.dest;
      offer = view;
    }
  }
  if (ai.isShop(npcId)) {            // shop chats: no NPC memory, no relationship, no offers
    mutate((st) => { st.lastReply = res.reply; st.lastOffer = null; });
    bus.emit('talk.reply', { npcId, reply: res.reply, relationshipChange: 0, source: res.source });
    return;
  }
  const rel = clamp(Math.round(res.relationshipChange || 0), -B.clamp.talk.relationship, B.clamp.talk.relationship);
  mutate((s) => {
    const m = s.npcs[key] || (s.npcs[key] = { relationship: 0, memories: [] });
    m.relationship = clamp(m.relationship + rel, -100, 100);
    if (res.memoryNote) { m.memories.push(String(res.memoryNote).slice(0, 120)); if (m.memories.length > 20) m.memories.shift(); }
    s.lastReply = res.reply;
    s.lastOffer = offer || null;
  });
  bus.emit('talk.reply', { npcId, reply: res.reply, offer, relationshipChange: rel, source: res.source });
}

function onAcceptNpcOffer(offer: OfferView) {
  const s = getState();
  if (!offer?.npcId) return;                                   // player offers are answered with offer.answer
  if (!s.lastOffer || s.lastOffer.id !== offer.id) return;     // only the offer currently on the table
  const r = resolveNpcOffer(s, s.lastOffer);
  if ('why' in r) { say(r.why); mutate((st) => { st.lastOffer = null; }); return; }
  const why = blocker(s, r.effects);
  if (why) { say(why); bus.emit('talk.reply', { npcId: offer.npcId, reply: why, source: 'fallback' }); return; }
  mutate((st) => { st.lastOffer = null; });
  const label = r.label.toLowerCase();
  if (r.stall) mutate((st) => { st.stall.spot = st.stall.spot || "Raju's stall"; st.stall.profit += r.effects.money ?? 0; });
  applyEffects(r.kind, r.effects);
  if (r.dest) setPlace(r.dest, true);
  addLog(`Took the ${label} offer from ${offer.npcId}.`);
}

function onTravel(place: PlaceId) {
  if (suppressTravel) return;
  const s = getState();
  if (!isOpenPlace(place) || place === s.place) return;
  const cost: Effects = { money: B.train.money, energy: B.train.energy };
  const why = (s.money + B.train.money < 0) ? 'Paisa kam hai, train ka ticket nahi mil raha.' : null;
  if (why) { say(why); return; }
  applyEffects('travel', cost);
  setPlace(place, false);
  addLog(`Took the train to ${place}.`);
}

async function onAct(text: string) {
  const s0 = getState();
  const r = await ai.act(text, { place: s0.place, timeOfDay: s0.timeOfDay, state: { money: s0.money, energy: s0.energy, reputation: s0.reputation } });
  const e = clampAct(getState(), r.effects, r.timeCost);
  applyEffects('act', e);
  mutate((s) => { s.lastReply = r.narration.slice(0, B.clamp.act.narrationChars); });
  addLog(String(r.lifeLog || text).slice(0, 120));
  bus.emit('story.card', { text: r.narration.slice(0, B.clamp.act.narrationChars), effects: e, source: r.source });
}

function playersForPaper(logs?: PlayerLog[]) {
  const s = getState();
  if (!logs) return [{ name: 'You', role: s.myRole || 'naya', money: s.money, reputation: s.reputation, log: s.lifeLog.slice(-12) }];
  return logs.map((l) => {
    const p = s.players.find((x) => x.clientId === l.clientId);
    return { name: l.name, role: l.role, money: p?.stats.money ?? 0, reputation: p?.stats.reputation ?? 0, log: l.lines.slice(-12) };
  });
}

async function endSoloDay() {
  const paper = await ai.newspaper({ mode: 'solo', players: playersForPaper() });
  mutate((s) => { s.paper = paper; s.headline = paper.headline; });
  clearSave();
  bus.emit('story.end', { headline: paper.headline });
}

// ------------------------------------------------------------------ net mirrors

function onWelcome(m: any) {
  mutate((s) => {
    s.clientId = m.you || s.clientId;
    s.players = m.players;
    const mine = m.players.find((p: PlayerInfo) => p.clientId === s.clientId);
    if (mine) { s.myRole = mine.role; s.isHost = mine.isHost; }
    s.timeOfDay = m.timeOfDay || s.timeOfDay;
    s.netStatus = 'online';
  });
  lastReject = '';
  mirror(m.ledger || []);
  const mine = (m.players || []).find((p: PlayerInfo) => p.clientId === getState().clientId) as any;
  if (mine?.place && isOpenPlace(mine.place)) {
    if (resuming) {
      // Back after a reload or lock screen: restore place and position (world listens for 'player.restore').
      setPlace(mine.place, true);
      if (mine.pos) (bus as any).emit('player.restore', { place: mine.place, x: mine.pos.x, z: mine.pos.z, heading: mine.pos.heading });
    } else mutate((st) => { st.place = mine.place; });
  }
  resuming = false;
  bus.emit('time.advance', { timeOfDay: getState().timeOfDay });
}

function onDeal(m: any) {
  const s = getState();
  dealSeq++;
  mirror(m.ledger || []);
  const mineIsTo = m.to === s.clientId, mineIsFrom = m.from === s.clientId;
  if (s.incomingOffer?.id === m.offerId) mutate((st) => { st.incomingOffer = null; });
  if (!mineIsTo && !mineIsFrom) return;
  const other = nameOf(mineIsTo ? m.from : m.to);
  if (m.kind === 'audition') {
    const pay = Math.round(m.effects?.money ?? 0);       // the deal price is 0; the actor's pay is in effects.money
    addLog(mineIsTo
      ? `Auditioned for ${other} and got cast: Rs ${pay.toLocaleString('en-IN')} and a bit of fame.`
      : `Cast ${other} after their audition and paid Rs ${pay.toLocaleString('en-IN')}.`);
  } else addLog(`${m.kind} deal for Rs ${m.price} with ${other}.`);
  if (m.kind === 'ride') {
    let dest: PlaceId | undefined;
    if (mineIsTo) dest = incomingById.get(m.offerId)?.dest;
    else { const i = sentOffers.map((o) => `${o.to}:${o.kind}`).lastIndexOf(`${m.to}:ride`); dest = sentOffers[i]?.dest; }
    if (dest && isOpenPlace(dest)) setPlace(dest, true);
  }
}

function wireNet() {
  bus.on('net.status', ({ status }) => mutate((s) => { s.netStatus = status; }));
  bus.on('net.welcome', onWelcome);
  bus.on('net.reject', ({ reason }) => { resuming = false; lastReject = reason; mutate((s) => { s.netStatus = 'off'; }); });
  bus.on('net.players', ({ players }) => mutate((s) => {
    s.players = players;
    const mine = players.find((p) => p.clientId === s.clientId);
    if (mine) { s.myRole = mine.role; s.isHost = mine.isHost; }
  }));
  bus.on('net.stats', (m) => mirror(m.ledger));
  bus.on('net.time', ({ timeOfDay }) => { if (timeOfDay !== getState().timeOfDay) { mutate((s) => { s.timeOfDay = timeOfDay; }); bus.emit('time.advance', { timeOfDay }); } });
  bus.on('net.offer', (m) => {
    const view: OfferView = { id: m.id, from: m.from, kind: m.kind, price: m.price, dest: m.dest };
    incomingById.set(m.id, view);
    mutate((s) => { s.incomingOffer = view; });
    setTimeout(() => { if (getState().incomingOffer?.id === m.id) mutate((s) => { s.incomingOffer = null; }); }, B.room.offerExpirySec * 1000);
  });
  bus.on('net.deal', onDeal);
  bus.on('net.declined', (m) => { dealSeq++; if (/not cast/i.test(m.reason || '')) addLog(`Audition: ${m.reason}.`); if (getState().incomingOffer?.id === m.offerId) mutate((s) => { s.incomingOffer = null; }); });
  bus.on('net.travel', (m) => {
    mutate((s) => { const p = s.players.find((x) => x.clientId === m.from); if (p) p.place = m.place; });
    if (m.from === getState().clientId) setPlace(m.place, true);
  });
  bus.on('net.chat', (m) => { chatLog.push({ from: nameOf(m.from), text: m.text }); if (chatLog.length > 50) chatLog.shift(); mutate(() => {}); });
  bus.on('net.event', (m) => mutate((s) => { s.activeEvent = { title: m.title, text: m.text, effects: m.effects, until: Date.now() + (m.effects?.seconds || B.room.eventDurationSec) * 1000 }; }));
  bus.on('net.newspaper', ({ paper }) => mutate((s) => { s.paper = paper; s.headline = paper.headline; }));
  bus.on('net.left', ({ clientId }) => mutate((s) => { const p = s.players.find((x) => x.clientId === clientId); if (p) p.online = false; }));
  bus.on('net.event_request', async ({ recentDeals }) => {
    const ev = await ai.cityEvent(getState().place, recentDeals);
    bus.emit('room.event', ev);
  });
  bus.on('net.day_over', async ({ logs }) => {
    const paper = await ai.newspaper({ mode: 'group', players: playersForPaper(logs) });
    bus.emit('room.newspaper', { paper });
  });
}

/** Boot: if this clientId was in a room, rejoin through the same path the title uses (room.join). Call after initNet(). */
export function resumeRoom(): boolean {
  const saved = getSavedRoom();
  if (!saved) return false;
  resuming = true;
  (bus as any).emit('room.join', { code: saved.code, name: saved.name, role: saved.role });
  return true;
}

function genCode(): string {
  const a = B.roomCodeAlphabet;
  return Array.from({ length: 4 }, () => a[Math.floor(Math.random() * a.length)]).join('');
}

export function initSystems() {
  if (inited) return;
  inited = true;
  bus.on('talk.request', ({ npcId, text }) => { void onTalk(npcId, text); });
  bus.on('offer.accept', ({ offer }) => onAcceptNpcOffer(offer));
  bus.on('travel', ({ place }) => onTravel(place));
  bus.on('day.end', () => { if (!inRoom()) void endSoloDay(); });   // in a room the host's day.end goes to src/net
  bus.on('offer.send', (m) => { sentOffers.push({ to: m.to, kind: m.kind, dest: m.dest }); if (sentOffers.length > 20) sentOffers.shift(); });
  bus.on('offer.answer', (m) => { if (getState().incomingOffer?.id === m.offerId) mutate((s) => { s.incomingOffer = null; }); });
  bus.on('chat.send', (m) => { chatLog.push({ from: 'me', text: m.text.slice(0, B.clamp.chatChars) }); if (chatLog.length > 50) chatLog.shift(); });
  bus.on('room.create', () => { mutate((s) => { s.roomCode = genCode(); s.isHost = true; s.netStatus = 'connecting'; }); });
  bus.on('room.join', ({ code, role }) => { lastReject = ''; mutate((s) => { s.roomCode = code; s.myRole = role; s.netStatus = 'connecting'; }); });
  bus.on('room.leave', () => mutate((s) => { s.roomCode = ''; s.isHost = false; s.players = []; s.myRole = null; s.netStatus = 'off'; s.incomingOffer = null; s.activeEvent = null; }));
  // Intents the UI emits that are not in the typed bus yet (lead may add them): new game and the action box.
  (bus as any).on('game.new', ({ demoMode }: { demoMode: boolean }) => newGame(demoMode));
  (bus as any).on('act.request', ({ text }: { text: string }) => { void onAct(String(text || '').slice(0, 200)); });
  wireNet();
  let t: any = null;
  bus.on('state.changed', () => {
    if (getState().roomCode || getState().headline) return;
    clearTimeout(t); t = setTimeout(saveGame, 600);
  });
  mutate(() => {});
}

export const hookInternals = { pendingJobs: () => pendingJobs, inRoom, me };
