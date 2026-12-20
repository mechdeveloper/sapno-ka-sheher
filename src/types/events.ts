// Small typed event bus. Modules talk through it instead of importing each other. Lead-owned.
import type { Effects, EventEffect, Newspaper, PlaceId, PlayerInfo, ServerMsg, TimeOfDay } from './net';
import type { OfferView } from './GameState';

export interface GameEvents {
  'talk.request': { npcId: string; text: string };
  'talk.reply': { npcId: string; reply: string; offer?: OfferView; relationshipChange?: number; source: 'claude' | 'fallback' };
  'offer.accept': { offer: OfferView };
  'travel': { place: PlaceId };
  'time.advance': { timeOfDay: TimeOfDay };
  'story.card': { text: string; effects?: Effects; source: 'claude' | 'fallback' };
  'story.end': { headline: string };
  'net.welcome': Extract<ServerMsg, { type: 'welcome' }>;
  'net.players': { players: PlayerInfo[] };
  'net.pos': Extract<ServerMsg, { type: 'pos' }>;
  'net.chat': Extract<ServerMsg, { type: 'chat' }>;
  'net.offer': Extract<ServerMsg, { type: 'offer' }>;
  'net.deal': Extract<ServerMsg, { type: 'deal' }>;
  'net.event': { title: string; text: string; effects: EventEffect };
  'net.newspaper': { paper: Newspaper };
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
