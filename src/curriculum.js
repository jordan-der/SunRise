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
    if (level >= rank.minLevel) {
      active = rank;
    }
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
  {
    name: 'Main Bank',
    walletType: 'bank',
    balance: 1500,
    accentTone: 'amber',
  },
  {
    name: 'Daily E-Wallet',
    walletType: 'ewallet',
    balance: 250,
    accentTone: 'teal',
  },
  {
    name: 'Emergency Vault',
    walletType: 'savings',
    balance: 500,
    accentTone: 'emerald',
  },
];

export const KNOWLEDGE_LESSONS = [
  {
    id: 'lesson_50_30_20',
    title: 'The 50 / 30 / 20 Cashflow Compass',
    summary:
      'Balance essential living costs, guilt-free enjoyment, and future wealth without rigid spreadsheet burnout.',
    difficulty: 'starter',
    xpReward: 100,
    lessonBody:
      'A budget fails when it feels like punishment. Instead of tracking forty micro-categories with guilt, the 50 / 30 / 20 compass divides your after-tax income into three clear buckets.\n\n1. Needs (50%): Essential housing, groceries, utilities, commuting, insurance, and minimum debt payments required to keep life running smoothly.\n\n2. Wants (30%): Dining out, travel, hobbies, streaming, and upgrades that make today enjoyable without compromising tomorrow.\n\n3. Future (20%): Emergency reserves, high-interest debt payoff above minimums, and long-term investments.\n\nIn SunRise, tagging each record as Need, Want, or Future reveals your real-life ratio automatically. If Needs run above 55%, focus on big recurring wins (housing, transport, utilities) rather than skipping small coffees.',
    quizQuestion:
      'Under the 50 / 30 / 20 framework, where should extra payments toward an emergency fund or high-interest debt go?',
    quizOptionA: 'The 50% Needs bucket alongside groceries',
    quizOptionB: 'The 20% Future bucket dedicated to resilience and wealth',
    quizOptionC: 'The 30% Wants bucket as a lifestyle upgrade',
    quizCorrectIndex: 1,
    quizExplanation:
      'Correct: Emergency buffers and extra debt principal reductions belong in the 20% Future bucket because they directly improve your future net worth and resilience.',
  },
  {
    id: 'lesson_emergency_fortress',
    title: 'Building Your Emergency Fortress',
    summary:
      'Create a dedicated cash buffer that keeps sudden repairs or income pauses from turning into costly debt.',
    difficulty: 'starter',
    xpReward: 120,
    lessonBody:
      'An emergency fund is insurance you pay to yourself. Without liquid cash reserves, a single urgent car repair, medical bill, or delayed paycheck forces reliance on high-interest credit cards.\n\nBuild your fortress in two clear stages:\n• Stage 1 (Quick Shield): Accumulate 1 month of core Needs expenses inside a separate Savings Vault wallet so everyday spending never dips into it by accident.\n• Stage 2 (Full Fortress): Expand that reserve to 3–6 months of core Needs (leaning toward 6 months if your income varies month to month).\n\nKeep emergency cash accessible within 1–2 business days in a safe savings account—never locked inside volatile assets that could drop right when you need cash.',
    quizQuestion:
      'Why should your Emergency Vault live in a separate liquid savings wallet rather than your main spending account?',
    quizOptionA: 'To prevent accidental everyday spending while staying quickly accessible',
    quizOptionB: 'To lock the money away for at least five years without access',
    quizOptionC: 'To earn higher returns through speculative short-term trading',
    quizCorrectIndex: 0,
    quizExplanation:
      'Correct: Separating your emergency vault reduces accidental spending while keeping cash liquid and ready whenever an unexpected Need arises.',
  },
  {
    id: 'lesson_debt_strategies',
    title: 'Escaping High-Interest Debt: Avalanche vs. Snowball',
    summary:
      'Compare the two proven debt payoff engines and pick the strategy that maximizes both math and follow-through.',
    difficulty: 'steady',
    xpReward: 150,
    lessonBody:
      'When carrying multiple balances, scattered extra payments slow progress. Both proven methods start identically: pay the minimum on every obligation on time, then funnel every extra ringgit or dollar into a single target.\n\n• Debt Avalanche: Target the balance with the highest Annual Percentage Rate (APR) first. Mathematically optimal—it minimizes total interest paid and shortens your debt-free date.\n• Debt Snowball: Target the smallest balance first regardless of APR. Clearing a full account quickly creates visible momentum that keeps people consistent.\n\nRule of thumb: Choose Avalanche when interest rates differ sharply (for example 18% credit card vs. 4% loan), or Snowball if quick early wins will keep you locked into the habit.',
    quizQuestion:
      'Which debt repayment method minimizes total interest paid across multiple balances?',
    quizOptionA: 'Splitting extra cash evenly across all accounts',
    quizOptionB: 'Debt Snowball (paying the smallest balance first)',
    quizOptionC: 'Debt Avalanche (paying the highest APR balance first)',
    quizCorrectIndex: 2,
    quizExplanation:
      'Correct: The Debt Avalanche directs extra payments to the highest-APR balance first, minimizing total interest charges over time.',
  },
  {
    id: 'lesson_rule_of_72',
    title: 'The Rule of 72 & Compound Horizon',
    summary:
      'Estimate how fast compounding doubles your investments—or doubles unpaid high-interest debt—in seconds.',
    difficulty: 'steady',
    xpReward: 150,
    lessonBody:
      'Compound growth rewards patience more than timing. The Rule of 72 offers a rapid mental shortcut: divide 72 by your annual rate of return to estimate how many years it takes money to double.\n\n• At 6% annual return: 72 / 6 = 12 years to double.\n• At 9% annual return: 72 / 9 = 8 years to double.\n• At 18% credit card APR: 72 / 18 = just 4 years for unpaid debt to double against you.\n\nBecause each doubling builds on the last, starting 5 years earlier with modest consistent transfers often beats investing twice as much later in life.',
    quizQuestion:
      'Using the Rule of 72, roughly how many years does an investment growing at 8% per year take to double?',
    quizOptionA: 'About 6 years',
    quizOptionB: 'About 9 years',
    quizOptionC: 'About 14 years',
    quizCorrectIndex: 1,
    quizExplanation:
      'Correct: 72 divided by 8 equals 9 years. The same math highlights why paying down 18%+ debt quickly delivers guaranteed high returns.',
  },
  {
    id: 'lesson_lifestyle_creep',
    title: 'The 72-Hour Shield Against Lifestyle Creep',
    summary:
      'Enjoy growing income intentionally without watching every raise vanish into permanent fixed expenses.',
    difficulty: 'mastery',
    xpReward: 200,
    lessonBody:
      'Lifestyle creep happens quietly: income rises, and monthly subscriptions, dining habits, and fixed commitments expand to match it—leaving savings flat despite earning more.\n\nTwo simple rules stop it cold:\n1. The 50% Raise Split: Whenever you receive a raise, bonus, or windfall, route at least half into your Future bucket automatically before upgrading recurring lifestyle costs.\n2. The 72-Hour Cool-Off Shield: For any non-essential Want above your personal impulse threshold, write it down and wait 72 hours. Roughly three out of four impulse urges fade once the novelty wears off—leaving you money for experiences you genuinely value.',
    quizQuestion:
      'What is the core purpose of applying a 72-hour cool-off window to unplanned Want purchases?',
    quizOptionA: 'To separate temporary impulse excitement from genuine long-term value',
    quizOptionB: 'To eliminate all entertainment and dining spending permanently',
    quizOptionC: 'To wait until monthly bills become overdue before paying',
    quizCorrectIndex: 0,
    quizExplanation:
      'Correct: Pausing 72 hours filters out fleeting impulse buys while letting you spend confidently on Wants that genuinely matter.',
  },
];

export const LESSON_MAP = Object.fromEntries(KNOWLEDGE_LESSONS.map((l) => [l.id, l]));

export const STARTER_QUESTS = [
  {
    id: 'quest_first_buffer',
    questKind: 'savings_goal',
    title: 'First 1,000 Starter Buffer',
    summary: 'Seed a calm safety cushion inside your savings vault to absorb surprise expenses.',
    lessonBody:
      'Transfer small, repeatable amounts from your daily or bank wallet whenever you skip an impulse purchase or receive income.',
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
    lessonBody:
      'Treat saving like paying your future self first. Every allocation toward this quest builds both your balance and your XP.',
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
    title: 'Mindful Money Audit',
    summary: 'Log at least 3 honest records with Need, Want, or Future tags and review your Compass.',
    lessonBody:
      'Awareness is 80% of financial control. Check your Morning Brief after logging three transactions and mark this quest complete.',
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
