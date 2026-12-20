// Client wrappers for the sapno-gm Worker. Every call: 6 second timeout, validation and clamps,
// and a scripted fallback, so the promise always resolves with something playable.
// Offers are returned as ids; systems code applies them, never the reply text.
import type { GameState } from '../types/GameState';
import type { EventEffect, Newspaper, PaperPlayer, RecentDeal } from '../types/net';
import { fallbackAct, fallbackEvent, fallbackPaperGroup, fallbackPaperSolo, fallbackTalk } from './fallbacks';
import { memoriesForCall } from './memory';
import { resolveNpcId } from './personas';
import { sanitizeAct, sanitizeEvent, sanitizePaper, sanitizeTalk } from './validate';
import type { ActResult, StateSummary, TalkResult } from './validate';

const GM_URL = ((import.meta as any).env?.VITE_GM_URL || '').replace(/\/+$/, '');
const TOKEN = (import.meta as any).env?.VITE_GAME_TOKEN || '';
const TIMEOUT_MS = 6000;
const PAPER_TIMEOUT_MS = 13000;   // front page by the larger model (7 to 9 s live)

type Sourced<T> = T & { source: 'claude' | 'fallback' };

// After two failures in a row, skip Claude for a short while so chats are not slow every time.
let failures = 0;
let pausedUntil = 0;

async function post(path: string, body: unknown, timeoutMs = TIMEOUT_MS): Promise<unknown | null> {
  if (!GM_URL || !TOKEN || Date.now() < pausedUntil) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(GM_URL + path, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'X-Game-Token': TOKEN },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(String(r.status));
    const data = await r.json();
    failures = 0;
    return data;
  } catch {
    if (++failures >= 2) pausedUntil = Date.now() + 20_000;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function summary(gs: Pick<GameState, 'money' | 'energy' | 'reputation' | 'place' | 'timeOfDay'>): StateSummary {
  return { money: gs.money, energy: gs.energy, reputation: gs.reputation, place: gs.place, timeOfDay: gs.timeOfDay };
}

/** Talk to an NPC (npcId: raju, tai, pappu, dolly, farokh, anjali; anything else is a shop chat with `persona` as its description). */
export async function talk(npcId: string, playerText: string, gs: GameState, persona?: string): Promise<Sourced<TalkResult>> {
  const mem = gs.npcs?.[npcId];
  const text = String(playerText || '').slice(0, 200);
  // Shop chats: npcId "shop:<name>|<kind>" (for example "shop:Irani Cafe|cafe"); the persona is built from name, kind and place.
  if (!persona && /^shop:/i.test(npcId)) {
    const [nm, kind] = npcId.slice(5).split('|');
    persona = `${(nm || 'a shop').trim()}${kind ? `, a ${kind.trim()}` : ''} in ${gs.place}; be warm, short, Hinglish, PG-13`.slice(0, 80);
  }
  const raw = await post('/talk', { npcId: /^shop:/i.test(npcId) ? 'shop' : npcId, persona, memories: memoriesForCall(mem), state: summary(gs), playerText: text, relationship: mem?.relationship ?? 0 });
  const ok = raw ? sanitizeTalk(raw, npcId, text) : null;
  if (ok) {
    if (!resolveNpcId(npcId)) delete ok.offer;
    return { ...ok, source: 'claude' };
  }
  return { ...fallbackTalk(npcId, text, summary(gs)), source: 'fallback' };
}

/** The free action box. Money loss is capped at what the player has. */
export async function act(text: string, gs: GameState): Promise<Sourced<ActResult>> {
  const t = String(text || '').slice(0, 200);
  const s = summary(gs);
  const raw = await post('/act', { text: t, place: gs.place, timeOfDay: gs.timeOfDay, state: s });
  const ok = raw ? sanitizeAct(raw, s) : null;
  if (ok) return { ...ok, source: 'claude' };
  const fb = fallbackAct(t, s);
  fb.effects.money = Math.max(fb.effects.money, -Math.max(0, gs.money));
  return { ...fb, source: 'fallback' };
}

/** A city event for the room (host client). Offline: one of the 10 scripted events. */
export async function cityEvent(place: string, recentDeals: RecentDeal[], lastTitle?: string): Promise<{ title: string; text: string; effects: EventEffect; source: 'claude' | 'fallback' }> {
  const raw = await post('/event', { place, recentDeals: recentDeals.slice(-8) });
  const ok = raw ? sanitizeEvent(raw) : null;
  if (ok) return { ...ok, source: 'claude' };
  return { ...fallbackEvent(lastTitle), source: 'fallback' };
}

export interface SoloPaperInput { name?: string; role?: string; log: string[]; state: StateSummary }

/** The Sapno Times for one player. */
export async function newspaperSolo(inp: SoloPaperInput): Promise<Newspaper & { source: 'claude' | 'fallback' }> {
  const raw = await post('/newspaper', { mode: 'solo', name: inp.name, role: inp.role, log: inp.log.slice(-14), state: inp.state }, PAPER_TIMEOUT_MS);
  const ok = raw ? sanitizePaper(raw, false) : null;
  if (ok) return { ...ok, source: 'claude' };
  return { ...fallbackPaperSolo({ name: inp.name, role: inp.role, log: inp.log, state: inp.state }), source: 'fallback' };
}

/** The group front page for the room (host client). */
export async function newspaperGroup(players: PaperPlayer[]): Promise<Newspaper & { source: 'claude' | 'fallback' }> {
  const ps = players.slice(0, 8).map((p) => ({ ...p, log: p.log.slice(-10) }));
  const raw = await post('/newspaper', { mode: 'group', players: ps }, PAPER_TIMEOUT_MS);
  const ok = raw ? sanitizePaper(raw, true) : null;
  if (ok) return { ...ok, source: 'claude' };
  return { ...fallbackPaperGroup(ps), source: 'fallback' };
}
