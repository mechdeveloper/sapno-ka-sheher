// Room protocol (docs/GDD.md, section "Multiplayer"). JSON over one WebSocket,
// every message under 1 KB, at most 20 messages per second per socket. Lead-owned.

export type RoleId = 'raju' | 'sunita' | 'pappu' | 'dolly' | 'naya';
export type PlaceId = 'andheri' | 'csmt' | 'marine' | 'dharavi' | 'bkc';
/** Deals between players. */
export type OfferKind = 'chai' | 'vadapav' | 'ride' | 'audition' | 'auto_shift' | 'stall_shift';
/** Offers from Claude NPCs (applied by systems code, never by reply text). */
export type NpcOfferKind = 'chai' | 'vadapav' | 'ride' | 'auto_shift' | 'stall_shift' | 'cast_extra' | 'bun_maska' | 'walk';
export type TimeOfDay = 'Morning' | 'Afternoon' | 'Evening' | 'Night';

export interface Stats { money: number; energy: number; reputation: number }

export interface PlayerInfo {
  clientId: string;
  name: string;
  role: RoleId;
  place: PlaceId;
  isHost: boolean;
  online: boolean;
  stats: Stats;
  pos?: { x: number; z: number; heading: number }; // last known position, for reconnect (optional, backward compatible)
  x?: number; z?: number; heading?: number;        // same position as flat fields (optional)
}

/** Changes applied to a player's stats by a deal or event. */
export interface Effects { money?: number; energy?: number; reputation?: number; timeCost?: 0 | 1 }

export interface MoneyLedgerEntry { clientId: string; stats: Stats }

export interface EventEffect {
  kind: 'price_multiplier' | 'audition_pay' | 'free_chai';
  role?: RoleId;
  multiplier?: number;
  amount?: number;
  seconds?: number;
}

export interface RecentDeal { from: string; to: string; kind: OfferKind; price: number }

export interface PlayerLog { clientId: string; name: string; role: RoleId; lines: string[] }

export interface PaperPlayer { name: string; role: RoleId; money: number; reputation: number; log: string[] }
export interface Newspaper {
  headline: string;
  subhead: string;
  story: string;
  pull_quotes: { npc: string; quote: string }[];
  sidebar_fact: string;
}

// ---- Client -> room
export type ClientMsg =
  | { type: 'join'; clientId: string; name: string; role: RoleId }
  | { type: 'pos'; place: PlaceId; x: number; z: number; heading: number; moving: boolean }
  | { type: 'peek' }                                                       // read-only: the room replies with 'players' and nothing else changes
  | { type: 'chat'; text: string }
  | { type: 'offer'; to: string; kind: OfferKind; price: number; dest?: PlaceId }
  | { type: 'answer'; offerId: string; accept: boolean; line?: string }   // line: the actor's filmy line for an audition
  | { type: 'score'; offerId: string; score: number }                      // Dolly scores 1..10
  | { type: 'travel'; place: PlaceId }
  | { type: 'job'; kind: NpcOfferKind | 'act' | 'travel'; effects: Effects }          // Naya/NPC job or /act; the room clamps it
  | { type: 'time_advance' }                                               // a deal or job cost one slot
  | { type: 'logline'; text: string }
  | { type: 'event'; title: string; text: string; effects: EventEffect }   // host only, answer to event_request
  | { type: 'end_day' }                                                    // host only
  | { type: 'newspaper'; paper: Newspaper };                               // host only, relayed to all

// ---- Room -> clients
export type ServerMsg =
  | { type: 'welcome'; you: string; players: PlayerInfo[]; rolesTaken: Partial<Record<RoleId, string>>; ledger: MoneyLedgerEntry[]; timeOfDay: TimeOfDay }
  | { type: 'reject'; reason: string }
  | { type: 'players'; players: PlayerInfo[]; rolesTaken: Partial<Record<RoleId, string>> } // roster change: join, leave, host handover, reconnect
  | { type: 'stats'; ledger: MoneyLedgerEntry[] }                                          // authoritative numbers after any change
  | { type: 'time'; timeOfDay: TimeOfDay }
  | { type: 'pos'; from: string; place: PlaceId; x: number; z: number; heading: number; moving: boolean }
  | { type: 'chat'; from: string; text: string }
  | { type: 'offer'; id: string; from: string; kind: OfferKind; price: number; dest?: PlaceId }
  | { type: 'audition_line'; offerId: string; from: string; line: string }                 // to Dolly only
  | { type: 'deal'; offerId: string; from: string; to: string; kind: OfferKind; price: number; effects: Effects; ledger: MoneyLedgerEntry[] }
  | { type: 'declined'; offerId: string; reason?: string }
  | { type: 'travel'; from: string; place: PlaceId }
  | { type: 'event_request'; recentDeals: RecentDeal[] }                                   // to the host only, every 3 minutes
  | { type: 'event'; title: string; text: string; effects: EventEffect }
  | { type: 'day_over'; logs: PlayerLog[] }                                                // to the host only
  | { type: 'newspaper'; paper: Newspaper }
  | { type: 'left'; clientId: string };
