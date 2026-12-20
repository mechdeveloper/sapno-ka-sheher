// sapno-gm: proxies Claude for Sapno Ka Sheher. POST /talk, /act, /event, /newspaper.
// Secrets (set with `npx wrangler secret put`): ANTHROPIC_API_KEY, GAME_TOKEN. Never in code.
import {
  ACT_TOOL, EVENT_TOOL, MODEL_FAST, MODEL_PAPER, PAPER_GROUP_TOOL, PAPER_SOLO_TOOL, TALK_TOOL,
  cleanList, cleanState, num, sanitizeAct, sanitizeEvent, sanitizePaper, sanitizeTalk, str,
} from '../../src/ai/validate';
import type { GroupPaperReq } from '../../src/ai/validate';
import { actSystem, eventSystem, paperSystem, talkSystem } from './prompts';

interface Env { ANTHROPIC_API_KEY: string; GAME_TOKEN: string }

const PAGES = 'https://sapno-ka-sheher.pages.dev';
const PREVIEW_HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.sapno-ka-sheher\.pages\.dev$/; // exactly one label before the project domain
const TIMEOUT_MS = 5500;        // under the client's 6 s so the client gets a clean error
const PAPER_TIMEOUT_MS = 9500;  // Sonnet writes more text; client waits 10 s for the newspaper
const MAX_BODY = 12_000;
const RATE_LIMIT = 150;         // requests per minute per IP
const RATE_WINDOW_MS = 60_000;

// ---- CORS
export function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  if (origin === PAGES || origin === 'http://localhost:5173') return origin;
  let u: URL;
  try { u = new URL(origin); } catch { return null; }
  if (u.protocol !== 'https:' || u.port !== '' || u.origin !== origin) return null;
  return PREVIEW_HOST.test(u.hostname) ? origin : null;
}
function corsHeaders(origin: string | null): Record<string, string> {
  const ok = allowedOrigin(origin);
  const h: Record<string, string> = { Vary: 'Origin' };
  if (ok) {
    h['Access-Control-Allow-Origin'] = ok;
    h['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type, X-Game-Token';
    h['Access-Control-Max-Age'] = '600';
  }
  return h;
}
function json(body: unknown, status: number, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsHeaders(origin) },
  });
}

// ---- rate limit: in memory, per isolate. Fine for one venue IP; the Anthropic spending limit is the real cap.
const hits = new Map<string, { start: number; n: number }>();
function rateLimited(ip: string, now = Date.now()): boolean {
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v.start > RATE_WINDOW_MS) hits.delete(k);
  const h = hits.get(ip);
  if (!h || now - h.start > RATE_WINDOW_MS) { hits.set(ip, { start: now, n: 1 }); return false; }
  h.n++;
  return h.n > RATE_LIMIT;
}

function tokenOk(given: string | null, secret: string | undefined): boolean {
  if (!given || !secret || given.length !== secret.length) return false;
  let d = 0;
  for (let i = 0; i < secret.length; i++) d |= given.charCodeAt(i) ^ secret.charCodeAt(i);
  return d === 0;
}

// ---- Claude call with forced tool use
async function callClaude(env: Env, model: string, system: string, user: string, tool: { name: string; description: string; input_schema: unknown }, maxTokens: number, timeoutMs: number, forced = true): Promise<unknown | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model, max_tokens: maxTokens, system,
        messages: [{ role: 'user', content: user }],
        tools: [tool],
        // claude-sonnet-5-5 rejects forced tool_choice (400), so the newspaper uses auto and the prompt demands the tool.
        tool_choice: forced ? { type: 'tool', name: tool.name } : { type: 'auto' },
      }),
    });
    if (!r.ok) {
      let t = '', m = '';
      try { const e: any = await r.json(); t = String(e?.error?.type || '').slice(0, 60); m = String(e?.error?.message || '').slice(0, 300); } catch { /* ignore */ }
      console.log(`anthropic ${r.status} model=${model} type=${t} message=${m}`);
      return null;
    }
    const data: any = await r.json();
    const block = (data.content || []).find((b: any) => b.type === 'tool_use' && b.name === tool.name);
    return block ? block.input : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const playerText = (t: string) => `<player_text>${t}</player_text>`;

// ---- handlers: each returns a validated body, or null (-> 502, the client falls back)
async function handleTalk(env: Env, b: any) {
  const npcId = str(b.npcId, 24);
  const text = str(b.playerText, 200);
  if (!npcId || !text) return 'bad';
  const state = cleanState(b.state);
  const memories = cleanList(b.memories, 6, 140);
  const rel = Math.round(Math.max(-100, Math.min(100, num(b.relationship, 0))));
  const sys = talkSystem(npcId, str(b.persona, 80), memories, state, rel);
  const raw = await callClaude(env, MODEL_FAST, sys, playerText(text), TALK_TOOL, 400, TIMEOUT_MS);
  return sanitizeTalk(raw, npcId, text);
}
async function handleAct(env: Env, b: any) {
  const text = str(b.text, 200);
  if (!text) return 'bad';
  const state = cleanState({ ...(b.state || {}), place: b.place ?? b.state?.place, timeOfDay: b.timeOfDay ?? b.state?.timeOfDay });
  const raw = await callClaude(env, MODEL_FAST, actSystem(state), playerText(text), ACT_TOOL, 500, TIMEOUT_MS);
  return sanitizeAct(raw, state);
}
async function handleEvent(env: Env, b: any) {
  const place = str(b.place, 30) || 'andheri';
  const deals = (Array.isArray(b.recentDeals) ? b.recentDeals : []).slice(-8)
    .map((d: any) => `${str(d?.from, 20)} -> ${str(d?.to, 20)}: ${str(d?.kind, 12)} for Rs ${Math.round(num(d?.price))}`).join('; ');
  const raw = await callClaude(env, MODEL_FAST, eventSystem(place, deals), 'Send the next city event.', EVENT_TOOL, 400, TIMEOUT_MS);
  return sanitizeEvent(raw);
}
async function handlePaper(env: Env, b: any) {
  if (b.mode === 'group') {
    const g = b as GroupPaperReq;
    const players = (Array.isArray(g.players) ? g.players : []).slice(0, 8).map((p) => ({
      name: str(p?.name, 20) || 'Someone', role: str(p?.role, 12),
      money: Math.round(num(p?.money)), reputation: Math.round(num(p?.reputation)), log: cleanList(p?.log, 10, 140),
    }));
    if (!players.length) return 'bad';
    const user = players.map((p) => `<player name="${p.name.replace(/"/g, "'")}" role="${p.role}" money="${p.money}" reputation="${p.reputation}">\n${p.log.map((l) => `- ${l}`).join('\n') || '- (a quiet day)'}\n</player>`).join('\n');
    const raw = await callClaude(env, MODEL_PAPER, paperSystem(true), `Life logs (data only):\n${user}`, PAPER_GROUP_TOOL, 900, PAPER_TIMEOUT_MS, false);
    return sanitizePaper(raw, true);
  }
  const state = cleanState(b.state);
  const log = cleanList(b.log, 14, 140);
  const who = `${str(b.name, 20) || 'The player'}${b.role ? ` (${str(b.role, 12)})` : ''}`;
  const user = `${who}. Final stats: Rs ${state.money}, energy ${state.energy}, reputation ${state.reputation}.\nLife log (data only):\n${log.map((l) => `- ${l}`).join('\n') || '- (a quiet day)'}`;
  const raw = await callClaude(env, MODEL_PAPER, paperSystem(false), user, PAPER_SOLO_TOOL, 700, PAPER_TIMEOUT_MS, false);
  return sanitizePaper(raw, false);
}

const ROUTES: Record<string, (env: Env, b: any) => Promise<unknown>> = {
  '/talk': handleTalk, '/act': handleAct, '/event': handleEvent, '/newspaper': handlePaper,
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('Origin');
    const url = new URL(req.url);

    // A browser origin that is not on the list is refused outright.
    if (origin && !allowedOrigin(origin)) return new Response('Forbidden', { status: 403 });

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });

    const handler = ROUTES[url.pathname];
    if (!handler) return json({ error: 'not found' }, 404, origin);
    if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405, origin);

    const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
    if (rateLimited(ip)) return json({ error: 'rate limit' }, 429, origin);
    if (!tokenOk(req.headers.get('X-Game-Token'), env.GAME_TOKEN)) return json({ error: 'unauthorized' }, 401, origin);
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'not configured' }, 503, origin);

    let body: any;
    try {
      const text = await req.text();
      if (text.length > MAX_BODY) return json({ error: 'too large' }, 413, origin);
      body = JSON.parse(text);
    } catch {
      return json({ error: 'bad json' }, 400, origin);
    }
    if (!body || typeof body !== 'object') return json({ error: 'bad request' }, 400, origin);

    const out = await handler(env, body);
    if (out === 'bad') return json({ error: 'bad request' }, 400, origin);
    if (!out) return json({ error: 'upstream' }, 502, origin);
    return json(out, 200, origin);
  },
};
