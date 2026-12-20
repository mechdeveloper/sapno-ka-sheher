// Shared UI helpers: state access (bound by initUI), DOM shortcuts, toasts, typed-or-pending bus emits.
import { bus } from '../types/events';
import type { GameState } from '../types/GameState';
import { esc } from './data';

export const host: { getState: () => GameState | null } = { getState: () => null };
const EMPTY: any = {
  money: 0, energy: 0, reputation: 0, timeOfDay: 'Morning', place: 'andheri', demoMode: false, performanceMode: false,
  npcs: {}, lifeLog: [], lastReply: '', lastOffer: null, headline: '', stall: { owned: false, spot: null, profit: 0 },
  roomCode: '', clientId: '', isHost: false, players: [], myRole: null, netStatus: 'off', incomingOffer: null, activeEvent: null, paper: null,
};
export const st = (): GameState => host.getState() || EMPTY;

export const $ = (id: string) => document.getElementById(id) as HTMLElement;

/** Create an element with a class and inner HTML. */
export function el(tag: string, cls = '', html = ''): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

/** Emit an event that is not in src/types/events.ts yet (requested from the lead); harmless if nobody listens. */
export const emitPending = (name: string, payload: any) => (bus as any).emit(name, payload);

export const playerName = (clientId: string) => st().players.find((p) => p.clientId === clientId)?.name || 'Someone';
export const isMe = (clientId: string) => !!clientId && clientId === st().clientId;
export const inRoom = () => !!st().roomCode;

let toastBox: HTMLElement;
export function toast(text: string, kind: 'good' | 'bad' | 'info' = 'info', ms = 3600) {
  if (!toastBox) { toastBox = el('div', 'toasts'); toastBox.setAttribute('aria-live', 'polite'); document.body.appendChild(toastBox); }
  const t = el('div', 'toast ' + kind, esc(text));
  toastBox.appendChild(t);
  while (toastBox.children.length > 3) toastBox.firstChild.remove();
  setTimeout(() => t.remove(), ms);
}

/** Link players open to join this room. */
export function roomLink(code: string): string {
  const h = location.hostname;
  const local = h === 'localhost' || h === '127.0.0.1' || /^(192\.168|10)\./.test(h);
  return (local ? location.origin : 'https://sapno-ka-sheher.pages.dev') + '/?room=' + code;
}
