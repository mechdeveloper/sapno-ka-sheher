// The single GameState store. getState() is read by everyone; mutate() is for src/systems only.
import type { GameState } from '../types/GameState';
import { bus } from '../types/events';
import { BALANCE } from './balance';

const q = new URLSearchParams(location.search);

function makeClientId(): string {
  const cid = q.get('test') === '1' ? q.get('cid') : null;
  if (cid) return cid;
  try {
    let id = localStorage.getItem('sapno.cid');
    if (!id) {
      id = 'c' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem('sapno.cid', id);
    }
    return id;
  } catch { return 'c' + Math.random().toString(36).slice(2, 10); }
}

function fresh(demoMode: boolean, clientId: string): GameState {
  return {
    money: BALANCE.start.money, energy: BALANCE.start.energy, reputation: BALANCE.start.reputation,
    timeOfDay: BALANCE.startTime as any, place: BALANCE.startPlace as any, demoMode, performanceMode: false,
    npcs: {}, lifeLog: [], lastReply: '', lastOffer: null, headline: '',
    stall: { owned: false, spot: null, profit: 0 },
    roomCode: '', clientId, isHost: false, players: [], myRole: null, netStatus: 'off',
    incomingOffer: null, activeEvent: null, paper: null,
  };
}

const store: GameState = fresh(false, makeClientId());

export function getState(): GameState { return store; }

/** Internal setter: apply a change, then tell everyone. */
export function mutate(fn: (s: GameState) => void): void {
  fn(store);
  bus.emit('state.changed', {});
}

/** Reset to a fresh day. Keeps clientId and performanceMode. */
export function resetState(demoMode: boolean): void {
  const keep = { clientId: store.clientId, performanceMode: store.performanceMode };
  Object.assign(store, fresh(demoMode, keep.clientId), { performanceMode: keep.performanceMode });
  bus.emit('state.changed', {});
}
