// The single GameState store. getState() is read by everyone; mutate() is for src/systems only.
import type { GameState } from '../types/GameState';
import { bus } from '../types/events';
import { BALANCE } from './balance';
import { getClientId } from '../net/client';

const makeClientId = getClientId;   // same id the room client uses (?cid= wins, else localStorage)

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
