// Static copy and lookup tables for the UI (roles, places, offer labels, Hinglish micro-copy).
import type { PlaceId, RoleId } from '../types/net';
import { BALANCE } from '../systems/balance';

export const ROLE_ORDER: RoleId[] = ['raju', 'sunita', 'pappu', 'dolly', 'naya'];
export const ROLES: Record<RoleId, { name: string; title: string; blurb: string; col: string; action: string }> = {
  raju: { name: 'Raju', title: 'Chaiwala', blurb: 'Sells cutting chai. Knows all the gossip.', col: '#F2A541', action: 'Sell chai' },
  sunita: { name: 'Sunita Tai', title: 'Vada pav seller', blurb: 'Garam vada pav since 1998.', col: '#E4572E', action: 'Sell vada pav' },
  pappu: { name: 'Pappu', title: 'Auto driver', blurb: 'Haggle, then ride anywhere.', col: '#FFC93C', action: 'Offer ride' },
  dolly: { name: 'Dolly', title: 'Casting director', blurb: 'Scores filmy lines. 7 or more gets cast.', col: '#C77DFF', action: 'Audition' },
  naya: { name: 'Naya in Mumbai', title: 'Newcomer', blurb: 'Just arrived. Take jobs, make friends.', col: '#5DCAA5', action: '' },
};

export const PLACE_NAME: Record<PlaceId, string> = {
  andheri: 'Andheri West', csmt: 'CSMT & Fort', marine: 'Marine Drive', dharavi: 'Dharavi', bkc: 'BKC',
};
export const OPEN_PLACES: PlaceId[] = ['andheri', 'csmt', 'marine'];

export const rs = (n: number) => '\u20B9' + Math.round(n || 0).toLocaleString('en-IN');
export const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

export const CHIPS = ['Kya haal?', 'Chai milegi?', 'Chalo!'];
export const MAX_CHAT = BALANCE.clamp.chatChars;

export const KIND_LABEL: Record<string, string> = {
  chai: 'Cutting chai', vadapav: 'Vada pav', ride: 'Auto ride', audition: 'Audition',
  auto_shift: 'Auto shift', stall_shift: 'Help at the stall', cast_extra: 'Cast as an extra',
  bun_maska: 'Bun maska', walk: 'Walk by the sea',
};

/** Short effect text for an NPC or player offer kind. */
export function kindBlurb(kind: string, price: number, dest?: string): string {
  switch (kind) {
    case 'chai': return `${rs(price || -BALANCE.chai.money)} \u00B7 +${BALANCE.chai.energy} energy`;
    case 'vadapav': return `${rs(price || -BALANCE.vadapav.money)} \u00B7 +${BALANCE.vadapav.energy} energy`;
    case 'ride': return `${rs(price)}${dest ? ' to ' + PLACE_NAME[dest as PlaceId] : ''}`;
    case 'audition': return `Pays ${rs(BALANCE.audition.pay)} if you score ${BALANCE.audition.passScore}+`;
    case 'auto_shift': return `+${rs(BALANCE.autoShift.money)} \u00B7 ${BALANCE.autoShift.energy} energy`;
    case 'stall_shift': return `+${rs(BALANCE.stallShift.money)} \u00B7 ${BALANCE.stallShift.energy} energy`;
    case 'cast_extra': return `+${rs(BALANCE.audition.pay)} \u00B7 reputation +${BALANCE.audition.reputation}`;
    case 'bun_maska': return `${rs(-BALANCE.bunMaska.money)} \u00B7 +${BALANCE.bunMaska.energy} energy`;
    case 'walk': return `+${BALANCE.walk.energy} energy \u00B7 reputation +${BALANCE.walk.reputation}`;
    default: return price ? rs(price) : '';
  }
}

const WIN = ['Paisa vasool!', 'Arre waah!', 'Jugaad successful!', 'Ek number!', 'Kya baat hai!'];
const OOPS = ['Arre yaar, chalo koi baat nahi.', 'Next time pakka.', 'Mumbai hai, sab chalta hai.'];
let w = 0;
export const winLine = () => WIN[w++ % WIN.length];
export const oopsLine = () => OOPS[w++ % OOPS.length];

export const roleName = (r: RoleId | string | null | undefined) => (r && (ROLES as any)[r]?.name) || '';
