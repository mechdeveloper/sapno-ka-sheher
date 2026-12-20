// All balance numbers (docs/GDD.md). Nothing else in the code base hard-codes these.
export const BALANCE = {
  start: { money: 2000, energy: 80, reputation: 0 },
  limits: { energyMax: 100, energyMin: 0, reputationMax: 100, reputationMin: 0 },
  demoIncomeMultiplier: 3,

  // Costs and rewards. Negative money = the player pays.
  chai: { money: -10, energy: 10 },
  vadapav: { money: -20, energy: 15 },
  autoShift: { money: 600, energy: -25, timeSlots: 1 },
  stallShift: { money: 400, energy: -20, reputation: 3, timeSlots: 1 },
  audition: { passScore: 7, pay: 3000, reputation: 10, directorReputation: 3, timeSlots: 1 },
  train: { money: -10, energy: -5 },
  bunMaska: { money: -40, energy: 20 },
  walk: { energy: 15, reputation: 2 },

  ride: { floorFare: 90, defaultFare: 130, timeSlots: 0 },                       // Pappu's hidden lowest fare
  price: { min: 1, max: 5000 },
  startPlace: 'andheri',
  startTime: 'Morning',
  openPlaces: ['andheri', 'csmt', 'marine'],
  logMax: 40,
  roomCodeAlphabet: 'ABCDEFGHJKMNPQRSTUVWXYZ',

  // Claude reply clamps (applied before anything touches state)
  clamp: {
    act: { money: 5000, energy: 30, reputation: 10, narrationChars: 240, timeCost: 1 },
    talk: { relationship: 5, replyLines: 2 },
    event: { textChars: 140 },
    newspaper: { storyWordsSolo: 120, storyWordsGroup: 150, pullQuotes: 4 },
    chatChars: 80,
    memoriesSent: 6,
  },

  // Rooms
  room: {
    maxPlayers: 8,
    offerExpirySec: 20,
    reconnectGraceSec: 60,
    eventEverySec: 180,          // city event every 3 minutes
    timeSlotEverySec: 240,       // Morning -> Afternoon -> Evening -> Night, every 4 minutes
    posHz: 10,
    maxMsgPerSec: 20,
    maxMsgBytes: 1024,
    interpolationDelayMs: 100,
    eventDurationSec: 120,
  },

  claude: { timeoutMs: 6000, modelFast: 'claude-haiku-5-5', modelPaper: 'claude-sonnet-5-5' },
  worker: { rateLimitPerMinute: 150 },

  // Performance mode (phones): width < 700 px or hardwareConcurrency <= 4
  performance: { maxPixelRatio: 1.5, crowd: 16, crowdDefault: 34, bloomOffAfterMs: 3000, slowFrameMs: 25, rainFactor: 0.5 },
} as const;
