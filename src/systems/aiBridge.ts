// Adapter between systems and src/ai/client.ts (written by ai-gamemaster). Every call is bounded and never rejects:
// if the client is missing, slow or returns junk, a scripted outcome is used so the game works offline.
import type { EventEffect, Newspaper, NpcOfferKind, PlaceId, RecentDeal } from '../types/net';
import * as fallbacks from '../ai/fallbacks';
import { BALANCE as B } from './balance';

const mods = import.meta.glob('../ai/client.ts', { eager: true }) as Record<string, any>;
const ai: any = Object.values(mods)[0] || null;

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const CALL_MS = B.claude.timeoutMs + 3000;

export interface TalkCtx { money: number; energy: number; reputation: number; timeOfDay: string; place: string; relationship: number; memories: string[] }
export interface TalkResult {
  reply: string; relationshipChange: number; memoryNote?: string; score?: number;
  offer?: { kind: NpcOfferKind; price: number; dest?: PlaceId }; source: 'claude' | 'fallback';
}

const num = (n: any, d = 0) => (Number.isFinite(Number(n)) ? Number(n) : d);

/** Keyword offers used when Claude is offline and the canned reply carries no offer. */
export function scriptedOffer(npcId: string, text: string): TalkResult['offer'] | undefined {
  const t = text.toLowerCase();
  const price = Number((t.match(/\d{2,5}/) || [])[0]);
  switch (npcId === 'tai' ? 'sunita' : npcId) {
    case 'raju': return /work|shift|help|stall|job/.test(t) ? { kind: 'stall_shift', price: 0 } : /chai|tea|cutting|garam/.test(t) ? { kind: 'chai', price: 10 } : undefined;
    case 'sunita': return /work|shift|help|stall|partner|job/.test(t) ? { kind: 'stall_shift', price: 0 } : /vada|pav|hungry|eat|khana/.test(t) ? { kind: 'vadapav', price: 20 } : undefined;
    case 'pappu': {
      if (/shift|work|driver|job|rent/.test(t)) return { kind: 'auto_shift', price: 0 };
      const dest: PlaceId | undefined = /marine|drive|sea/.test(t) ? 'marine' : /csmt|fort|station|cst/.test(t) ? 'csmt' : undefined;
      if (/ride|auto|chalo|jaana|go|bandra|meter|marine|csmt|fort|\d/.test(t)) return { kind: 'ride', price: Number.isFinite(price) ? Math.max(price, B.ride.floorFare) : B.ride.defaultFare, dest };
      return undefined;
    }
    case 'dolly': return text.trim().length >= 12 ? { kind: 'cast_extra', price: 0 } : undefined;
    case 'farokh': return /bun|maska|chai|eat|cafe|hungry|khana|order/.test(t) ? { kind: 'bun_maska', price: 40 } : undefined;
    case 'anjali': return /walk|stroll|promenade|chalo|sea|marine/.test(t) ? { kind: 'walk', price: 0 } : undefined;
  }
  return undefined;
}

function scriptedTalk(npcId: string, text: string): TalkResult {
  const fb = (fallbacks as any).NPC_FALLBACKS?.[npcId];
  const replies: string[] = fb?.replies || ['Haan boss, bolo.'];
  const reply = replies[Math.floor(Math.random() * replies.length)];
  const offer = scriptedOffer(npcId, text);
  return { reply, relationshipChange: 1, memoryNote: `Player said: ${text.slice(0, 40)}`, score: npcId === 'dolly' ? (offer ? 7 : 4) : undefined, offer, source: 'fallback' };
}

export async function talk(npcId: string, text: string, ctx: TalkCtx): Promise<TalkResult> {
  if (ai?.talk) {
    try {
      const r: any = await withTimeout(Promise.resolve(ai.talk({ npcId, text, playerText: text, state: ctx, ...ctx })), CALL_MS);
      if (r && typeof r.reply === 'string' && r.reply) {
        const o = r.offer;
        const res: TalkResult = {
          reply: r.reply,
          relationshipChange: num(r.relationshipChange ?? r.relationship_change),
          memoryNote: r.memoryNote ?? r.memory_note,
          score: r.score === undefined ? undefined : num(r.score),
          offer: o && o.kind ? { kind: o.kind, price: num(o.price), dest: o.dest } : undefined,
          source: r.source === 'claude' ? 'claude' : 'fallback',
        };
        // Offline fallback replies may carry no offer; add the scripted one so offers always appear.
        if (res.source === 'fallback' && !res.offer) {
          const s = scriptedTalk(npcId, text);
          res.offer = s.offer;
          if (npcId === 'dolly') res.score = s.score;
        }
        return res;
      }
    } catch { /* fall through */ }
  }
  return scriptedTalk(npcId, text);
}

export interface ActResult { narration: string; effects: { money?: number; energy?: number; reputation?: number }; timeCost: number; lifeLog: string; source: 'claude' | 'fallback' }

export async function act(text: string, ctx: { place: string; timeOfDay: string; state: any }): Promise<ActResult> {
  if (ai?.act) {
    try {
      const r: any = await withTimeout(Promise.resolve(ai.act({ text, place: ctx.place, timeOfDay: ctx.timeOfDay, state: ctx.state })), CALL_MS);
      if (r && typeof r.narration === 'string') {
        return {
          narration: r.narration, effects: r.effects || {}, timeCost: num(r.timeCost ?? r.time_cost),
          lifeLog: r.lifeLog ?? r.life_log ?? text, source: r.source === 'claude' ? 'claude' : 'fallback',
        };
      }
    } catch { /* fall through */ }
  }
  return {
    narration: `You try it: "${text.slice(0, 80)}". The street watches, a few people smile, and someone tosses a coin. Jugaad successful!`,
    effects: { money: 50, energy: -5, reputation: 1 }, timeCost: 1, lifeLog: text.slice(0, 80), source: 'fallback',
  };
}

const DEFAULT_EVENT = { title: 'Chai break', text: 'The whole street stops for chai. Free cutting chai for everyone for two minutes!', effects: { kind: 'free_chai', seconds: B.room.eventDurationSec } as EventEffect };

export async function cityEvent(place: string, recentDeals: RecentDeal[]): Promise<{ title: string; text: string; effects: EventEffect }> {
  let r: any = null;
  if (ai?.event) {
    try { r = await withTimeout(Promise.resolve(ai.event({ place, recentDeals })), CALL_MS); } catch { r = null; }
  }
  if (r && r.title && r.effects?.kind) return { title: String(r.title), text: String(r.text || '').slice(0, B.clamp.event.textChars), effects: r.effects };
  const list: any[] = (fallbacks as any).SCRIPTED_EVENTS || (fallbacks as any).CITY_EVENTS || (fallbacks as any).EVENT_FALLBACKS || [];
  const pick = list.length ? list[Math.floor(Math.random() * list.length)] : null;
  if (pick?.title && pick?.effects?.kind) return { title: pick.title, text: String(pick.text || '').slice(0, B.clamp.event.textChars), effects: pick.effects };
  return DEFAULT_EVENT;
}

export interface PaperInput { mode: 'solo' | 'group'; players: { name: string; role: string; money: number; reputation: number; log: string[] }[] }

function templatePaper(inp: PaperInput): Newspaper {
  const ps = inp.players;
  const top = [...ps].sort((a, b) => b.money - a.money)[0];
  const lead = top?.name || 'Mumbai';
  return {
    headline: inp.mode === 'solo' ? `${lead} Survives A Full Day In The City Of Dreams` : `${lead} Leads The Pack As Andheri Wakes, Works And Wonders`,
    subhead: 'The rain fell, the chai flowed, and everyone had a story',
    story: ps.map((p) => `${p.name} (${p.role}) ended the day with Rs ${p.money} and a reputation of ${p.reputation}. ${p.log.slice(-2).join(' ')}`).join(' ').split(/\s+/).slice(0, B.clamp.newspaper.storyWordsGroup).join(' '),
    pull_quotes: ps.slice(0, B.clamp.newspaper.pullQuotes).map((p) => ({ npc: p.name, quote: 'Paisa vasool, yaar!' })),
    sidebar_fact: 'Mumbai local trains carry over 7 million riders every day.',
  };
}

export async function newspaper(inp: PaperInput): Promise<Newspaper> {
  if (ai?.newspaper) {
    try {
      const r: any = await withTimeout(Promise.resolve(ai.newspaper(inp.mode === 'solo' ? { ...inp, ...inp.players[0] } : inp)), CALL_MS + 6000);
      const p: Newspaper | undefined = r?.paper ?? r;
      if (p && typeof p.headline === 'string' && p.headline.trim()) {
        return { headline: p.headline, subhead: p.subhead || '', story: p.story || '', pull_quotes: Array.isArray(p.pull_quotes) ? p.pull_quotes : ((p as any).pull_quote ? [(p as any).pull_quote] : []), sidebar_fact: p.sidebar_fact || '' };
      }
    } catch { /* fall through */ }
  }
  return templatePaper(inp);
}
