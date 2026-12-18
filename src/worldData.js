export const XP_PER_LEVEL = 250;

export const DAWN_RANKS = [
  { minLevel: 1, title: 'Early Riser', badge: 'Dawn I' },
  { minLevel: 3, title: 'Mindful Tracker', badge: 'Dawn II' },
  { minLevel: 6, title: 'Cashflow Tactician', badge: 'Sunlit I' },
  { minLevel: 10, title: 'Buffer Builder', badge: 'Sunlit II' },
  { minLevel: 15, title: 'Compound Navigator', badge: 'Zenith I' },
  { minLevel: 22, title: 'Wealth Sovereign', badge: 'Zenith II' },
];

export function getRankForLevel(level) {
  let active = DAWN_RANKS[0];
  for (const rank of DAWN_RANKS) {
    if (level >= rank.minLevel) active = rank;
  }
  return active;
}

export const CURRENCIES = [
  { code: 'MYR', symbol: 'RM', label: 'MYR (RM)' },
  { code: 'USD', symbol: '$', label: 'USD ($)' },
  { code: 'SGD', symbol: 'S$', label: 'SGD (S$)' },
  { code: 'EUR', symbol: '€', label: 'EUR (€)' },
  { code: 'GBP', symbol: '£', label: 'GBP (£)' },
];

export const WALLET_TYPES = [
  { value: 'bank', label: 'Bank Account' },
  { value: 'ewallet', label: 'E-Wallet' },
  { value: 'cash', label: 'Cash Pouch' },
  { value: 'savings', label: 'Savings Vault' },
  { value: 'investment', label: 'Investment Account' },
];

export const ACCENT_TONES = [
  { value: 'amber', label: 'Solar Amber' },
  { value: 'emerald', label: 'Botanical Emerald' },
  { value: 'teal', label: 'Coastal Teal' },
  { value: 'coral', label: 'Terracotta Coral' },
  { value: 'slate', label: 'Ink Slate' },
];

export const CATEGORIES = [
  'Salary & Income',
  'Food & Dining',
  'Transport',
  'Bills & Utilities',
  'Shopping',
  'Health & Wellness',
  'Learning',
  'Savings & Goals',
  'Entertainment',
  'Other',
];

export const STARTER_WALLETS = [
  { name: 'Main Bank', walletType: 'bank', balance: 1500, accentTone: 'amber' },
  { name: 'Daily E-Wallet', walletType: 'ewallet', balance: 250, accentTone: 'teal' },
  { name: 'Emergency Vault', walletType: 'savings', balance: 500, accentTone: 'emerald' },
];

export const STARTER_QUESTS = [
  {
    id: 'quest_first_buffer',
    questKind: 'savings_goal',
    title: 'First 1,000 Starter Buffer',
    summary: 'Seed a calm safety cushion inside your savings vault to absorb surprise expenses.',
    lessonBody: 'Transfer small, repeatable amounts whenever you skip an impulse purchase or receive income.',
    quizQuestion: '',
    quizOptionA: '',
    quizOptionB: '',
    quizOptionC: '',
    quizCorrectIndex: -1,
    targetAmount: 1000,
    currentAmount: 0,
    xpReward: 200,
    difficulty: 'starter',
  },
  {
    id: 'quest_horizon_fund',
    questKind: 'savings_goal',
    title: '30-Day Future Fund Sprint',
    summary: 'Set aside 300 toward long-term goals or investments this month.',
    lessonBody: 'Treat saving like paying your future self first. Every allocation builds both wealth and Dawn Energy.',
    quizQuestion: '',
    quizOptionA: '',
    quizOptionB: '',
    quizOptionC: '',
    quizCorrectIndex: -1,
    targetAmount: 300,
    currentAmount: 0,
    xpReward: 150,
    difficulty: 'steady',
  },
  {
    id: 'quest_mindful_week',
    questKind: 'habit_quest',
    title: 'Light the Dawn Beacon',
    summary: 'Record 3 honest transactions with Need, Want, or Future tags to build your streak.',
    lessonBody: 'Every real-life record keeps your Dawn Beacon burning for 1.5x Sun Coins and a shield in mini-games.',
    quizQuestion: '',
    quizOptionA: '',
    quizOptionB: '',
    quizOptionC: '',
    quizCorrectIndex: -1,
    targetAmount: 0,
    currentAmount: 0,
    xpReward: 125,
    difficulty: 'starter',
  },
];

export const STAGE_IDS = [
  'm1', 'm2', 'm3',
  's1', 's2', 's3',
  'h1', 'h2', 'h3',
  'c1', 'c2', 'c3',
  'p1', 'p2',
];

export function createDefaultStageStars() {
  return {
    m1: 0, m2: 0, m3: 0,
    s1: 0, s2: 0, s3: 0,
    h1: 0, h2: 0, h3: 0,
    c1: 0, c2: 0, c3: 0,
    p1: 0, p2: 0,
  };
}

export function createDefaultLandmarks() {
  return {
    windmill: false,
    lighthouse: false,
    forge: false,
    observatory: false,
  };
}

export function createDefaultGameState() {
  return {
    sunCoins: 100,
    totalStars: 0,
    completedStagesCount: 0,
    stageStars: createDefaultStageStars(),
    landmarks: createDefaultLandmarks(),
    activeTheme: 'golden_dawn',
    themeEmeraldUnlocked: false,
    themeNeonUnlocked: false,
    themeKyotoUnlocked: false,
    founderProPreview: false,
    lastBeaconDate: '',
  };
}

export const SANCTUARY_TIERS = [
  { minStars: 0, name: 'Campfire Outpost', desc: 'A modest harbor hearth ready for your first coins.' },
  { minStars: 3, name: 'Timber Homestead', desc: 'Warm lantern roofs rise across Dawn Sanctuary.' },
  { minStars: 7, name: 'Sunlit Villa', desc: 'Terraced gardens and stone arches welcome travelers.' },
  { minStars: 12, name: 'Golden Citadel', desc: 'A luminous beacon crown overlooking all five islands.' },
];

export function getSanctuaryTier(totalStars) {
  let active = SANCTUARY_TIERS[0];
  for (const t of SANCTUARY_TIERS) {
    if (totalStars >= t.minStars) active = t;
  }
  return active;
}

export const LANDMARKS = [
  {
    id: 'windmill',
    name: 'Solar Windmill',
    cost: 180,
    badge: 'Animated Blades',
    desc: 'Spins gently beside your Sanctuary to celebrate steady cashflow.',
  },
  {
    id: 'lighthouse',
    name: 'Coastal Lighthouse',
    cost: 320,
    badge: 'Sweeping Beam',
    desc: 'Casts a warm guiding beam across Storm Coast to honor your emergency buffer.',
  },
  {
    id: 'forge',
    name: 'Alchemist Forge',
    cost: 480,
    badge: 'Glowing Chimney',
    desc: 'Melts away high-interest debt spikes beside Ember Cavern.',
  },
  {
    id: 'observatory',
    name: 'Golden Observatory',
    cost: 700,
    badge: 'Rotating Dome',
    desc: 'Tracks long-term compounding horizons above Horizon Harbor.',
  },
];

export const MAP_THEMES = [
  {
    id: 'golden_dawn',
    name: 'Golden Dawn',
    unlockField: null,
    cost: 0,
    proIncluded: false,
    swatch: ['#f5d79b', '#6ab7b2', '#e88b26'],
    desc: 'Warm sunlit parchment skies and gentle coastal turquoise water.',
  },
  {
    id: 'emerald_tropics',
    name: 'Emerald Tropics',
    unlockField: 'themeEmeraldUnlocked',
    cost: 220,
    proIncluded: true,
    swatch: ['#c9edd8', '#2f9e8d', '#1c6d4e'],
    desc: 'Lush rainforest archipelagos inspired by Southeast Asian lagoons.',
  },
  {
    id: 'neon_kl',
    name: 'Neon Kuala Lumpur',
    unlockField: 'themeNeonUnlocked',
    cost: 350,
    proIncluded: true,
    swatch: ['#0f2338', '#14b8a6', '#f5b041'],
    desc: 'Midnight bay waters with crisp emerald-cyan lights and golden skylines.',
  },
  {
    id: 'kyoto_dusk',
    name: 'Kyoto Sunset',
    unlockField: 'themeKyotoUnlocked',
    cost: 420,
    proIncluded: true,
    swatch: ['#f8dfd4', '#d97757', '#355f6b'],
    desc: 'Terracotta lantern dusk over calm slate-teal mountain waters.',
  },
];

export const ISLANDS = [
  {
    id: 'market',
    num: 1,
    name: 'Sunlit Market',
    genre: 'Arcade Conveyor',
    concept: '50 / 30 / 20 & Subscriptions',
    starsRequired: 0,
    isPro: false,
    cx: 210,
    cy: 390,
    accent: '#ea8c1e',
  },
  {
    id: 'storm',
    num: 2,
    name: 'Storm Coast',
    genre: 'Shelter Survival',
    concept: 'Emergency Liquidity & Scams',
    starsRequired: 3,
    isPro: false,
    cx: 455,
    cy: 265,
    accent: '#238299',
  },
  {
    id: 'hydra',
    num: 3,
    name: 'Ember Cavern',
    genre: 'Turn-Based RPG',
    concept: 'Debt Avalanche vs. Snowball',
    starsRequired: 7,
    isPro: false,
    cx: 700,
    cy: 395,
    accent: '#d95738',
  },
  {
    id: 'compound',
    num: 4,
    name: 'Horizon Harbor',
    genre: 'Strategy Sim',
    concept: 'Compounding & Inflation Rust',
    starsRequired: 12,
    isPro: false,
    cx: 880,
    cy: 225,
    accent: '#1e855e',
  },
  {
    id: 'zenith',
    num: 5,
    name: 'Zenith Spire',
    genre: 'Pro Life Sandbox',
    concept: 'First-Home & FIRE Crossover',
    starsRequired: 0,
    isPro: true,
    cx: 655,
    cy: 118,
    accent: '#ca8a04',
  },
];

export const STAGES = [
  // Island 1: Sunlit Market (Conveyor)
  {
    id: 'm1',
    islandId: 'market',
    label: '1-1',
    title: 'Morning Rush',
    difficulty: 'Intro',
    engine: 'conveyor',
    brief: 'Sort Needs, Wants, and Future seeds down the lane. Skip flashing discount traps!',
    baseCoins: 80,
    xpReward: 70,
    codexId: 'codex_50_30_20',
    mapX: 168,
    mapY: 405,
    config: { totalItems: 14, fallSpeed: 68, spawnMs: 1650, traps: false, leeches: false },
  },
  {
    id: 'm2',
    islandId: 'market',
    label: '1-2',
    title: 'Flash-Sale Gauntlet',
    difficulty: 'Challenge',
    engine: 'conveyor',
    brief: 'Faster belt plus "70% OFF!" impulse traps. Press Skip (4) before they drain your cash!',
    baseCoins: 110,
    xpReward: 95,
    codexId: 'codex_72_hour',
    mapX: 215,
    mapY: 365,
    config: { totalItems: 18, fallSpeed: 84, spawnMs: 1380, traps: true, leeches: false },
  },
  {
    id: 'm3',
    islandId: 'market',
    label: '1-3',
    title: 'The Leech Bazaar',
    difficulty: 'Boss',
    engine: 'conveyor',
    brief: 'Zap Subscription Leeches latched on the top rail before they siphon away your payday!',
    baseCoins: 150,
    xpReward: 130,
    codexId: 'codex_sub_audit',
    mapX: 256,
    mapY: 408,
    config: { totalItems: 22, fallSpeed: 94, spawnMs: 1220, traps: true, leeches: true },
  },

  // Island 2: Storm Coast (Shelter Survival)
  {
    id: 's1',
    islandId: 'storm',
    label: '2-1',
    title: 'Monsoon Prep',
    difficulty: 'Easy-Med',
    engine: 'storm',
    brief: 'Survive 8 seasons. Balance liquid Sandbags against growing Orchard Trees to stop surprise bills.',
    baseCoins: 120,
    xpReward: 100,
    codexId: 'codex_emergency',
    mapX: 412,
    mapY: 280,
    config: { seasons: 8, payday: 140, scams: false, stormSeverity: 1.0 },
  },
  {
    id: 's2',
    islandId: 'storm',
    label: '2-2',
    title: 'Double Tempest',
    difficulty: 'Challenge',
    engine: 'storm',
    brief: '10 harsher seasons where chopping Orchards early hurts. Keep your Loan Shark debt at 0!',
    baseCoins: 150,
    xpReward: 125,
    codexId: null,
    mapX: 458,
    mapY: 242,
    config: { seasons: 10, payday: 150, scams: false, stormSeverity: 1.25 },
  },
  {
    id: 's3',
    islandId: 'storm',
    label: '2-3',
    title: 'Siren Cyclone',
    difficulty: 'Boss',
    engine: 'storm',
    brief: '10 stormy seasons plus live Scam Siren pop-ups! Block fake "guaranteed return" traps in time.',
    baseCoins: 190,
    xpReward: 160,
    codexId: 'codex_scam_shield',
    mapX: 500,
    mapY: 282,
    config: { seasons: 10, payday: 160, scams: true, stormSeverity: 1.3 },
  },

  // Island 3: Ember Cavern (Debt Hydra RPG)
  {
    id: 'h1',
    islandId: 'hydra',
    label: '3-1',
    title: 'Two-Headed Ember',
    difficulty: 'Medium',
    engine: 'hydra',
    brief: 'Pay minimums to raise your shield, then focus extra Cash Bolts on the highest APR head.',
    baseCoins: 140,
    xpReward: 120,
    codexId: 'codex_avalanche',
    mapX: 658,
    mapY: 410,
    config: {
      boltsPerTurn: 450,
      canConsolidate: false,
      parTurns: 5,
      heads: [
        { id: 'bnpl', name: 'BNPL Fang', hp: 380, apr: 8, minPay: 70 },
        { id: 'card', name: 'Credit Maw', hp: 620, apr: 22, minPay: 100 },
      ],
    },
  },
  {
    id: 'h2',
    islandId: 'hydra',
    label: '3-2',
    title: 'Tri-Fang Debtlord',
    difficulty: 'Hard',
    engine: 'hydra',
    brief: 'Three regenerating debt heads. Decide between quick Snowball kills or APR Avalanche control.',
    baseCoins: 180,
    xpReward: 155,
    codexId: null,
    mapX: 705,
    mapY: 370,
    config: {
      boltsPerTurn: 560,
      canConsolidate: false,
      parTurns: 6,
      heads: [
        { id: 'gadget', name: 'Gadget Split', hp: 340, apr: 12, minPay: 70 },
        { id: 'personal', name: 'Loan Claw', hp: 700, apr: 14, minPay: 110 },
        { id: 'card2', name: 'Revolver Card', hp: 680, apr: 24, minPay: 120 },
      ],
    },
  },
  {
    id: 'h3',
    islandId: 'hydra',
    label: '3-3',
    title: 'The APR Sovereign',
    difficulty: 'Boss',
    engine: 'hydra',
    brief: 'Use your once-per-battle Consolidate skill wisely to crush a 4-headed compounding boss.',
    baseCoins: 240,
    xpReward: 200,
    codexId: 'codex_apr_math',
    mapX: 748,
    mapY: 412,
    config: {
      boltsPerTurn: 690,
      canConsolidate: true,
      parTurns: 7,
      heads: [
        { id: 'bnpl2', name: 'Split-Pay Imp', hp: 320, apr: 15, minPay: 60 },
        { id: 'auto', name: 'Auto-Loan Tail', hp: 760, apr: 7, minPay: 120 },
        { id: 'card3', name: 'Gold Card Fang', hp: 640, apr: 22, minPay: 110 },
        { id: 'payday', name: 'Shark Horn', hp: 480, apr: 30, minPay: 120 },
      ],
    },
  },

  // Island 4: Horizon Harbor (Compound Archipelago)
  {
    id: 'c1',
    islandId: 'compound',
    label: '4-1',
    title: 'Rust & Steady Piers',
    difficulty: 'Medium-Hard',
    engine: 'compound',
    brief: 'Sail 12 years while Inflation Rust shrinks idle cash. Balance Safe Piers and Index Orchards.',
    baseCoins: 170,
    xpReward: 150,
    codexId: 'codex_rule_72',
    mapX: 838,
    mapY: 238,
    config: { years: 12, startCash: 600, annualAdd: 160, inflation: 0.032, targetReal: 3200 },
  },
  {
    id: 'c2',
    islandId: 'compound',
    label: '4-2',
    title: 'Typhoon Market Cycles',
    difficulty: 'Hard',
    engine: 'compound',
    brief: 'Ride 15 turbulent years through crashes and rallies. Resist panic-selling at market lows!',
    baseCoins: 220,
    xpReward: 190,
    codexId: null,
    mapX: 885,
    mapY: 198,
    config: { years: 15, startCash: 700, annualAdd: 180, inflation: 0.035, targetReal: 4900 },
  },
  {
    id: 'c3',
    islandId: 'compound',
    label: '4-3',
    title: 'Archipelago Grandmaster',
    difficulty: 'Boss',
    engine: 'compound',
    brief: '20-year legacy expedition with high inflation waves. Reach 8,500 in real purchasing power!',
    baseCoins: 300,
    xpReward: 250,
    codexId: null,
    mapX: 924,
    mapY: 242,
    config: { years: 20, startCash: 800, annualAdd: 210, inflation: 0.04, targetReal: 8500 },
  },

  // Pro Island 5: Zenith Spire (SunRise Pass Preview)
  {
    id: 'p1',
    islandId: 'zenith',
    label: 'P-1',
    title: 'First-Home Crossroads',
    difficulty: 'Pro Sim',
    engine: 'lifestage',
    brief: 'Compare Rent & Invest vs. Balanced 20% Down Home vs. Stretch Mortgage across 18 years.',
    baseCoins: 240,
    xpReward: 210,
    codexId: 'codex_fire',
    mapX: 625,
    mapY: 122,
    config: { mode: 'home', years: 18, income: 6000, expenses: 3500 },
  },
  {
    id: 'p2',
    islandId: 'zenith',
    label: 'P-2',
    title: 'FIRE Crossover Sprint',
    difficulty: 'Pro Boss',
    engine: 'lifestage',
    brief: 'Dial your savings rate & raise split until passive 4% income crosses 100% of living costs.',
    baseCoins: 320,
    xpReward: 260,
    codexId: null,
    mapX: 688,
    mapY: 112,
    config: { mode: 'fire', years: 20, income: 7500, expenses: 3600 },
  },
];

export const STAGE_MAP = Object.fromEntries(STAGES.map((s) => [s.id, s]));

export const CODEX_CARDS = [
  {
    id: 'codex_50_30_20',
    title: 'The 50 / 30 / 20 Compass',
    unlockStageId: 'm1',
    island: 'Sunlit Market',
    rule: '50% Needs · 30% Wants · 20% Future',
    insight: 'Split take-home income cleanly so essentials stay safe, life stays enjoyable, and savings compound automatically.',
  },
  {
    id: 'codex_72_hour',
    title: 'The 72-Hour Impulse Shield',
    unlockStageId: 'm2',
    island: 'Sunlit Market',
    rule: 'Wait 3 days on unplanned Wants',
    insight: 'Most flash-sale urgency fades within 72 hours. If you still value it after pausing, buy it guilt-free.',
  },
  {
    id: 'codex_sub_audit',
    title: 'Subscription Leech Audit',
    unlockStageId: 'm3',
    island: 'Sunlit Market',
    rule: 'Quarterly recurring bill purge',
    insight: 'Small forgotten monthly charges quietly steal thousands over a decade. Review recurring charges once every 90 days.',
  },
  {
    id: 'codex_emergency',
    title: 'Liquidity Before Yield',
    unlockStageId: 's1',
    island: 'Storm Coast',
    rule: '3–6 months of core Needs in cash',
    insight: 'Emergency reserves protect you from selling investments during crashes or borrowing at 24% APR when life strikes.',
  },
  {
    id: 'codex_scam_shield',
    title: 'The Anti-Scam Pause',
    unlockStageId: 's3',
    island: 'Storm Coast',
    rule: 'Urgency + Guaranteed Return = Trap',
    insight: 'Real regulated investments never guarantee fast weekly returns or threaten instant account locks via rushed links.',
  },
  {
    id: 'codex_avalanche',
    title: 'Avalanche vs. Snowball',
    unlockStageId: 'h1',
    island: 'Ember Cavern',
    rule: 'Minimums everywhere, extra on 1 target',
    insight: 'Avalanche (highest APR first) saves the most interest math. Snowball (smallest balance first) wins on quick momentum.',
  },
  {
    id: 'codex_apr_math',
    title: 'Why Minimums Trap Borrowers',
    unlockStageId: 'h3',
    island: 'Ember Cavern',
    rule: '24% APR doubles debt in ~3 years',
    insight: 'Paying only minimums lets compounding interest regenerate the principal every month. Extra bolts break the cycle fast.',
  },
  {
    id: 'codex_rule_72',
    title: 'The Rule of 72 & Inflation Rust',
    unlockStageId: 'c1',
    island: 'Horizon Harbor',
    rule: '72 ÷ Rate% ≈ Years to double',
    insight: 'At 9% return money doubles in ~8 years; meanwhile 3.5% inflation silently halves idle cash purchasing power in ~20 years.',
  },
  {
    id: 'codex_fire',
    title: 'The 25× Crossover Point',
    unlockStageId: 'p1',
    island: 'Zenith Spire',
    rule: 'Annual Expenses × 25 = Freedom Number',
    insight: 'Once invested assets cover 25× annual spending, a ~4% sustainable draw covers living costs—making work optional.',
  },
];

export const MONETIZATION_TIERS = [
  {
    id: 'free',
    name: 'Free Forever',
    price: 'RM 0 / forever',
    sub: 'Growth & trust engine',
    perks: [
      'Core Islands 1–4 (all 12 mini-game stages)',
      'Unlimited gameplay — zero stamina locks',
      'Real-life Vault House (up to 5 wallets + ledger)',
      'Dawn Beacon 1.5× boost & protective shields',
      'Golden Dawn theme & earnable Sanctuary landmarks',
    ],
  },
  {
    id: 'pro',
    name: 'SunRise Pass (Pro)',
    price: 'RM 14.90 / mo · USD 3.99',
    sub: 'Depth, sandboxes & convenience',
    badge: 'Recommended Model',
    perks: [
      'Pro Island 5: First-Home & FIRE Horizon Simulators',
      'Unlimited real wallets & CSV export (coming next)',
      'All premium world themes (Neon KL, Tropics, Kyoto)',
      'Streak Freeze shields & bonus daily boss challenges',
      'Future Co-op Couples / Family savings raids',
    ],
  },
  {
    id: 'cosmetic',
    name: 'One-Time Packs & B2B',
    price: 'RM 9–29 once · School licensing',
    sub: 'Zero pay-to-win revenue',
    perks: [
      'City theme packs & Sanctuary companion pets',
      'Campaign DLC islands (e.g. Cafe Startup Tycoon)',
      'Bulk licensing for universities & corporate wellness',
      'Transparent regulated partner perks at milestones',
    ],
  },
];

export const POLL_OPTIONS = {
  favoriteTier: [
    { value: 'sunrise_pass_monthly', label: 'Monthly SunRise Pass (all Pro sims & themes)' },
    { value: 'cosmetic_packs', label: 'One-time cosmetic world skins & pets' },
    { value: 'dlc_expansion_islands', label: 'One-time expansion islands (e.g. Home/Startup DLC)' },
    { value: 'keep_free_b2b', label: 'Keep players free, charge schools & employers' },
  ],
  topProFeature: [
    { value: 'pro_life_simulators', label: 'Playable First-Home, Mortgage & FIRE simulators' },
    { value: 'unlimited_wallets_analytics', label: 'Unlimited wallets, FX sync & trend reports' },
    { value: 'coop_family_quests', label: 'Co-op couples / family savings quests' },
    { value: 'world_themes_cosmetics', label: 'City world themes (Neon KL, Kyoto, Alpine)' },
  ],
  fairMonthlyPrice: [
    { value: 'rm9_usd2', label: 'RM 9 / mo (~USD 2)' },
    { value: 'rm15_usd4', label: 'RM 15 / mo (~USD 4)' },
    { value: 'rm25_usd6', label: 'RM 25 / mo (~USD 6)' },
    { value: 'one_time_only', label: 'Prefer one-time purchase only' },
  ],
};
