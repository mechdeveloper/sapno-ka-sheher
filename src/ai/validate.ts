// Tool schemas, request/response shapes, validation and clamps. Pure TypeScript, no DOM and no imports
// except types and personas, so the Worker and the client run exactly the same checks.
import type { EventEffect, Newspaper, RoleId } from '../types/net';
import { OFFER_PRICE, PAPPU_LOWEST_FARE, PERSONAS, RIDE_MAX_FARE, resolveNpcId } from './personas';
import type { NpcId, PersonaOffer } from './personas';

export const MODEL_FAST = 'claude-haiku-5-5';
export const MODEL_PAPER = 'claude-sonnet-5-5';

export interface StateSummary { money: number; energy: number; reputation: number; place?: string; timeOfDay?: string }

// ---- request shapes
export interface TalkReq { npcId: string; persona?: string; memories?: string[]; state?: StateSummary; playerText: string; relationship?: number }
export interface ActReq { text: string; place?: string; timeOfDay?: string; state?: StateSummary }
export interface EventReq { place?: string; recentDeals?: { from: string; to: string; kind: string; price: number }[] }
export interface SoloPaperReq { mode?: 'solo'; name?: string; role?: string; log?: string[]; state?: StateSummary }
export interface GroupPaperReq { mode: 'group'; players: { name: string; role: string; money: number; reputation: number; log: string[] }[] }
export type PaperReq = SoloPaperReq | GroupPaperReq;

// ---- result shapes
export interface TalkResult {
  reply: string;
  relationship_change: number;
  memory_note: string;
  score?: number;
  offer?: { id: PersonaOffer; price: number };
}
export interface ActResult {
  narration: string;
  outcome: 'success' | 'mixed' | 'fail' | 'refused';
  effects: { money: number; energy: number; reputation: number };
  time_cost: 0 | 1;
  life_log: string;
}
export interface EventResult { title: string; text: string; effects: EventEffect }

// ---- small helpers
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}
/** Plain text, no control characters, trimmed and cut to max characters. */
export function str(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}
export function words(v: unknown, maxWords: number): string {
  if (typeof v !== 'string') return '';
  const w = v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  return w.length > maxWords ? w.slice(0, maxWords).join(' ') + '…' : w.join(' ');
}
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

// ---- /talk
export function sanitizeTalk(raw: unknown, npcId: string, playerText = ''): TalkResult | null {
  const id = resolveNpcId(npcId);
  if (!isObj(raw)) return null;
  const reply = str(raw.reply, 320);
  if (!reply) return null;
  const out: TalkResult = {
    reply,
    relationship_change: Math.round(clamp(num(raw.relationship_change), -5, 5)),
    memory_note: str(raw.memory_note, 140),
  };
  let score: number | undefined;
  if (id === 'dolly' && raw.score !== undefined && raw.score !== null) {
    score = Math.round(clamp(num(raw.score, 1), 1, 10));
    out.score = score;
  }
  const o = raw.offer;
  if (id && isObj(o) && typeof o.id === 'string') {
    const p = PERSONAS[id];
    const oid = o.id as PersonaOffer;
    if (p.offers.includes(oid)) {
      if (oid === 'cast_extra' && !(score !== undefined && score >= 7)) {
        // cast_extra only with a score of 7 or more
      } else if (oid === 'ride') {
        const price = Math.round(clamp(num(o.price, OFFER_PRICE.ride), PAPPU_LOWEST_FARE, RIDE_MAX_FARE));
        out.offer = { id: 'ride', price };
      } else {
        out.offer = { id: oid, price: OFFER_PRICE[oid] };
      }
    }
  }
  if (id && !out.offer) {
    const d = defaultOfferFor(id, playerText, score);
    if (d) out.offer = d;
  }
  return out;
}

/** Deterministic safety net: when the reply carried no offer, the player's own words (never the reply text)
 *  can still trigger the character's default offer from its allowed list. Systems code applies it as usual. */
const KEY_SHIFT = /\b(shift|kaam|work|job|paisa|earn|earning|hire|hiring|duty)\b/i;
const KEY_CHAI = /\b(chai|tea|cutting)\b/i;
const KEY_VADA = /\b(vada|vadapav|pav|khana|bhook|hungry|eat)\b/i;
export function defaultOfferFor(id: string, playerText: string, score?: number): { id: PersonaOffer; price: number } | null {
  const t = String(playerText || '');
  const mk = (o: PersonaOffer) => ({ id: o, price: OFFER_PRICE[o] });
  switch (id) {
    case 'pappu': return KEY_SHIFT.test(t) && !/\d{2,}/.test(t) ? mk('auto_shift') : null;
    case 'raju': return KEY_CHAI.test(t) ? mk('chai') : null;
    case 'tai': return KEY_VADA.test(t) ? mk('vadapav') : null;
    case 'dolly': return score !== undefined && score >= 7 ? mk('cast_extra') : null;
    default: return null;
  }
}

// ---- /act
const OUTCOMES = ['success', 'mixed', 'fail', 'refused'] as const;
export function sanitizeAct(raw: unknown, state?: StateSummary): ActResult | null {
  if (!isObj(raw)) return null;
  const narration = str(raw.narration, 240);
  if (!narration) return null;
  const e = isObj(raw.effects) ? raw.effects : {};
  let money = Math.round(clamp(num(e.money), -5000, 5000));
  if (state && Number.isFinite(state.money)) money = Math.max(money, -Math.max(0, Math.floor(state.money)));
  const outcome = (OUTCOMES as readonly string[]).includes(raw.outcome) ? raw.outcome : 'mixed';
  return {
    narration,
    outcome,
    effects: {
      money,
      energy: Math.round(clamp(num(e.energy), -30, 30)),
      reputation: Math.round(clamp(num(e.reputation), -10, 10)),
    },
    time_cost: num(raw.time_cost) >= 1 ? 1 : 0,
    life_log: str(raw.life_log, 140) || narration.slice(0, 140),
  };
}

// ---- /event
const ROLES: RoleId[] = ['raju', 'sunita', 'pappu', 'dolly', 'naya'];
export function sanitizeEffect(raw: unknown): EventEffect | null {
  if (!isObj(raw)) return null;
  switch (raw.kind) {
    case 'price_multiplier': {
      const role = ROLES.includes(raw.role) ? (raw.role as RoleId) : 'pappu';
      return { kind: 'price_multiplier', role, multiplier: clamp(num(raw.multiplier, 2), 0.5, 3), seconds: Math.round(clamp(num(raw.seconds, 120), 30, 120)) };
    }
    case 'audition_pay':
      return { kind: 'audition_pay', amount: Math.round(clamp(num(raw.amount, 5000), 1000, 5000)), seconds: Math.round(clamp(num(raw.seconds, 120), 30, 120)) };
    case 'free_chai':
      return { kind: 'free_chai', seconds: Math.round(clamp(num(raw.seconds, 120), 30, 120)) };
    default:
      return null;
  }
}
export function sanitizeEvent(raw: unknown): EventResult | null {
  if (!isObj(raw)) return null;
  const title = str(raw.title, 60);
  const text = str(raw.text, 140);
  const effects = sanitizeEffect(raw.effects);
  if (!title || !text || !effects) return null;
  return { title, text, effects };
}

/** Short display name for a pull quote: drops "the chaiwala" style tails and never cuts mid-word. */
export function shortName(v: unknown, max = 24): string {
  let s = str(v, 80).replace(/[,(].*$/, '').replace(/\s+(the|ka|ki)\s+.*$/i, '').trim();
  if (s.length <= max) return s;
  let out = '';
  for (const w of s.split(' ')) {
    if ((out ? out + ' ' + w : w).length > max) break;
    out = out ? out + ' ' + w : w;
  }
  return out || s.slice(0, max);
}

// ---- /newspaper (returns the Newspaper shape from net.ts in both modes)
export function sanitizePaper(raw: unknown, group: boolean, names: string[] = []): Newspaper | null {
  if (!isObj(raw)) return null;
  const headline = str(raw.headline, 90);
  const story = words(raw.story, group ? 150 : 120);
  if (!headline || !story) return null;
  const quotes: { npc: string; quote: string }[] = [];
  const rawQ: any[] = Array.isArray(raw.pull_quotes) ? raw.pull_quotes : isObj(raw.pull_quote) ? [raw.pull_quote] : [];
  for (const q of rawQ) {
    if (!isObj(q)) continue;
    const npc = shortName(q.npc), quote = str(q.quote, 140);
    if (npc && quote) quotes.push({ npc, quote });
    if (quotes.length >= (group ? 4 : 1)) break;
  }
  void names;
  return { headline, subhead: str(raw.subhead, 140), story, pull_quotes: quotes, sidebar_fact: str(raw.sidebar_fact, 160) };
}

// ---- request sanitising (used by the Worker on incoming bodies)
export function cleanState(s: unknown): StateSummary {
  const o = isObj(s) ? s : {};
  return {
    money: Math.round(clamp(num(o.money, 2000), -1e6, 1e7)),
    energy: Math.round(clamp(num(o.energy, 80), 0, 100)),
    reputation: Math.round(clamp(num(o.reputation, 0), 0, 100)),
    place: str(o.place, 30) || 'andheri',
    timeOfDay: str(o.timeOfDay, 12) || 'Morning',
  };
}
export function cleanList(v: unknown, maxItems: number, maxLen: number): string[] {
  return (Array.isArray(v) ? v : []).slice(-maxItems).map((x) => str(x, maxLen)).filter(Boolean);
}

// ---- tool definitions (Anthropic tool_use, forced via tool_choice)
const offerIds = ['chai', 'vadapav', 'ride', 'auto_shift', 'stall_shift', 'cast_extra', 'bun_maska', 'walk'];

export const TALK_TOOL = {
  name: 'npc_reply',
  description: 'Reply in character as the NPC.',
  input_schema: {
    type: 'object',
    properties: {
      reply: { type: 'string', description: '1 to 2 short lines, Indian English with light Hinglish, in character.' },
      relationship_change: { type: 'integer', minimum: -5, maximum: 5 },
      memory_note: { type: 'string', description: 'One short note this character will remember about the player.' },
      score: { type: 'integer', minimum: 1, maximum: 10, description: 'Dolly only: score for a filmy line the player just delivered.' },
      offer: {
        type: 'object',
        description: 'Optional deal for the player to accept with a button. Only an id from the allowed list.',
        properties: { id: { type: 'string', enum: offerIds }, price: { type: 'integer', minimum: 0, maximum: RIDE_MAX_FARE } },
        required: ['id'],
      },
    },
    required: ['reply', 'relationship_change', 'memory_note'],
  },
};

export const ACT_TOOL = {
  name: 'resolve_action',
  description: 'Narrate and resolve what the player tries to do.',
  input_schema: {
    type: 'object',
    properties: {
      narration: { type: 'string', description: 'Up to 240 characters, vivid, funny, second person.' },
      outcome: { type: 'string', enum: [...OUTCOMES] },
      effects: {
        type: 'object',
        properties: {
          money: { type: 'integer', minimum: -5000, maximum: 5000 },
          energy: { type: 'integer', minimum: -30, maximum: 30 },
          reputation: { type: 'integer', minimum: -10, maximum: 10 },
        },
        required: ['money', 'energy', 'reputation'],
      },
      time_cost: { type: 'integer', enum: [0, 1] },
      life_log: { type: 'string', description: 'One line for the life log, past tense, third person.' },
    },
    required: ['narration', 'outcome', 'effects', 'time_cost', 'life_log'],
  },
};

export const EVENT_TOOL = {
  name: 'city_event',
  description: 'Announce one city event.',
  input_schema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Up to 60 characters.' },
      text: { type: 'string', description: 'Up to 140 characters, newsflash tone.' },
      effects: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['price_multiplier', 'audition_pay', 'free_chai'] },
          role: { type: 'string', enum: ROLES, description: 'For price_multiplier: whose prices change.' },
          multiplier: { type: 'number', minimum: 0.5, maximum: 3 },
          amount: { type: 'integer', minimum: 1000, maximum: 5000, description: 'For audition_pay.' },
          seconds: { type: 'integer', minimum: 30, maximum: 120 },
        },
        required: ['kind'],
      },
    },
    required: ['title', 'text', 'effects'],
  },
};

const paperCommon = {
  headline: { type: 'string' },
  subhead: { type: 'string' },
  sidebar_fact: { type: 'string', description: 'A true-sounding fun fact about Mumbai.' },
};
export const PAPER_SOLO_TOOL = {
  name: 'front_page',
  description: 'Write the front page of The Sapno Times.',
  input_schema: {
    type: 'object',
    properties: {
      ...paperCommon,
      story: { type: 'string', description: 'Up to 120 words.' },
      pull_quote: { type: 'object', properties: { npc: { type: 'string' }, quote: { type: 'string' } }, required: ['npc', 'quote'] },
    },
    required: ['headline', 'subhead', 'story', 'pull_quote', 'sidebar_fact'],
  },
};
export const PAPER_GROUP_TOOL = {
  name: 'front_page',
  description: 'Write the front page of The Sapno Times about everyone in the room.',
  input_schema: {
    type: 'object',
    properties: {
      ...paperCommon,
      story: { type: 'string', description: 'Up to 150 words, mentions every player by name.' },
      pull_quotes: {
        type: 'array', maxItems: 4,
        description: 'One short quote per player, up to 4.',
        items: { type: 'object', properties: { npc: { type: 'string', description: 'The player name.' }, quote: { type: 'string' } }, required: ['npc', 'quote'] },
      },
    },
    required: ['headline', 'subhead', 'story', 'pull_quotes', 'sidebar_fact'],
  },
};

export type { NpcId };
