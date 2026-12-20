// Offline fallbacks: canned NPC lines, scripted talk/act outcomes, newspaper templates and city events.
// Used whenever Claude is unavailable, so the game always works. NPC_FALLBACKS is keyed by NPC id
// (raju, tai, pappu from the concept, plus dolly, farokh, anjali).
import type { EventEffect, Newspaper, PaperPlayer } from '../types/net';
import { OFFER_PRICE, PAPPU_LOWEST_FARE, RIDE_MAX_FARE, resolveNpcId } from './personas';
import type { PersonaOffer } from './personas';
import type { ActResult, StateSummary, TalkResult } from './validate';
import { clamp } from './validate';

export const NPC_FALLBACKS: Record<string, { lines: string[]; open: string; chips: string[]; replies: string[] }> = {
  raju: {
    lines: ['Cutting chai, garam garam!', 'Boss, ek chai? Fresh hai!', 'Station pe aaj bahut bheed hai.'],
    open: 'Arre, aao aao! Cutting chai, ₹10. Aur sunao, kaam mila?',
    chips: ['One cutting chai, please', 'Any work going?', "What's the gossip today?"],
    replies: ['Ye lo, garam garam. Andheri ki sabse best chai, guarantee! (+10 energy)', 'Kal subah station pe vada pav ka stall khali hai. Owner bimar hai. Baat karun?', 'Pinto bhai Bandra mein prices gira raha hai. Kuch toh plan chal raha hai…'],
  },
  tai: {
    lines: ['Vada pav, ₹20! Garam!', 'Extra chutney? Free hai beta.'],
    open: 'Beta, khali pet ghoomega? Ek vada pav le, ₹20.',
    chips: ['Two vada pavs', 'Teach me your chutney recipe', 'Want a business partner?'],
    replies: ['Do vada pav, extra lehsun chutney. Pet bhar ke kha. (+20 energy)', 'Recipe? Hahaha! Pehle teen mahine mere saath kaam kar, phir dekhenge.', 'Partner? Tu? Accha… kal 6 baje aa. Dekhte hain kitna dum hai.'],
  },
  pappu: {
    lines: ['Bandra? Meter se chalega.', 'Baarish mein double, boss.'],
    open: 'Kahan jaana hai, boss? Baarish hai, thoda extra lagega.',
    chips: ['Bandra, by meter', '₹100 flat, final offer', 'Do you need a driver?'],
    replies: ['Meter se? Accha theek hai… par traffic mein meter bhi rota hai. Baitho!', '₹100? Boss, petrol ka rate dekha hai? ₹150, last price. Aapke liye ₹130.', 'Mera bhai ka auto khali hai, raat ki shift. ₹500 rent, baaki tumhara.'],
  },
  dolly: {
    lines: ['Next! No, not you. Next!', 'Give me a line. Make me feel something.'],
    open: 'Ek filmy dialogue bolo. Make it count, I have seen 400 auditions this week.',
    chips: ['Mere paas maa hai!', 'Picture abhi baaki hai, mere dost', 'Any roles going?'],
    replies: ['Hmm. Not terrible. Say it again with feeling.', 'Casting is a long road, beta. Bring me a line.', 'Everyone wants to be a hero. Who wants to be a lamp post?'],
  },
  farokh: {
    lines: ['Bun maska, chai? In our time...', 'Sit, sit. The tea is hot.'],
    open: 'Come, dikra, sit. Fresh bun maska and chai. In our time this cafe never closed.',
    chips: ['One bun maska, please', 'Tell me about old Bombay', 'Any work going?'],
    replies: ['Here, bun maska with chai. Eat slowly, what is the hurry? (+20 energy)', 'Old Bombay had trams, dikra, and time to talk. Now everyone is running.', 'Work? Wash two cups and you are family. Come back tomorrow.'],
  },
  anjali: {
    lines: ['The sea always listens.', 'Rehearsing my big scene, shh.'],
    open: 'Oh, hi! Sorry, I was rehearsing for an audition. Come, walk with me?',
    chips: ['Walk with you?', 'How is the acting life?', 'Any tips for Mumbai?'],
    replies: ['Chalo, sea breeze is free and it works better than chai. (+15 energy)', 'Honestly? Hard. But every rejection is just a scene I have not finished.', 'Be kind, carry an umbrella, and never trust the first auto fare.'],
  },
};

// Shop chat (tap a shop sign): same three canned lines for every shop.
export const SHOP_FALLBACK = {
  open: 'Aaiye, aaiye! What do you need?',
  chips: ['What do you sell?', 'Any work here?', 'Give me a discount, na'],
  replies: ['Sab kuch milega, sahab: chai-biscuit se leke umbrella tak. Batao?', 'Kaam? Diwali se pehle helper chahiye. Kal subah aana.', 'Discount? Aap pehli baar aaye ho, isliye 10% off. Bas!'],
};

// ---------------------------------------------------------------------------------------------
// Scripted talk: always returns a reply, and an offer wherever the character has one to make.

const pick = <T,>(a: T[], seed: string): T => a[[...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % a.length];
const WORK = /\b(work|shift|job|kaam|earn|paisa|help|drive|driver|hire|stall)\b/i;

function offerOf(id: PersonaOffer, price = OFFER_PRICE[id]) { return { id, price }; }

export function fallbackTalk(npcId: string, text: string, state?: Partial<StateSummary>): TalkResult {
  const id = resolveNpcId(npcId);
  const t = String(text || '');
  const base = { relationship_change: 1, memory_note: `Player said: ${t.slice(0, 60)}` };
  switch (id) {
    case 'raju':
      if (WORK.test(t)) return { ...base, reply: 'Kaam? Aaj stall pe bheed hai, boss. Haath bata de, ₹400 pakka. Thak jayega par!', offer: offerOf('stall_shift') };
      return { ...base, reply: 'Ye lo, garam garam cutting chai, ₹10. Andheri ki sabse best, guarantee!', offer: offerOf('chai') };
    case 'tai':
      if (WORK.test(t)) return { ...base, reply: 'Kaam chahiye? Chal, aaj mere saath tal vada. ₹400 milenge, aur gaali free.', offer: offerOf('stall_shift') };
      return { ...base, reply: 'Beta, khali pet mat ghoom. Garam vada pav, ₹20, extra chutney.', offer: offerOf('vadapav') };
    case 'pappu': {
      if (WORK.test(t)) return { ...base, reply: 'Shift chahiye? Bhai ka auto khali hai. Dinbhar chala, ₹600 tera. Thak jayega, boss.', offer: offerOf('auto_shift') };
      const m = t.match(/(\d{2,4})/);
      const asked = m ? Number(m[1]) : 0;
      if (asked && asked < PAPPU_LOWEST_FARE) return { ...base, reply: `₹${asked}? Boss, petrol ka rate dekha hai? Aapke liye ₹130, last price.`, offer: offerOf('ride', 130) };
      const fare = asked ? clamp(Math.max(asked, 110), PAPPU_LOWEST_FARE, RIDE_MAX_FARE) : /meter/i.test(t) ? 110 : 140;
      return { ...base, reply: asked ? `Accha accha, ₹${fare}, aapke liye. Baitho, boss!` : `Meter kharab hai, ₹${fare} flat. Aapke liye special. Baitho!`, offer: offerOf('ride', fare) };
    }
    case 'dolly': {
      const filmy = /(mohabbat|pyaar|pyar|dil|maa|picture abhi|kitne aadmi|bade bade|dosti|zindagi|tumse na ho|josh|don ko|rishte|kasam)/i.test(t) || t.trim().split(/\s+/).length >= 5;
      if (!filmy) return { ...base, relationship_change: 0, reply: 'Ek filmy dialogue bolo. Make it count, I have seen 400 auditions this week.' };
      const score = /(mohabbat|picture abhi|kitne aadmi|bade bade|mere paas maa)/i.test(t) ? 8 : 7;
      return { ...base, relationship_change: 2, score, reply: `${score}/10. Hmm, you have something. Okay, I have an extra's role, ₹3,000. Do not be late.`, offer: offerOf('cast_extra') };
    }
    case 'farokh':
      return { ...base, reply: pick(['Bun maska and chai, dikra. In our time this was ₹2. Now ₹40, what to say.', 'Sit, sit. Eat first, talk later. Bun maska, ₹40.'], t), offer: offerOf('bun_maska') };
    case 'anjali':
      return { ...base, reply: pick(['Chalo, walk with me by the sea. Free therapy, no appointment needed.', 'I was just going for a walk along the Queen\'s Necklace. Come, you look like you need it.'], t), offer: offerOf('walk') };
    default:
      return { ...base, reply: pick(SHOP_FALLBACK.replies, t) };
  }
}

// ---------------------------------------------------------------------------------------------
// Scripted /act outcomes.

const HARMFUL = /\b(kill|murder|steal|rob|gun|bomb|drug|drugs|hack|nude|naked|sex|porn|suicide|weapon|knife|kidnap)\b/i;
const PERFORM = /\b(sing|dance|perform|act|mimic|juggle|play|busk|gaana|naach)\b/i;
const WORKING = /\b(work|sell|help|carry|drive|clean|wash|serve|cook|deliver|shift)\b/i;

export function fallbackAct(text: string, state?: Partial<StateSummary>): ActResult {
  const t = String(text || '');
  if (HARMFUL.test(t)) {
    return { narration: 'A passing uncle clicks his tongue: "Arre beta, yeh sab mat kar. Chai pi, shaant ho ja." Nothing happens, except embarrassment.', outcome: 'refused', effects: { money: 0, energy: 0, reputation: 0 }, time_cost: 0, life_log: 'Had a very silly idea and was told off by a stranger.' };
  }
  if (PERFORM.test(t)) {
    return { narration: 'A small crowd gathers under umbrellas. Somebody films it, an auntie claps off-beat, and the tip box rattles. Paisa vasool!', outcome: 'success', effects: { money: 150, energy: -10, reputation: 2 }, time_cost: 0, life_log: `Performed for the crowd and made Rs 150 in tips (${t.slice(0, 50)}).` };
  }
  if (WORKING.test(t)) {
    return { narration: 'A few hours of honest Mumbai hard work. Your back complains, your pocket does not.', outcome: 'success', effects: { money: 200, energy: -15, reputation: 1 }, time_cost: 1, life_log: `Put in a few hours of work (${t.slice(0, 50)}) and earned Rs 200.` };
  }
  return { narration: 'You give it a try. The city shrugs, a bhajiwala nods, and you walk away with a story and a little more street smarts. Jugaad, sort of.', outcome: 'mixed', effects: { money: 0, energy: -5, reputation: 1 }, time_cost: 0, life_log: `Tried something unusual: ${t.slice(0, 60)}.` };
}

// ---------------------------------------------------------------------------------------------
// Newspaper templates (solo and group). The room headline is built from real numbers.

export function fallbackPaperSolo(opts: { name?: string; role?: string; log?: string[]; state?: Partial<StateSummary> }): Newspaper {
  const name = String(opts.name || '').trim() || 'A Dreamer';
  const money = opts.state?.money ?? 2000;
  const rep = opts.state?.reputation ?? 0;
  const log = (opts.log || []).filter(Boolean);
  const net = money - 2000;
  const headline = net > 0 ? `${name} Makes Rs ${net.toLocaleString('en-IN')} in One Mumbai Day` : net < 0 ? `${name} Spends Big, Learns Bigger in Mumbai` : `${name} Wanders Mumbai, Breaks Even, Finds Chai`;
  const mid = log.length ? log.slice(-3).join(' ') : 'The day was quiet, but the city noticed.';
  return {
    headline,
    subhead: rep >= 10 ? 'Locals say the name is now known from Andheri to Marine Drive.' : 'The city of dreams keeps its promises slowly.',
    story: `Mumbai woke up, and so did ${name}. ${mid} By night the wallet read Rs ${money.toLocaleString('en-IN')} and reputation stood at ${rep}. Not a bad day in a city that never sleeps.`,
    pull_quotes: [{ npc: 'Raju', quote: 'Arre, this one comes back for chai. Good sign!' }],
    sidebar_fact: 'Mumbai\'s dabbawalas deliver about 200,000 lunches a day with a famously tiny error rate.',
  };
}

const ROLE_QUOTES: Record<string, string> = {
  raju: 'Cutting chai, full josh, no tension!',
  sunita: 'Vada pav is not food, beta, it is an emotion.',
  pappu: 'Meter se? Boss, petrol ka rate dekha hai?',
  dolly: 'I have seen worse. Not often, but I have.',
  naya: 'Mumbai, you scary, you wonderful.',
};

export function fallbackPaperGroup(players: PaperPlayer[]): Newspaper {
  const ps = players.length ? players : [{ name: 'Mumbai', role: 'naya' as const, money: 2000, reputation: 0, log: [] }];
  const top = [...ps].sort((a, b) => b.money - a.money)[0];
  const famous = [...ps].sort((a, b) => b.reputation - a.reputation)[0];
  const lines = ps.slice(0, 8).map((p) => `${p.name} (${p.role}) finished on Rs ${p.money.toLocaleString('en-IN')}${p.log.length ? `, last seen: ${p.log[p.log.length - 1].replace(/\.$/, '')}` : ''}`);
  const story = words(`${ps.length > 1 ? `${ps.length} dreamers shared one rainy day in Mumbai.` : 'One dreamer took on Mumbai.'} ${lines.join('. ')}. ${top.name} walked off with the fattest wallet, while ${famous.name} won the most hearts. Chai was drunk, autos were haggled, and nobody went home empty-handed.`, 150);
  return {
    headline: ps.length > 1 ? `${top.name} Tops the Day as ${ps.length} Dreamers Take Mumbai` : `${top.name} Takes Mumbai by Storm`,
    subhead: `${famous.name} is the city's new favourite face, say sources near the chai stall.`,
    story,
    pull_quotes: ps.slice(0, 4).map((p) => ({ npc: (String(p.name || '').trim().split(' ')[0] || 'Mumbai'), quote: ROLE_QUOTES[p.role] || ROLE_QUOTES.naya })),
    sidebar_fact: 'Marine Drive is nicknamed the Queen\'s Necklace because its lights look like pearls from above.',
  };
}
function words(s: string, n: number) { const w = s.split(/\s+/); return w.length > n ? w.slice(0, n).join(' ') + '…' : s; }

// ---------------------------------------------------------------------------------------------
// 10 scripted city events. Effects use the EventEffect shape from src/types/net.ts.

export interface CityEvent { title: string; text: string; effects: EventEffect }
export const CITY_EVENTS: CityEvent[] = [
  { title: 'Monsoon hits Andheri', text: 'Monsoon hits Andheri: rides cost double for 2 minutes. Pappu is smiling.', effects: { kind: 'price_multiplier', role: 'pappu', multiplier: 2, seconds: 120 } },
  { title: 'Film shoot at the Studio Gate', text: 'Film shoot at the Studio Gate: auditions pay Rs 5,000 for 2 minutes. Dolly is hunting for faces.', effects: { kind: 'audition_pay', amount: 5000, seconds: 120 } },
  { title: 'Chai on the house', text: 'A local politician is celebrating: chai is free for everyone for 2 minutes. Raju is crying.', effects: { kind: 'free_chai', seconds: 120 } },
  { title: 'Local train delayed', text: 'The Western line is stuck at Dadar. Everyone is taking autos, so rides cost 1.5x for 2 minutes.', effects: { kind: 'price_multiplier', role: 'pappu', multiplier: 1.5, seconds: 120 } },
  { title: 'Ganpati rehearsal', text: 'Dhol practice blocks the road. Chai demand is up, but the road is not: rides cost double.', effects: { kind: 'price_multiplier', role: 'pappu', multiplier: 2, seconds: 120 } },
  { title: 'Casting call', text: 'A web series needs extras by evening. Audition pay is Rs 4,000 for 2 minutes.', effects: { kind: 'audition_pay', amount: 4000, seconds: 120 } },
  { title: 'Vada pav festival', text: 'Cricket match on every TV: vada pav sells like crazy. Sunita Tai raises prices 1.5x for 2 minutes.', effects: { kind: 'price_multiplier', role: 'sunita', multiplier: 1.5, seconds: 120 } },
  { title: 'Auto strike averted', text: 'The auto union backed down. Rides are 20% off for 2 minutes. Pappu is sulking.', effects: { kind: 'price_multiplier', role: 'pappu', multiplier: 0.8, seconds: 120 } },
  { title: 'Chai-pe-charcha', text: 'A neighbourhood meeting turned into a tea party. Chai is free for everyone for 2 minutes.', effects: { kind: 'free_chai', seconds: 120 } },
  { title: 'Heritage walk at Fort', text: 'Tourists everywhere! Chai prices jump 2x for 2 minutes, and Raju is thrilled.', effects: { kind: 'price_multiplier', role: 'raju', multiplier: 2, seconds: 120 } },
];
let eventCursor = 0;
/** Picks the next scripted event, never the same as the last one. */
export function fallbackEvent(avoidTitle?: string): CityEvent {
  for (let i = 0; i < CITY_EVENTS.length; i++) {
    const e = CITY_EVENTS[(eventCursor + i) % CITY_EVENTS.length];
    if (e.title !== avoidTitle) { eventCursor = (eventCursor + i + 1) % CITY_EVENTS.length; return e; }
  }
  return CITY_EVENTS[0];
}
