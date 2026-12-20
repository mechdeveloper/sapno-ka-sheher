// Offline fallback dialogue: canned NPC lines and replies, used whenever Claude is unavailable.
// Moved verbatim from docs/concept/index.html. Keyed by NPC id.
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
};

// Shop chat (tap a shop sign): same three canned lines for every shop.
export const SHOP_FALLBACK = {
  open: 'Aaiye, aaiye! What do you need?',
  chips: ['What do you sell?', 'Any work here?', 'Give me a discount, na'],
  replies: ['Sab kuch milega, sahab: chai-biscuit se leke umbrella tak. Batao?', 'Kaam? Diwali se pehle helper chahiye. Kal subah aana.', 'Discount? Aap pehli baar aaye ho, isliye 10% off. Bas!'],
};
