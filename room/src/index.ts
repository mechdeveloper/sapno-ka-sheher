// sapno-room: one Room Durable Object per room code. WebSocket Hibernation API, SQLite-backed storage.
import { DurableObject } from 'cloudflare:workers';
import type {
  ClientMsg, Effects, EventEffect, MoneyLedgerEntry, Newspaper, OfferKind, PlaceId, PlayerInfo, PlayerLog,
  RecentDeal, RoleId, ServerMsg, Stats, TimeOfDay,
} from '../../src/types/net';

interface Env { ROOM: DurableObjectNamespace }

// ---- Rules
const MAX_PLAYERS = 8;
const MAX_MSG_BYTES = 1024;
const MAX_NEWSPAPER_BYTES = 8192;
const MAX_MSGS_PER_SEC = 20;
const OFFER_TTL_MS = 20_000;
const SCORE_TTL_MS = 60_000;
const DROP_GRACE_MS = 60_000;
const FIRST_EVENT_MS = 2 * 60_000;
const EVENT_EVERY_MS = 3 * 60_000;
const TIME_EVERY_MS = 4 * 60_000;
const EVENT_FALLBACK_AFTER_MS = 30_000; // host client never answered event_request: the room picks a scripted event
const FALLBACK_EVENTS: { title: string; text: string; effects: EventEffect }[] = [
  { title: 'Monsoon hits Andheri', text: 'Heavy rain: rides cost double for 2 minutes.', effects: { kind: 'price_multiplier', role: 'pappu', multiplier: 2, seconds: 120 } },
  { title: 'Film shoot at the Studio Gate', text: 'A big shoot is on: auditions pay Rs 5,000 for 2 minutes.', effects: { kind: 'audition_pay', role: 'dolly', amount: 5000, seconds: 120 } },
  { title: 'Free chai day', text: 'Raju is feeling generous: chai is free for a minute.', effects: { kind: 'free_chai', role: 'raju', seconds: 60 } },
  { title: 'Local train strike', text: 'No trains today: everyone takes autos, rides cost 1.5x.', effects: { kind: 'price_multiplier', role: 'pappu', multiplier: 1.5, seconds: 120 } },
];
const START: Stats = { money: 2000, energy: 80, reputation: 0 };
const ROLES: RoleId[] = ['raju', 'sunita', 'pappu', 'dolly', 'naya'];
const PLACES: PlaceId[] = ['andheri', 'csmt', 'marine', 'dharavi', 'bkc'];
const OPEN_PLACES: PlaceId[] = ['andheri', 'csmt', 'marine'];
const TIMES: TimeOfDay[] = ['Morning', 'Afternoon', 'Evening', 'Night'];
const JOB_KINDS = ['chai', 'vadapav', 'ride', 'auto_shift', 'stall_shift', 'cast_extra', 'bun_maska', 'walk', 'act', 'travel'];
const SELLER_ROLE: Partial<Record<OfferKind, RoleId>> = { chai: 'raju', vadapav: 'sunita', ride: 'pappu', audition: 'dolly' };

interface Player {
  clientId: string; name: string; role: RoleId; place: PlaceId; stats: Stats;
  joinedAt: number; dropAt: number | null; log: string[]; lastJobAt: number;
  pos?: { x: number; z: number; heading: number };
}
interface Offer {
  id: string; from: string; to: string; kind: OfferKind; price: number; dest?: PlaceId;
  expires: number; stage: 'pending' | 'scoring'; line?: string;
}
interface ActiveEffect { effect: EventEffect; until: number }
interface RoomState {
  players: Record<string, Player>;
  hostId: string | null;
  timeOfDay: TimeOfDay;
  offers: Offer[];
  deals: RecentDeal[];
  effects: ActiveEffect[];
  nextEventAt: number;
  nextTimeAt: number;
  eventRequestedAt: number;
  dayOver: boolean;
  offerSeq: number;
  tag: string; // random per room instance so offer ids never repeat across rooms or resets
}

const freshState = (): RoomState => ({
  players: {}, hostId: null, timeOfDay: 'Morning', offers: [], deals: [], effects: [],
  nextEventAt: 0, nextTimeAt: 0, eventRequestedAt: 0, dayOver: false, offerSeq: 0,
  tag: Math.random().toString(36).slice(2, 6),
});

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const clean = (s: unknown, max: number) =>
  typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().slice(0, max) : '';

// ---- Origin check: Pages URL, its previews (one label, exact suffix on a parsed https hostname), localhost dev.
const PAGES_HOST = 'sapno-ka-sheher.pages.dev';
function originAllowed(origin: string | null): boolean {
  if (!origin) return false;
  if (origin === 'http://localhost:5173') return true;
  let u: URL;
  try { u = new URL(origin); } catch { return false; }
  if (u.protocol !== 'https:' || u.origin !== origin || u.port) return false;
  if (u.hostname === PAGES_HOST) return true;
  const suffix = '.' + PAGES_HOST;
  if (!u.hostname.endsWith(suffix)) return false;
  const label = u.hostname.slice(0, -suffix.length);
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/room\/([A-Za-z0-9]{4,8})$/);
    if (!m) return new Response('Not found', { status: 404 });
    if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
    if (!originAllowed(req.headers.get('Origin'))) return new Response('Forbidden', { status: 403 });
    const stub = env.ROOM.get(env.ROOM.idFromName(m[1].toUpperCase()));
    return stub.fetch(req);
  },
};

export class Room extends DurableObject<Env> {
  private s: RoomState = freshState();
  private rate = new Map<WebSocket, { sec: number; n: number }>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<RoomState>('s');
      if (saved) this.s = { ...freshState(), ...saved };
    });
  }

  async fetch(_req: Request): Promise<Response> {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ clientId: null });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  // ---- helpers
  private save() { void this.ctx.storage.put('s', this.s); this.schedule(); }
  private sockOf(clientId: string): WebSocket | null {
    for (const ws of this.ctx.getWebSockets()) {
      if ((ws.deserializeAttachment() as any)?.clientId === clientId) return ws;
    }
    return null;
  }
  private isOnline(p: Player) { return p.dropAt === null; }
  private info(p: Player): PlayerInfo {
    return { clientId: p.clientId, name: p.name, role: p.role, place: p.place, isHost: p.clientId === this.s.hostId, online: this.isOnline(p), stats: { ...p.stats }, pos: p.pos, x: p.pos?.x, z: p.pos?.z, heading: p.pos?.heading } as PlayerInfo;
  }
  private roster() {
    const list = Object.values(this.s.players).sort((a, b) => a.joinedAt - b.joinedAt);
    const rolesTaken: Partial<Record<RoleId, string>> = {};
    for (const p of list) if (p.role !== 'naya') rolesTaken[p.role] = p.clientId;
    return { players: list.map((p) => this.info(p)), rolesTaken };
  }
  private ledger(): MoneyLedgerEntry[] {
    return Object.values(this.s.players).map((p) => ({ clientId: p.clientId, stats: { ...p.stats } }));
  }
  private send(ws: WebSocket | null, msg: ServerMsg) {
    if (!ws) return;
    try { ws.send(JSON.stringify(msg)); } catch { /* socket gone */ }
  }
  private sendTo(clientId: string, msg: ServerMsg) { this.send(this.sockOf(clientId), msg); }
  private broadcast(msg: ServerMsg, exceptId?: string) {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      const id = (ws.deserializeAttachment() as any)?.clientId;
      if (!id || id === exceptId) continue;
      try { ws.send(data); } catch { /* ignore */ }
    }
  }
  private sendRoster() { this.broadcast({ type: 'players', ...this.roster() }); }
  private sendStats() { this.broadcast({ type: 'stats', ledger: this.ledger() }); }
  private applyEffects(p: Player, e: Effects) {
    p.stats.money = Math.max(0, Math.round(p.stats.money + (e.money ?? 0)));
    p.stats.energy = clamp(Math.round(p.stats.energy + (e.energy ?? 0)), 0, 100);
    p.stats.reputation = clamp(Math.round(p.stats.reputation + (e.reputation ?? 0)), 0, 100);
  }
  private advanceTime() {
    const i = TIMES.indexOf(this.s.timeOfDay);
    if (i < TIMES.length - 1) {
      this.s.timeOfDay = TIMES[i + 1];
      this.broadcast({ type: 'time', timeOfDay: this.s.timeOfDay });
    }
    this.s.nextTimeAt = Date.now() + TIME_EVERY_MS;
  }
  private ensureHost() {
    const cur = this.s.players[this.s.hostId ?? ''];
    if (cur && this.isOnline(cur)) return;
    const list = Object.values(this.s.players).sort((a, b) => a.joinedAt - b.joinedAt);
    const next = list.find((p) => this.isOnline(p)) ?? (cur ? cur : list[0]);
    this.s.hostId = next ? next.clientId : null;
  }
  private playerOf(ws: WebSocket): Player | null {
    const id = (ws.deserializeAttachment() as any)?.clientId;
    return id ? this.s.players[id] ?? null : null;
  }
  private activeMultiplier(role: RoleId): number {
    const now = Date.now();
    let m = 1;
    for (const a of this.s.effects) {
      if (a.until > now && a.effect.kind === 'price_multiplier' && (!a.effect.role || a.effect.role === role)) m *= a.effect.multiplier ?? 1;
    }
    return m;
  }
  private activeEffect(kind: EventEffect['kind'], role?: RoleId): EventEffect | null {
    const now = Date.now();
    return this.s.effects.find((a) => a.until > now && a.effect.kind === kind && (!a.effect.role || a.effect.role === role))?.effect ?? null;
  }

  // ---- deadlines: offers, dropped players, time of day, city event
  private schedule() {
    const ds: number[] = [];
    for (const o of this.s.offers) ds.push(o.expires);
    let anyOnline = false;
    for (const p of Object.values(this.s.players)) {
      if (p.dropAt !== null) ds.push(p.dropAt + DROP_GRACE_MS); else anyOnline = true;
    }
    if (this.s.eventRequestedAt) ds.push(this.s.eventRequestedAt + EVENT_FALLBACK_AFTER_MS);
    if (anyOnline) {
      if (this.s.timeOfDay !== 'Night') ds.push(this.s.nextTimeAt);
      ds.push(this.s.nextEventAt);
    }
    if (!ds.length) { void this.ctx.storage.deleteAlarm(); return; }
    void this.ctx.storage.setAlarm(Math.max(Date.now() + 50, Math.min(...ds)));
  }

  async alarm() {
    const now = Date.now();
    let rosterChanged = false;
    let statsChanged = false;

    // expired offers
    const keep: Offer[] = [];
    for (const o of this.s.offers) {
      if (o.expires > now) { keep.push(o); continue; }
      const reason = o.stage === 'scoring' ? 'Dolly did not score in time' : 'Offer expired';
      this.sendTo(o.from, { type: 'declined', offerId: o.id, reason });
      this.sendTo(o.to, { type: 'declined', offerId: o.id, reason });
    }
    this.s.offers = keep;

    // dropped players past the grace period
    for (const p of Object.values(this.s.players)) {
      if (p.dropAt !== null && p.dropAt + DROP_GRACE_MS <= now) { this.removePlayer(p.clientId); rosterChanged = true; }
    }
    this.s.effects = this.s.effects.filter((a) => a.until > now);
    if (this.s.eventRequestedAt && now - this.s.eventRequestedAt >= EVENT_FALLBACK_AFTER_MS) {
      this.s.eventRequestedAt = 0; // always reset, or the schedule would see a past deadline and spin
      if (!this.s.dayOver) this.fallbackEvent(now);
    }

    const anyOnline = Object.values(this.s.players).some((p) => this.isOnline(p));
    if (anyOnline) {
      if (this.s.timeOfDay !== 'Night' && this.s.nextTimeAt <= now) this.advanceTime();
      if (this.s.nextEventAt <= now) {
        this.s.nextEventAt = now + EVENT_EVERY_MS;
        const host = this.s.hostId;
        if (!this.s.dayOver) {
          if (host && this.s.players[host] && this.isOnline(this.s.players[host]) && this.sockOf(host)) {
            this.s.eventRequestedAt = now;
            this.sendTo(host, { type: 'event_request', recentDeals: this.s.deals.slice(-8) });
          } else this.fallbackEvent(now); // no live host client to ask
        }
      }
    }
    if (rosterChanged) { this.ensureHost(); this.sendRoster(); }
    if (statsChanged) this.sendStats();
    if (!Object.keys(this.s.players).length) { this.s = freshState(); }
    this.save();
  }

  private fallbackEvent(now: number) {
    const ev = FALLBACK_EVENTS[Math.floor(Math.random() * FALLBACK_EVENTS.length)];
    this.s.effects.push({ effect: ev.effects, until: now + (ev.effects.seconds ?? 120) * 1000 });
    this.broadcast({ type: 'event', ...ev });
  }

  private removePlayer(clientId: string) {
    delete this.s.players[clientId];
    this.s.offers = this.s.offers.filter((o) => o.from !== clientId && o.to !== clientId);
    this.broadcast({ type: 'left', clientId });
    this.ensureHost();
  }

  // ---- socket lifecycle
  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string') return;
    const sec = Math.floor(Date.now() / 1000);
    const r = this.rate.get(ws);
    if (!r || r.sec !== sec) this.rate.set(ws, { sec, n: 1 });
    else if (++r.n > MAX_MSGS_PER_SEC) return;

    if (raw.length > MAX_NEWSPAPER_BYTES) return;
    if (raw.length > MAX_MSG_BYTES && !raw.startsWith('{"type":"newspaper"')) return;
    let msg: ClientMsg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object' || typeof (msg as any).type !== 'string') return;

    if (msg.type === 'join') return this.onJoin(ws, msg);
    if ((msg as any).type === 'peek') {
      // read-only roster for the role picker: no player is created, nothing is stored
      this.send(ws, { type: 'players', ...this.roster() });
      try { ws.close(1000, 'peek'); } catch { /* ignore */ }
      return;
    }
    const me = this.playerOf(ws);
    if (!me) return;
    switch (msg.type) {
      case 'pos': return this.onPos(me, msg);
      case 'chat': {
        const text = clean(msg.text, 80);
        if (text) this.broadcast({ type: 'chat', from: me.clientId, text });
        return;
      }
      case 'travel': {
        if (!PLACES.includes(msg.place)) return;
        me.place = msg.place; me.pos = undefined;
        this.broadcast({ type: 'travel', from: me.clientId, place: msg.place }, me.clientId);
        this.save();
        return;
      }
      case 'offer': return this.onOffer(me, msg);
      case 'answer': return this.onAnswer(me, msg);
      case 'score': return this.onScore(me, msg);
      case 'job': return this.onJob(me, msg);
      case 'time_advance': {
        if (Date.now() - (this.s.nextTimeAt - TIME_EVERY_MS) < 2000) return; // de-duplicate several clients reporting one slot
        this.advanceTime(); this.save(); return;
      }
      case 'logline': {
        const text = clean(msg.text, 160);
        if (text && me.log.length < 60) { me.log.push(text); void this.ctx.storage.put('s', this.s); }
        return;
      }
      case 'event': return this.onEvent(me, msg);
      case 'end_day': {
        if (me.clientId !== this.s.hostId) return;
        this.s.dayOver = true;
        const logs: PlayerLog[] = Object.values(this.s.players).map((p) => ({ clientId: p.clientId, name: p.name, role: p.role, lines: p.log.slice(-12) }));
        this.send(ws, { type: 'day_over', logs });
        this.save();
        return;
      }
      case 'newspaper': {
        if (me.clientId !== this.s.hostId || !this.s.dayOver) return;
        const p = msg.paper as Newspaper;
        if (!p || typeof p.headline !== 'string') return;
        const paper: Newspaper = {
          headline: clean(p.headline, 140), subhead: clean(p.subhead, 200), story: clean(p.story, 1500),
          pull_quotes: (Array.isArray(p.pull_quotes) ? p.pull_quotes : []).slice(0, 8).map((q) => ({ npc: clean(q?.npc, 40), quote: clean(q?.quote, 200) })),
          sidebar_fact: clean(p.sidebar_fact, 240),
        };
        this.broadcast({ type: 'newspaper', paper });
        return;
      }
    }
  }

  async webSocketClose(ws: WebSocket, code: number) {
    this.onGone(ws, code === 4000);
  }
  async webSocketError(ws: WebSocket) { this.onGone(ws, false); }

  private onGone(ws: WebSocket, leave: boolean) {
    this.rate.delete(ws);
    const id = (ws.deserializeAttachment() as any)?.clientId as string | null;
    try { ws.close(leave ? 1000 : 1001, 'bye'); } catch { /* already closed */ }
    if (!id) return;
    const p = this.s.players[id];
    if (!p) return;
    // A newer socket for the same clientId (reconnect) already took over: nothing to do.
    const other = this.ctx.getWebSockets().find((w) => w !== ws && (w.deserializeAttachment() as any)?.clientId === id);
    if (other) return;
    if (leave) this.removePlayer(id); else p.dropAt = Date.now();
    this.ensureHost();
    if (!Object.keys(this.s.players).length) this.s = freshState();
    this.sendRoster();
    this.save();
  }

  // ---- handlers
  private onJoin(ws: WebSocket, msg: Extract<ClientMsg, { type: 'join' }>) {
    const clientId = clean(msg.clientId, 64);
    const name = clean(msg.name, 20) || 'Player';
    if (!clientId || !ROLES.includes(msg.role)) return this.reject(ws, 'Bad join');
    const att = ws.deserializeAttachment() as any;
    if (att?.clientId && att.clientId !== clientId) return this.reject(ws, 'Already joined');

    const existing = this.s.players[clientId];
    if (existing) {
      // reconnect: keep role, take over the old socket
      for (const w of this.ctx.getWebSockets()) {
        if (w !== ws && (w.deserializeAttachment() as any)?.clientId === clientId) {
          w.serializeAttachment({ clientId: null });
          try { w.close(4001, 'replaced'); } catch { /* ignore */ }
        }
      }
      existing.dropAt = null;
      if (name) existing.name = name;
    } else {
      if (Object.keys(this.s.players).length >= MAX_PLAYERS) return this.reject(ws, 'Room is full');
      if (msg.role !== 'naya' && Object.values(this.s.players).some((p) => p.role === msg.role)) return this.reject(ws, 'Role already taken');
      this.s.players[clientId] = {
        clientId, name, role: msg.role, place: 'andheri', stats: { ...START },
        joinedAt: Date.now(), dropAt: null, log: [], lastJobAt: 0,
      };
    }
    ws.serializeAttachment({ clientId });
    const now = Date.now();
    if (this.s.nextTimeAt < now) this.s.nextTimeAt = now + TIME_EVERY_MS;
    if (this.s.nextEventAt === 0) this.s.nextEventAt = now + FIRST_EVENT_MS; // first event comes early so a demo sees one
    else if (this.s.nextEventAt < now) this.s.nextEventAt = now + EVENT_EVERY_MS;
    this.ensureHost();
    const { players, rolesTaken } = this.roster();
    this.send(ws, { type: 'welcome', you: clientId, players, rolesTaken, ledger: this.ledger(), timeOfDay: this.s.timeOfDay });
    this.broadcast({ type: 'players', players, rolesTaken }, clientId);
    this.save();
  }

  private reject(ws: WebSocket, reason: string) {
    this.send(ws, { type: 'reject', reason });
    try { ws.close(4002, reason); } catch { /* ignore */ }
  }

  private onPos(me: Player, m: Extract<ClientMsg, { type: 'pos' }>) {
    const x = num(m.x), z = num(m.z), h = num(m.heading);
    if (x === null || z === null || h === null || !PLACES.includes(m.place)) return;
    const placeChanged = me.place !== m.place;
    me.place = m.place;
    me.pos = { x, z, heading: h };
    if (placeChanged || !m.moving) void this.ctx.storage.put('s', this.s); // persist when stopping, not every step
    this.broadcast({ type: 'pos', from: me.clientId, place: m.place, x, z, heading: h, moving: !!m.moving }, me.clientId);
  }

  private newOfferId() { return `o${this.s.tag}${++this.s.offerSeq}`; }

  private onOffer(me: Player, m: Extract<ClientMsg, { type: 'offer' }>) {
    const id = this.newOfferId();
    const fail = (reason: string) => this.sendTo(me.clientId, { type: 'declined', offerId: id, reason });
    const to = this.s.players[m.to];
    if (!to || to.clientId === me.clientId || !this.isOnline(to)) return fail('Player not available');
    if (!this.sockOf(to.clientId)) return fail('Player not connected, try again'); // online flag set but no live socket
    if (SELLER_ROLE[m.kind] !== me.role) return fail('Your role cannot make that offer');
    if (me.place !== to.place) return fail('Not in the same place');
    let price = num(m.price);
    if (m.kind === 'audition') price = 0;
    else if (price === null || Math.round(price) < 1 || Math.round(price) > 5000) return fail('Price must be 1 to 5000');
    else price = Math.round(price);
    let dest: PlaceId | undefined;
    if (m.kind === 'ride') {
      if (!OPEN_PLACES.includes(m.dest as PlaceId)) return fail('Pick a place to go');
      dest = m.dest;
    }
    // Apply any active city event now, so the card shows exactly what will be charged.
    if (m.kind === 'chai' && this.activeEffect('free_chai', me.role)) price = 0;
    else if (m.kind !== 'audition') price = clamp(Math.round(price! * this.activeMultiplier(me.role)), 1, 5000);
    if (this.s.offers.some((o) => o.to === to.clientId)) return fail('They are busy with another offer');
    if (this.s.offers.filter((o) => o.from === me.clientId).length >= 3) return fail('Too many open offers');
    const offer: Offer = { id, from: me.clientId, to: to.clientId, kind: m.kind, price, dest, expires: Date.now() + OFFER_TTL_MS, stage: 'pending' };
    this.s.offers.push(offer);
    this.sendTo(to.clientId, { type: 'offer', id, from: me.clientId, kind: m.kind, price, dest });
    this.save();
  }

  private closeOffer(o: Offer) { this.s.offers = this.s.offers.filter((x) => x !== o); }
  private decline(o: Offer, reason: string, only?: string) {
    this.closeOffer(o);
    for (const id of new Set([o.from, o.to])) if (!only || id === only) this.sendTo(id, { type: 'declined', offerId: o.id, reason });
    this.save();
  }
  private recordDeal(o: Offer, price: number) {
    this.s.deals.push({ from: this.s.players[o.from]?.name ?? '?', to: this.s.players[o.to]?.name ?? '?', kind: o.kind, price });
    if (this.s.deals.length > 20) this.s.deals.shift();
  }

  private onAnswer(me: Player, m: Extract<ClientMsg, { type: 'answer' }>) {
    const o = this.s.offers.find((x) => x.id === m.offerId);
    if (!o || o.to !== me.clientId || o.stage !== 'pending') return;
    if (o.expires <= Date.now()) return this.decline(o, 'Offer expired');
    const seller = this.s.players[o.from];
    if (!seller) return this.decline(o, 'Seller left');
    if (!m.accept) return this.decline(o, 'Declined', o.from);

    if (o.kind === 'audition') {
      const line = clean(m.line, 120);
      if (!line) return this.decline(o, 'No line given');
      o.stage = 'scoring'; o.line = line; o.expires = Date.now() + SCORE_TTL_MS;
      this.sendTo(seller.clientId, { type: 'audition_line', offerId: o.id, from: me.clientId, line });
      this.save();
      return;
    }

    // chai / vadapav / ride: the answering player is the buyer
    const price = o.price; // already includes any city event multiplier (applied when the offer was made)
    if (me.stats.money < price) return this.decline(o, 'Not enough money');
    const effects: Effects = { money: -price };
    if (o.kind === 'chai') effects.energy = 10;
    else if (o.kind === 'vadapav') effects.energy = 15;
    else if (o.kind === 'ride') effects.timeCost = 1;
    this.applyEffects(me, effects);
    this.applyEffects(seller, { money: price });
    this.closeOffer(o);
    this.recordDeal(o, price);
    const deal: ServerMsg = { type: 'deal', offerId: o.id, from: o.from, to: o.to, kind: o.kind, price, effects, ledger: this.ledger() };
    this.sendTo(o.from, deal); this.sendTo(o.to, deal);
    if (o.kind === 'ride' && o.dest) {
      me.place = o.dest; seller.place = o.dest; me.pos = undefined; seller.pos = undefined;
      this.broadcast({ type: 'travel', from: me.clientId, place: o.dest });
      this.broadcast({ type: 'travel', from: seller.clientId, place: o.dest });
      this.advanceTime();
    }
    this.sendStats();
    this.save();
  }

  private onScore(me: Player, m: Extract<ClientMsg, { type: 'score' }>) {
    const o = this.s.offers.find((x) => x.id === m.offerId);
    if (!o || o.from !== me.clientId || o.stage !== 'scoring') return;
    const score = num(m.score);
    if (score === null) return;
    const s = clamp(Math.round(score), 1, 10);
    const actor = this.s.players[o.to];
    if (!actor) return this.decline(o, 'Actor left');
    this.closeOffer(o);
    if (s < 7) {
      for (const id of [o.from, o.to]) this.sendTo(id, { type: 'declined', offerId: o.id, reason: `Scored ${s}/10, not cast` });
      this.save();
      return;
    }
    const pay = this.activeEffect('audition_pay') ? clamp(Math.round(this.activeEffect('audition_pay')!.amount ?? 3000), 3000, 5000) : 3000;
    const effects: Effects = { money: pay, reputation: 10, timeCost: 1 };
    this.applyEffects(actor, effects);
    this.applyEffects(me, { reputation: 3 });
    this.recordDeal(o, pay);
    const deal: ServerMsg = { type: 'deal', offerId: o.id, from: o.from, to: o.to, kind: 'audition', price: 0, effects, ledger: this.ledger() };
    this.sendTo(o.from, deal); this.sendTo(o.to, deal);
    this.advanceTime();
    this.sendStats();
    this.save();
  }

  private onJob(me: Player, m: Extract<ClientMsg, { type: 'job' }>) {
    if (!JOB_KINDS.includes(m.kind as string) || !m.effects || typeof m.effects !== 'object') return;
    const now = Date.now();
    if (now - me.lastJobAt < 500) return;
    me.lastJobAt = now;
    const e = m.effects;
    const eff: Effects = {
      money: clamp(Math.round(num(e.money) ?? 0), -5000, 5000),
      energy: clamp(Math.round(num(e.energy) ?? 0), -30, 30),
      reputation: clamp(Math.round(num(e.reputation) ?? 0), -10, 10),
    };
    this.applyEffects(me, eff);
    if (e.timeCost === 1) this.advanceTime();
    this.sendStats();
    this.save();
  }

  private onEvent(me: Player, m: Extract<ClientMsg, { type: 'event' }>) {
    const now = Date.now();
    if (me.clientId !== this.s.hostId || now - this.s.eventRequestedAt > 90_000) return;
    const ef = m.effects as EventEffect;
    const kinds = ['price_multiplier', 'audition_pay', 'free_chai'];
    if (!ef || !kinds.includes(ef.kind)) return;
    const effect: EventEffect = { kind: ef.kind };
    if (ef.role && ROLES.includes(ef.role)) effect.role = ef.role;
    if (ef.kind === 'price_multiplier') effect.multiplier = clamp(num(ef.multiplier) ?? 1, 0.5, 3);
    if (ef.kind === 'audition_pay') effect.amount = clamp(Math.round(num(ef.amount) ?? 3000), 3000, 5000);
    effect.seconds = clamp(Math.round(num(ef.seconds) ?? 120), 10, 300);
    const title = clean(m.title, 60), text = clean(m.text, 200);
    if (!title) return;
    this.s.eventRequestedAt = 0; // only a valid answer cancels the fallback
    this.s.effects.push({ effect, until: now + effect.seconds * 1000 });
    this.broadcast({ type: 'event', title, text, effects: effect });
    this.save();
  }
}
