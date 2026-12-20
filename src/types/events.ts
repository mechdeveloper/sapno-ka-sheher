// Small typed event bus. Modules talk through it instead of importing each other. Lead-owned.
import type { Effects, EventEffect, Newspaper, OfferKind, PlaceId, PlayerInfo, PlayerLog, RecentDeal, RoleId, ServerMsg, TimeOfDay } from './net';
import type { OfferView } from './GameState';

type Msg<T extends ServerMsg['type']> = Extract<ServerMsg, { type: T }>;

export interface GameEvents {
  // ---- solo / NPC flow
  'talk.request': { npcId: string; text: string };
  'talk.reply': { npcId: string; reply: string; offer?: OfferView; relationshipChange?: number; source: 'claude' | 'fallback' };
  'offer.accept': { offer: OfferView };
  'travel': { place: PlaceId };
  'player.restore': { place: PlaceId; x: number; z: number; heading: number }; // systems -> world after a reconnect welcome
  'time.advance': { timeOfDay: TimeOfDay };
  'story.card': { text: string; effects?: Effects; source: 'claude' | 'fallback' };
  'story.end': { headline: string };
  'state.changed': {};                                   // systems emits after any GameState change; HUD re-renders
  'game.new': { demoMode: boolean };                     // title screen Play button -> systems
  'act.request': { text: string };                       // action box -> systems (answered with story.card)

  // ---- network -> everyone (emitted by src/net)
  'net.status': { status: 'off' | 'connecting' | 'online' | 'reconnecting' };
  'net.welcome': Msg<'welcome'>;
  'net.reject': { reason: string };
  'net.players': { players: PlayerInfo[]; rolesTaken: Partial<Record<RoleId, string>> };
  'net.stats': Msg<'stats'>;
  'net.time': { timeOfDay: TimeOfDay };
  'net.pos': Msg<'pos'>;
  'net.chat': Msg<'chat'>;
  'net.offer': Msg<'offer'>;
  'net.audition_line': Msg<'audition_line'>;
  'net.deal': Msg<'deal'>;
  'net.declined': Msg<'declined'>;
  'net.travel': Msg<'travel'>;
  'net.event_request': { recentDeals: RecentDeal[] };    // host's client fetches /event and replies with 'room.event'
  'net.event': { title: string; text: string; effects: EventEffect };
  'net.day_over': { logs: PlayerLog[] };                 // host only
  'net.newspaper': { paper: Newspaper };
  'net.left': { clientId: string };

  // ---- local intents (emitted by UI / systems / world, handled by src/net or systems)
  'room.create': {};                                     // host: create a code, then join with name+role via 'room.join'
  'room.join': { code: string; name: string; role: RoleId };
  'room.leave': {};
  'room.peek': { code: string };                         // joiner typed a code: net connects read-only and emits net.players so taken roles show greyed
  'perf.set': { on: boolean };                           // HUD toggle -> world performance mode
  'player.tap': { clientId: string };                    // world -> UI: a remote avatar was tapped
  'offer.send': { to: string; kind: OfferKind; price: number; dest?: PlaceId };
  'offer.answer': { offerId: string; accept: boolean; line?: string };
  'audition.score': { offerId: string; score: number };
  'chat.send': { text: string };
  'pos.local': { place: PlaceId; x: number; z: number; heading: number; moving: boolean }; // world -> net, net throttles to 10 Hz
  'room.event': { title: string; text: string; effects: EventEffect };       // host client -> net after fetching /event
  'room.job': { kind: string; effects: Effects };
  'room.logline': { text: string };
  'day.end': {};                                         // host taps End the day
  'room.newspaper': { paper: Newspaper };                // host client -> net after fetching /newspaper
}

export type EventName = keyof GameEvents;
type Handler<K extends EventName> = (payload: GameEvents[K]) => void;

const handlers = new Map<EventName, Set<(payload: any) => void>>();

export const bus = {
  on<K extends EventName>(name: K, fn: Handler<K>): () => void {
    if (!handlers.has(name)) handlers.set(name, new Set());
    handlers.get(name)!.add(fn);
    return () => bus.off(name, fn);
  },
  off<K extends EventName>(name: K, fn: Handler<K>): void {
    handlers.get(name)?.delete(fn);
  },
  emit<K extends EventName>(name: K, payload: GameEvents[K]): void {
    handlers.get(name)?.forEach((fn) => fn(payload));
  },
};
