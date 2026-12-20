// The one typed game state. Lead-owned; other folders request changes from the lead.
import type { EventEffect, Newspaper, PlaceId, PlayerInfo, RoleId, TimeOfDay } from './net';

export type { PlaceId, PlayerInfo, RoleId, TimeOfDay } from './net';

export interface NpcMemory {
  relationship: number;   // -100..100, changed by -5..5 per chat
  memories: string[];     // short notes, the last 6 are sent to Claude
}

export interface OfferView {
  id: string;
  npcId?: string;         // set for offers from Claude NPCs
  from?: string;          // clientId, set for offers from players
  kind: string;
  price: number;
  dest?: PlaceId;
}

export interface ActiveEvent { title: string; text: string; effects: EventEffect; until: number }

export interface GameState {
  money: number;          // Rs, start 2000
  energy: number;         // 0..100, start 80
  reputation: number;     // 0..100, start 0
  timeOfDay: TimeOfDay;
  place: PlaceId;
  demoMode: boolean;      // income x3
  performanceMode: boolean;
  npcs: Record<string, NpcMemory>;
  lifeLog: string[];
  lastReply: string;
  lastOffer: OfferView | null;      // last offer from a Claude NPC
  headline: string;       // newspaper headline once shown, else ''
  stall: { owned: boolean; spot: string | null; profit: number };
  // multiplayer
  roomCode: string;       // '' when solo
  clientId: string;
  isHost: boolean;
  players: PlayerInfo[];
  myRole: RoleId | null;
  netStatus: 'off' | 'connecting' | 'online' | 'reconnecting';
  incomingOffer: OfferView | null;  // offer from another player waiting for Accept/Decline
  activeEvent: ActiveEvent | null;
  paper: Newspaper | null;
}
