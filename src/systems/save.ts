// Solo save/load (localStorage) and named demo saves. Rooms are never saved: the room is the source of truth.
import type { GameState } from '../types/GameState';
import { getState, mutate } from './state';

const KEY = 'sapno.save.v1';
const DEMO_PREFIX = 'sapno.demo.';
const FIELDS = ['money', 'energy', 'reputation', 'timeOfDay', 'place', 'demoMode', 'npcs', 'lifeLog', 'stall'] as const;

function snapshot(s: GameState) {
  const o: any = {};
  for (const f of FIELDS) o[f] = s[f];
  return JSON.stringify(o);
}
function restore(json: string | null): boolean {
  if (!json) return false;
  try {
    const o = JSON.parse(json);
    if (typeof o.money !== 'number' || typeof o.energy !== 'number') return false;
    mutate((s) => { for (const f of FIELDS) if (o[f] !== undefined) (s as any)[f] = o[f]; s.lastOffer = null; s.incomingOffer = null; s.headline = ''; s.paper = null; });
    return true;
  } catch { return false; }
}
const safe = <T>(fn: () => T, d: T): T => { try { return fn(); } catch { return d; } };

export const saveGame = () => safe(() => { const s = getState(); if (!s.roomCode) localStorage.setItem(KEY, snapshot(s)); }, undefined);
export const hasSave = () => safe(() => !!localStorage.getItem(KEY), false);
export const loadGame = () => restore(safe(() => localStorage.getItem(KEY), null));
export const clearSave = () => safe(() => localStorage.removeItem(KEY), undefined);
export const saveDemo = (name: string) => safe(() => localStorage.setItem(DEMO_PREFIX + name, snapshot(getState())), undefined);
export const loadDemo = (name: string) => restore(safe(() => localStorage.getItem(DEMO_PREFIX + name), null));
export const listDemos = (): string[] => safe(() => Object.keys(localStorage).filter((k) => k.startsWith(DEMO_PREFIX)).map((k) => k.slice(DEMO_PREFIX.length)), []);
