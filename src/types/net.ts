// Room protocol (docs/GDD.md, section "Multiplayer"). JSON over one WebSocket,
// every message under 1 KB, at most 20 messages per second per socket. Lead-owned.

export type RoleId = 'raju' | 'sunita' | 'pappu' | 'dolly' | 'naya';
export type PlaceId = 'andheri' | 'csmt' | 'marine' | 'dharavi' | 'bkc';
export type OfferKind = 'chai' | 'vadapav' | 'ride' | 'audition' | 'auto_shift' | 'stall_shift';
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
  | { type: 'chat'; text: string }
  | { type: 'offer'; to: string; kind: OfferKind; price: number; dest?: PlaceId }
  | { type: 'answer'; offerId: string; accept: boolean; line?: string }
  | { type: 'travel'; place: PlaceId }
  | { type: 'logline'; text: string }
  | { type: 'end_day' };

// ---- Room -> clients
export type ServerMsg =
  | { type: 'welcome'; you: string; players: PlayerInfo[]; rolesTaken: Partial<Record<RoleId, string>>; ledger: MoneyLedgerEntry[]; timeOfDay: TimeOfDay }
  | { type: 'reject'; reason: string }
  | { type: 'pos'; from: string; place: PlaceId; x: number; z: number; heading: number; moving: boolean }
  | { type: 'chat'; from: string; text: string }
  | { type: 'offer'; id: string; from: string; kind: OfferKind; price: number; dest?: PlaceId }
  | { type: 'deal'; offerId: string; from: string; to: string; kind: OfferKind; price: number; effects: Effects }
  | { type: 'declined'; offerId: string }
  | { type: 'travel'; from: string; place: PlaceId }
  | { type: 'day_over'; logs: PlayerLog[] }
  | { type: 'newspaper'; paper: Newspaper }
  | { type: 'event'; title: string; text: string; effects: EventEffect }
  | { type: 'left'; clientId: string };
