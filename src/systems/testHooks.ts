// window.sapnoTest: only installed when the URL has ?test=1.
// Foundation stubs. Systems-dev replaces each stub with a call into the same game logic the real buttons use
// (no shortcuts, no direct state edits). Until then everything except state() rejects.
import { BALANCE } from './balance';
import type { GameState } from '../types/GameState';
import type { OfferKind, PlaceId, RoleId } from '../types/net';

const notYet = (name: string) => () => Promise.reject(new Error(`sapnoTest.${name} not implemented yet`));

function initialState(): GameState {
  const q = new URLSearchParams(location.search);
  return {
    money: BALANCE.start.money, energy: BALANCE.start.energy, reputation: BALANCE.start.reputation,
    timeOfDay: 'Afternoon', place: 'andheri', demoMode: false, performanceMode: false,
    npcs: {}, lifeLog: [], lastReply: '', lastOffer: null, headline: '',
    roomCode: q.get('room') ?? '', clientId: q.get('cid') ?? '', isHost: false, players: [], myRole: null,
    stall: { owned: false, spot: null, profit: 0 }, netStatus: 'off', incomingOffer: null, activeEvent: null, paper: null,
  };
}

export interface SapnoTest {
  newGame(demoMode: boolean): Promise<void>;
  createRoom(): Promise<string>;
  joinRoom(code: string, name: string, role: RoleId): Promise<void>;
  players(): Promise<unknown[]>;
  offerTo(playerName: string, kind: OfferKind, price: number, dest?: PlaceId): Promise<void>;
  answerOffer(accept: boolean): Promise<void>;
  say(text: string): Promise<void>;
  endDay(): Promise<void>;
  state(): Promise<GameState & { stall: { owned: boolean; spot: string | null; profit: number }; scene: string }>;
  travel(place: PlaceId): Promise<void>;
  talk(npcId: string, text: string): Promise<void>;
  acceptOffer(): Promise<void>;
  act(text: string): Promise<unknown>;
  endStory(): Promise<void>;
}

export function installTestHooks() {
  if (new URLSearchParams(location.search).get('test') !== '1') return;
  const api: SapnoTest = {
    newGame: notYet('newGame'),
    createRoom: notYet('createRoom'),
    joinRoom: notYet('joinRoom'),
    players: notYet('players'),
    offerTo: notYet('offerTo'),
    answerOffer: notYet('answerOffer'),
    say: notYet('say'),
    endDay: notYet('endDay'),
    state: async () => ({ ...initialState(), stall: { owned: false, spot: null, profit: 0 }, scene: 'world' }),
    travel: notYet('travel'),
    talk: notYet('talk'),
    acceptOffer: notYet('acceptOffer'),
    act: notYet('act'),
    endStory: notYet('endStory'),
  };
  (window as any).sapnoTest = api;
}
