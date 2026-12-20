// Every offer kind and what it does to the player. Effects always come from balance.ts, never from reply text.
import type { Effects, NpcOfferKind, PlaceId, TimeOfDay } from '../types/net';
import type { GameState, OfferView } from '../types/GameState';
import { BALANCE as B } from './balance';

export const SLOTS: TimeOfDay[] = ['Morning', 'Afternoon', 'Evening', 'Night'];
export const nextSlot = (t: TimeOfDay): TimeOfDay => SLOTS[Math.min(SLOTS.indexOf(t) + 1, SLOTS.length - 1)];
export const canon = (id: string) => (id === 'tai' ? 'sunita' : id);

/** Which offers each Claude NPC may make. */
export const NPC_OFFERS: Record<string, NpcOfferKind[]> = {
  raju: ['chai', 'stall_shift'],
  sunita: ['vadapav', 'stall_shift'],
  pappu: ['ride', 'auto_shift'],
  dolly: ['cast_extra'],
  farokh: ['bun_maska'],
  anjali: ['walk'],
};

export const isOpenPlace = (p: string) => (B.openPlaces as readonly string[]).includes(p);
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
export const clampPrice = (n: number) => clamp(Math.round(Number(n) || 0), B.price.min, B.price.max);

/** Income x3 in demo mode (positive money only). */
export const income = (s: GameState, money: number) => (money > 0 && s.demoMode ? money * B.demoIncomeMultiplier : money);

export interface Resolved { ok: true; kind: NpcOfferKind; effects: Effects; label: string; dest?: PlaceId; stall?: boolean }
export interface Refused { ok: false; why: string }

function eventFor(s: GameState) {
  const e = s.activeEvent;
  return e && e.until > Date.now() ? e.effects : null;
}

/** Turn an NPC offer into effects. The kind must be allowed for that NPC. */
export function resolveNpcOffer(s: GameState, offer: OfferView): Resolved | Refused {
  const npc = canon(offer.npcId || '');
  const kind = offer.kind as NpcOfferKind;
  if (!NPC_OFFERS[npc]?.includes(kind)) return { ok: false, why: 'Ye offer abhi nahi ho sakta.' };
  const ev = eventFor(s);
  let effects: Effects;
  let label = kind as string;
  let dest: PlaceId | undefined;
  let stall = false;
  switch (kind) {
    case 'chai':
      effects = { money: ev?.kind === 'free_chai' ? 0 : B.chai.money, energy: B.chai.energy }; label = 'Cutting chai'; break;
    case 'vadapav':
      effects = { money: B.vadapav.money, energy: B.vadapav.energy }; label = 'Vada pav'; break;
    case 'bun_maska':
      effects = { money: B.bunMaska.money, energy: B.bunMaska.energy }; label = 'Bun maska'; break;
    case 'walk':
      effects = { energy: B.walk.energy, reputation: B.walk.reputation }; label = 'Walk and talk'; break;
    case 'auto_shift':
      effects = { money: income(s, B.autoShift.money), energy: B.autoShift.energy, timeCost: B.autoShift.timeSlots }; label = 'Auto shift'; break;
    case 'stall_shift':
      effects = { money: income(s, B.stallShift.money), energy: B.stallShift.energy, reputation: B.stallShift.reputation, timeCost: B.stallShift.timeSlots };
      label = 'Stall shift'; stall = true; break;
    case 'cast_extra': {
      const pay = ev?.kind === 'audition_pay' && ev.amount ? ev.amount : B.audition.pay;
      effects = { money: income(s, pay), reputation: B.audition.reputation, timeCost: B.audition.timeSlots }; label = 'Cast as an extra'; break;
    }
    case 'ride': {
      let fare = clampPrice(Math.max(offer.price || B.ride.defaultFare, B.ride.floorFare));
      if (ev?.kind === 'price_multiplier' && (!ev.role || ev.role === 'pappu') && ev.multiplier) fare = clampPrice(fare * ev.multiplier);
      effects = { money: -fare, timeCost: B.ride.timeSlots }; label = 'Auto ride';
      if (offer.dest && isOpenPlace(offer.dest) && offer.dest !== s.place) dest = offer.dest;
      break;
    }
    default: return { ok: false, why: 'Ye offer abhi nahi ho sakta.' };
  }
  return { ok: true, kind, effects, label, dest, stall };
}

/** Can the player pay for / do this? Returns an in-character reason when not. */
export function blocker(s: GameState, e: Effects): string | null {
  if ((e.money ?? 0) < 0 && s.money + (e.money as number) < 0) return 'Paisa kam hai, boss.';
  if ((e.energy ?? 0) < 0 && s.energy + (e.energy as number) < 0) return 'Thak gaye ho, thoda chai pi lo pehle.';
  return null;
}

/** Apply effects to a local (solo) state with clamps. Returns the applied deltas. */
export function applyLocal(s: GameState, e: Effects): void {
  s.money = Math.max(0, Math.round(s.money + (e.money ?? 0)));
  s.energy = clamp(Math.round(s.energy + (e.energy ?? 0)), B.limits.energyMin, B.limits.energyMax);
  s.reputation = clamp(Math.round(s.reputation + (e.reputation ?? 0)), B.limits.reputationMin, B.limits.reputationMax);
}

/** Clamp an /act reply to the allowed ranges before it touches state. */
export function clampAct(s: GameState, raw: { money?: number; energy?: number; reputation?: number }, timeCost?: number): Effects {
  const c = B.clamp.act;
  const money = clamp(Math.round(Number(raw.money) || 0), -c.money, c.money);
  let e: Effects = {
    money: income(s, money),
    energy: clamp(Math.round(Number(raw.energy) || 0), -c.energy, c.energy),
    reputation: clamp(Math.round(Number(raw.reputation) || 0), -c.reputation, c.reputation),
    timeCost: timeCost ? 1 : 0,
  };
  // Never spend more than the player has, never go below zero energy.
  if ((e.money as number) < 0) e.money = -Math.min(-(e.money as number), s.money);
  if ((e.energy as number) < 0) e.energy = -Math.min(-(e.energy as number), s.energy);
  return e;
}
