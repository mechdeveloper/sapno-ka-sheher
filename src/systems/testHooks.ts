// window.sapnoTest: only installed when the URL has ?test=1 (and ?cid= sets the clientId, see state.ts).
// Every hook emits the same bus events / calls the same functions the real buttons use. No direct state edits,
// no bypassed costs. Each hook resolves after the logic and the UI have updated, with bounded waits.
import { bus } from '../types/events';
import type { GameState } from '../types/GameState';
import type { OfferKind, PlaceId, RoleId } from '../types/net';
import { BALANCE as B } from './balance';
import { chatLog, dealSeq, getState, hookInternals, initSystems, lastReject, newGame } from './index';
import { isOpenPlace } from './offers';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Wait for the UI to repaint (two frames), but never hang in a background tab. */
const uiTick = () => Promise.race([
  new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  sleep(120),
]);

async function waitFor(cond: () => boolean, ms: number, what: string): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error(`sapnoTest: timed out waiting for ${what}`);
    await sleep(25);
  }
}
/** Like waitFor but resolves quietly on timeout (for effects that may legitimately not happen). */
async function settle(cond: () => boolean, ms: number) { try { await waitFor(cond, ms, ''); } catch { /* ok */ } }

const ROLE_FOR_KIND: Partial<Record<OfferKind, RoleId>> = { chai: 'raju', vadapav: 'sunita', ride: 'pappu', audition: 'dolly' };

export interface SapnoTest {
  newGame(demoMode: boolean): Promise<void>;
  createRoom(): Promise<string>;
  joinRoom(code: string, name: string, role: RoleId): Promise<void>;
  players(): Promise<unknown[]>;
  offerTo(playerName: string, kind: OfferKind, price: number, dest?: PlaceId): Promise<void>;
  answerOffer(accept: boolean): Promise<void>;
  say(text: string): Promise<void>;
  endDay(): Promise<void>;
  state(): Promise<any>;
  travel(place: PlaceId): Promise<void>;
  talk(npcId: string, text: string): Promise<void>;
  acceptOffer(): Promise<void>;
  act(text: string): Promise<unknown>;
  endStory(): Promise<void>;
}

function snapshot(): any {
  const s: GameState = getState();
  return {
    ...JSON.parse(JSON.stringify(s)),
    scene: s.headline ? 'paper' : 'world',
    chat: chatLog.slice(),
  };
}

export function installTestHooks() {
  if (new URLSearchParams(location.search).get('test') !== '1') return;
  initSystems();

  const api: SapnoTest = {
    async newGame(demoMode) {
      newGame(!!demoMode);
      await uiTick();
    },

    async createRoom() {
      bus.emit('room.create', {});
      await waitFor(() => !!getState().roomCode, 3000, 'a room code');
      await uiTick();
      return getState().roomCode;
    },

    async joinRoom(code, name, role) {
      const s = getState();
      if (!s.roomCode || s.roomCode !== code || s.netStatus === 'off') {
        // Not yet in a room: the Join screen path.
      }
      bus.emit('room.join', { code, name, role });
      await waitFor(() => {
        const st = getState();
        return !!lastReject || (st.netStatus === 'online' && st.players.some((p) => p.clientId === st.clientId));
      }, 10000, 'welcome from the room');
      if (lastReject) throw new Error(`sapnoTest.joinRoom rejected: ${lastReject}`);
      await uiTick();
    },

    async players() {
      await uiTick();
      return getState().players.map((p) => ({ clientId: p.clientId, name: p.name, role: p.role, place: p.place, isHost: p.isHost, online: p.online, stats: p.stats }));
    },

    async offerTo(playerName, kind, price, dest) {
      const s = getState();
      const target = s.players.find((p) => p.name.toLowerCase() === String(playerName).toLowerCase() && p.clientId !== s.clientId);
      if (!target) throw new Error(`sapnoTest.offerTo: no player named ${playerName}`);
      const need = ROLE_FOR_KIND[kind];
      if (need && s.myRole !== need) throw new Error(`sapnoTest.offerTo: ${kind} is only offered by ${need}`);
      if (!(price >= B.price.min && price <= B.price.max)) throw new Error('sapnoTest.offerTo: price out of range');
      if (kind === 'ride' && (!dest || !isOpenPlace(dest))) throw new Error('sapnoTest.offerTo: a ride needs an open destination');
      bus.emit('offer.send', { to: target.clientId, kind, price: Math.round(price), dest });
      await sleep(100);
      await uiTick();
    },

    async answerOffer(accept) {
      await waitFor(() => !!getState().incomingOffer, 8000, 'an incoming offer');
      const offer = getState().incomingOffer;
      const seq0 = dealSeq;
      const line = accept && offer.kind === 'audition' ? 'Mumbai meri jaan, tum hi mere sapno ka sheher ho!' : undefined;
      bus.emit('offer.answer', { offerId: offer.id, accept: !!accept, line });
      await settle(() => dealSeq > seq0, 4000);
      await uiTick();
    },

    async say(text) {
      const t = String(text).slice(0, B.clamp.chatChars);
      bus.emit('chat.send', { text: t });
      await sleep(100);
      await uiTick();
    },

    async endDay() {
      bus.emit('day.end', {});
      await waitFor(() => !!getState().headline, 25000, 'the newspaper headline');
      await uiTick();
    },

    async state() {
      await uiTick();
      return snapshot();
    },

    async travel(place) {
      if (!isOpenPlace(place)) throw new Error(`sapnoTest.travel: ${place} is not open`);
      const before = getState().place;
      bus.emit('travel', { place });
      if (before !== place) await waitFor(() => getState().place === place, 4000, `place ${place}`);
      await settle(() => hookInternals.pendingJobs() === 0, 3000);
      await uiTick();
    },

    async talk(npcId, text) {
      let replied = false;
      const off = bus.on('talk.reply', (r) => { if (r.npcId === npcId) replied = true; });
      try {
        bus.emit('talk.request', { npcId, text });
        await waitFor(() => replied, B.claude.timeoutMs + 6000, `reply from ${npcId}`);
      } finally { off(); }
      await uiTick();
    },

    async acceptOffer() {
      const offer = getState().lastOffer;
      if (!offer) throw new Error('sapnoTest.acceptOffer: no offer on the table');
      const before = JSON.stringify([getState().money, getState().energy, getState().reputation, getState().timeOfDay]);
      bus.emit('offer.accept', { offer });
      await waitFor(() => !getState().lastOffer || JSON.stringify([getState().money, getState().energy, getState().reputation, getState().timeOfDay]) !== before, 4000, 'offer applied');
      await settle(() => hookInternals.pendingJobs() === 0, 4000);
      await uiTick();
    },

    async act(text) {
      let card: any = null;
      const off = bus.on('story.card', (c) => { card = c; });
      try {
        (bus as any).emit('act.request', { text });
        await waitFor(() => !!card, B.claude.timeoutMs + 6000, 'the story card');
      } finally { off(); }
      await settle(() => hookInternals.pendingJobs() === 0, 4000);
      await uiTick();
      return card;
    },

    async endStory() {
      bus.emit('day.end', {});
      await waitFor(() => !!getState().headline, 25000, 'the headline');
      await uiTick();
    },
  };
  (window as any).sapnoTest = api;
}
