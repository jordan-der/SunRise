import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  getStandaloneSignInUrl,
  handleFirestoreError,
  isEmbeddedPreview,
  normalizeLoopbackHostname,
  OperationType,
  signInWithGoogle,
  signOutUser,
} from './firebase.js';
import {
  ACCENT_TONES,
  CATEGORIES,
  CURRENCIES,
  getRankForLevel,
  KNOWLEDGE_LESSONS,
  LESSON_MAP,
  STARTER_QUESTS,
  STARTER_WALLETS,
  WALLET_TYPES,
  XP_PER_LEVEL,
} from './curriculum.js';

const state = {
  user: null,
  authReady: false,
  activeTab: 'brief',
  currency: 'MYR',
  profile: null,
  wallets: [],
  transactions: [],
  quests: [],
  selectedLessonId: KNOWLEDGE_LESSONS[0].id,
  quizSelections: {},
  quizChecked: {},
  ledgerFilters: {
    search: '',
    walletId: 'all',
    txType: 'all',
  },
  editingBudget: false,
  seedingPromise: null,
};

let unsubs = [];

const mainContent = document.getElementById('main-content');
const authControls = document.getElementById('auth-controls');
const currencySelect = document.getElementById('currency-select');
const headerLevel = document.getElementById('header-level');
const headerRankName = document.getElementById('header-rank-name');
const alertBanner = document.getElementById('alert-banner');
const alertTitle = document.getElementById('alert-title');
const alertMessage = document.getElementById('alert-message');
const alertExternalLink = document.getElementById('alert-external-link');
const toastRegion = document.getElementById('toast-region');

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getLocalDateIso(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function currentMonthPrefix() {
  return getLocalDateIso().slice(0, 7);
}

function getCurrencySymbol(code) {
  return CURRENCIES.find((c) => c.code === code)?.symbol || 'RM';
}

function formatMoney(amount, currency = state.currency) {
  const sym = getCurrencySymbol(currency);
  const num = Number(amount) || 0;
  const abs = Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-${sym} ${abs}` : `${sym} ${abs}`;
}

function showAlert(title, message, includeBrowserLink = false) {
  alertTitle.textContent = title;
  alertMessage.textContent = message;
  if (includeBrowserLink) {
    alertExternalLink.href = getStandaloneSignInUrl();
    alertExternalLink.hidden = false;
  } else {
    alertExternalLink.hidden = true;
  }
  alertBanner.hidden = false;
}

function hideAlert() {
  alertBanner.hidden = true;
}

function showToast(message, xpGain = 0) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = xpGain > 0
    ? `<span>${escapeHtml(message)}</span><span class="toast-xp">+${xpGain} XP</span>`
    : `<span>${escapeHtml(message)}</span>`;
  toastRegion.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3400);
}

function calculateStreak(profile) {
  const today = getLocalDateIso();
  const yesterday = getLocalDateIso(-1);
  if (!profile) return { streakDays: 1, lastActiveDate: today };
  if (profile.lastActiveDate === today) {
    return {
      streakDays: Math.max(1, Number(profile.streakDays) || 1),
      lastActiveDate: today,
    };
  }
  if (profile.lastActiveDate === yesterday) {
    return {
      streakDays: (Number(profile.streakDays) || 0) + 1,
      lastActiveDate: today,
    };
  }
  return { streakDays: 1, lastActiveDate: today };
}

function buildProfileUpdateFields(profile, xpGain, extra = {}) {
  const prevXp = Number(profile?.xp) || 0;
  const nextXp = Math.min(10000000, prevXp + xpGain);
  const nextLevel = Math.min(500, Math.floor(nextXp / XP_PER_LEVEL) + 1);
  const { streakDays, lastActiveDate } = calculateStreak(profile);
  return {
    xp: nextXp,
    level: nextLevel,
    streakDays,
    lastActiveDate,
    updatedAt: serverTimestamp(),
    ...extra,
  };
}

function buildInitialProfile(user) {
  const today = getLocalDateIso();
  const rawName = (user.displayName || user.email?.split('@')[0] || 'Explorer').trim();
  const displayName = rawName.slice(0, 80) || 'Explorer';
  return {
    ownerId: user.uid,
    displayName,
    currency: state.currency || 'MYR',
    xp: 50,
    level: 1,
    streakDays: 1,
    lastActiveDate: today,
    completedLessonsCount: 0,
    questsCompletedCount: 0,
    monthlyBudgetTarget: 2500,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildQuestDocPayload(ownerId, template, status = 'active') {
  return {
    ownerId,
    questKind: template.questKind || 'knowledge_lesson',
    title: template.title.slice(0, 100),
    summary: template.summary.slice(0, 300),
    lessonBody: (template.lessonBody || '').slice(0, 3000),
    quizQuestion: (template.quizQuestion || '').slice(0, 240),
    quizOptionA: (template.quizOptionA || '').slice(0, 140),
    quizOptionB: (template.quizOptionB || '').slice(0, 140),
    quizOptionC: (template.quizOptionC || '').slice(0, 140),
    quizCorrectIndex:
      typeof template.quizCorrectIndex === 'number' ? template.quizCorrectIndex : -1,
    targetAmount: Number(template.targetAmount) || 0,
    currentAmount: Number(template.currentAmount) || 0,
    xpReward: Math.max(10, Math.min(1000, Number(template.xpReward) || 100)),
    difficulty: template.difficulty || 'starter',
    status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

async function ensureUserSeeded(user) {
  if (!user) return null;
  if (state.seedingPromise) return state.seedingPromise;

  state.seedingPromise = (async () => {
    const profileRef = doc(db, 'profiles', user.uid);
    let snap;
    try {
      snap = await getDoc(profileRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `profiles/${user.uid}`);
    }

    if (snap.exists()) {
      return snap.data();
    }

    const batch = writeBatch(db);
    const initialProfile = buildInitialProfile(user);
    batch.set(profileRef, initialProfile);

    for (const lesson of KNOWLEDGE_LESSONS) {
      const qRef = doc(db, 'quests', `${user.uid}_${lesson.id}`);
      batch.set(
        qRef,
        buildQuestDocPayload(user.uid, { ...lesson, questKind: 'knowledge_lesson' }, 'active')
      );
    }

    for (const sq of STARTER_QUESTS) {
      const qRef = doc(db, 'quests', `${user.uid}_${sq.id}`);
      batch.set(qRef, buildQuestDocPayload(user.uid, sq, 'active'));
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `profiles/${user.uid}`);
    }
    return initialProfile;
  })().finally(() => {
    state.seedingPromise = null;
  });

  return state.seedingPromise;
}

async function ensureSignedIn() {
  if (auth.currentUser) {
    if (!state.profile) {
      await ensureUserSeeded(auth.currentUser);
    }
    return auth.currentUser;
  }

  try {
    const res = await signInWithGoogle();
    if (res.redirected) return null;
    if (res.needsExternalBrowser) {
      showAlert(
        'Sign-In Requires Full Browser Window',
        'Pop-up sign-in was blocked in this preview frame or domain. Open SunRise in a standalone browser tab to sign in with Google.',
        true
      );
      return null;
    }
    if (res.user) {
      hideAlert();
      await ensureUserSeeded(res.user);
      return res.user;
    }
    return null;
  } catch (err) {
    showAlert(
      'Sign-In Issue',
      err instanceof Error ? err.message : 'Unable to complete Google Sign-In.',
      isEmbeddedPreview()
    );
    return null;
  }
}

function clearSubscriptions() {
  for (const unsub of unsubs) {
    try {
      unsub();
    } catch {
      // Ignore cleanup errors
    }
  }
  unsubs = [];
}

function attachUserListeners(user) {
  clearSubscriptions();

  const profileRef = doc(db, 'profiles', user.uid);
  unsubs.push(
    onSnapshot(
      profileRef,
      (snap) => {
        if (snap.exists()) {
          state.profile = { id: snap.id, ...snap.data() };
          if (state.profile.currency) {
            state.currency = state.profile.currency;
            currencySelect.value = state.currency;
          }
        }
        render();
      },
      (err) => handleFirestoreError(err, OperationType.GET, `profiles/${user.uid}`)
    )
  );

  const walletsQuery = query(collection(db, 'wallets'), where('ownerId', '==', user.uid));
  unsubs.push(
    onSnapshot(
      walletsQuery,
      (snap) => {
        state.wallets = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => a.name.localeCompare(b.name));
        render();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'wallets')
    )
  );

  const txQuery = query(collection(db, 'transactions'), where('ownerId', '==', user.uid));
  unsubs.push(
    onSnapshot(
      txQuery,
      (snap) => {
        state.transactions = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => {
            const dateCmp = (b.occurredOn || '').localeCompare(a.occurredOn || '');
            if (dateCmp !== 0) return dateCmp;
            const secA = a.createdAt?.seconds || 0;
            const secB = b.createdAt?.seconds || 0;
            return secB - secA;
          });
        render();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    )
  );

  const questsQuery = query(collection(db, 'quests'), where('ownerId', '==', user.uid));
  unsubs.push(
    onSnapshot(
      questsQuery,
      (snap) => {
        state.quests = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => {
            if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
            return a.title.localeCompare(b.title);
          });
        render();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'quests')
    )
  );
}

function getEffectiveProfile() {
  if (state.profile) return state.profile;
  return {
    displayName: state.user?.displayName || 'Explorer',
    currency: state.currency,
    xp: 0,
    level: 1,
    streakDays: 0,
    lastActiveDate: getLocalDateIso(),
    completedLessonsCount: 0,
    questsCompletedCount: 0,
    monthlyBudgetTarget: 2500,
  };
}

function computeFinancialStats() {
  const monthPrefix = currentMonthPrefix();
  const totalBalance = state.wallets.reduce((sum, w) => sum + (Number(w.balance) || 0), 0);

  let monthIncome = 0;
  let monthExpense = 0;
  let monthSaved = 0;
  let needTotal = 0;
  let wantTotal = 0;
  let futureTotal = 0;

  for (const tx of state.transactions) {
    const amt = Number(tx.amount) || 0;
    if ((tx.occurredOn || '').startsWith(monthPrefix)) {
      if (tx.txType === 'income') monthIncome += amt;
      else if (tx.txType === 'expense') monthExpense += amt;
      else if (tx.txType === 'transfer_save') monthSaved += amt;
    }
    if (tx.txType !== 'income') {
      if (tx.mindfulTag === 'need') needTotal += amt;
      else if (tx.mindfulTag === 'want') wantTotal += amt;
      else if (tx.mindfulTag === 'future') futureTotal += amt;
    }
  }

  const compassSum = needTotal + wantTotal + futureTotal;
  const needPct = compassSum > 0 ? Math.round((needTotal / compassSum) * 100) : 50;
  const wantPct = compassSum > 0 ? Math.round((wantTotal / compassSum) * 100) : 30;
  const futurePct = compassSum > 0 ? Math.max(0, 100 - needPct - wantPct) : 20;

  return {
    totalBalance,
    monthIncome,
    monthExpense,
    monthSaved,
    needTotal,
    wantTotal,
    futureTotal,
    compassSum,
    needPct,
    wantPct,
    futurePct,
  };
}

function getCoachGuidance(stats, profile) {
  if (!state.user) {
    return {
      headline: 'Start Your Financial Horizon',
      body: 'Explore the 50 / 30 / 20 compass and Academy lessons below. Sign in when you are ready to create your wallets, record daily cashflow, and earn XP.',
    };
  }
  if (state.wallets.length === 0) {
    return {
      headline: 'Set Up Your First Wallet',
      body: 'Create your first wallet or add the 3 starter wallets (Main Bank, Daily E-Wallet, Emergency Vault) in Wallets & Ledger to begin tracking net balance.',
    };
  }
  if (stats.compassSum === 0) {
    return {
      headline: 'Log Your First Mindful Record',
      body: 'Record an income, daily expense, or savings allocation on the right. Every record updates your wallet balance and rewards +20 to +40 XP.',
    };
  }
  if (stats.wantPct > 35) {
    return {
      headline: `Wants Are Running High (${stats.wantPct}%)`,
      body: 'Discretionary spending is above the 30% benchmark. Try applying the 72-Hour Cool-Off rule before your next unplanned purchase and route a small transfer into a Savings Goal.',
    };
  }
  if (stats.futurePct < 18) {
    return {
      headline: `Boost Your Future Allocation (${stats.futurePct}%)`,
      body: 'Aiming toward 20% in Future savings and debt payoff builds compounding security. Fund an active Savings Quest in the Quests tab to close the gap.',
    };
  }
  if ((profile.completedLessonsCount || 0) < KNOWLEDGE_LESSONS.length) {
    return {
      headline: 'Strong Cashflow Balance — Level Up Your Knowledge',
      body: `Your 50/30/20 compass looks healthy (${stats.needPct}% / ${stats.wantPct}% / ${stats.futurePct}%). Complete your next Academy lesson to sharpen long-term strategy and earn up to +200 XP.`,
    };
  }
  return {
    headline: 'Balanced Compass & Full Mastery',
    body: `You are maintaining a ${profile.streakDays}-day streak with disciplined Needs (${stats.needPct}%), Wants (${stats.wantPct}%), and Future (${stats.futurePct}%) habits. Keep compounding.`,
  };
}

function getMergedLessons() {
  const firestoreQuestsById = new Map();
  for (const q of state.quests) {
    if (q.questKind === 'knowledge_lesson') {
      firestoreQuestsById.set(q.title, q);
    }
  }
  return KNOWLEDGE_LESSONS.map((lesson) => {
    const remote = firestoreQuestsById.get(lesson.title);
    return {
      ...lesson,
      docId: remote?.id || (state.user ? `${state.user.uid}_${lesson.id}` : null),
      status: remote?.status || 'active',
    };
  });
}

function renderTopbarState() {
  const profile = getEffectiveProfile();
  const rank = getRankForLevel(profile.level || 1);
  headerLevel.textContent = `Lv. ${profile.level || 1}`;
  headerRankName.textContent = rank.title;
  currencySelect.value = state.currency;

  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tab === state.activeTab);
  });

  if (state.user) {
    const initial = (profile.displayName || 'S').charAt(0).toUpperCase();
    authControls.innerHTML = `
      <div class="user-chip" id="signed-in-chip">
        <span class="user-avatar" aria-hidden="true">${escapeHtml(initial)}</span>
        <span>${escapeHtml(profile.displayName)}</span>
      </div>
      <button type="button" id="btn-signout" class="btn btn-secondary btn-sm">Sign out</button>
    `;
    document.getElementById('btn-signout').addEventListener('click', async () => {
      await signOutUser();
      showToast('Signed out');
    });
  } else {
    authControls.innerHTML = `
      <button type="button" id="btn-signin" class="btn btn-primary">
        Sign in with Google
      </button>
    `;
    document.getElementById('btn-signin').addEventListener('click', () => ensureSignedIn());
  }
}

function renderMorningBrief() {
  const profile = getEffectiveProfile();
  const rank = getRankForLevel(profile.level || 1);
  const xp = Number(profile.xp) || 0;
  const xpIntoLevel = xp % XP_PER_LEVEL;
  const xpPct = Math.round((xpIntoLevel / XP_PER_LEVEL) * 100);
  const stats = computeFinancialStats();
  const coach = getCoachGuidance(stats, profile);
  const budgetTarget = Number(profile.monthlyBudgetTarget) || 2500;
  const budgetUsedPct = budgetTarget > 0 ? Math.min(100, Math.round((stats.monthExpense / budgetTarget) * 100)) : 0;
  const mergedLessons = getMergedLessons();
  const nextLesson = mergedLessons.find((l) => l.status !== 'completed') || mergedLessons[0];
  const today = getLocalDateIso();

  const walletOptionsHtml = state.wallets.length
    ? state.wallets
        .map(
          (w) =>
            `<option value="${escapeHtml(w.id)}">${escapeHtml(w.name)} (${escapeHtml(
              formatMoney(w.balance)
            )})</option>`
        )
        .join('')
    : '<option value="">No wallets yet — create one first</option>';

  const activeGoals = state.quests.filter(
    (q) => q.questKind === 'savings_goal' && q.status === 'active'
  );

  return `
    <section class="hero-header">
      <div>
        <h1 id="page-heading">Your Morning Financial Horizon</h1>
        <p class="hero-subtitle">
          Turn daily spending awareness, wallet clarity, and financial literacy into steady real-life momentum.
        </p>
      </div>
      <div class="hero-actions">
        ${
          state.wallets.length === 0
            ? `<button type="button" id="btn-brief-seed-wallets" class="btn btn-solar">
                Create Starter Wallets
              </button>`
            : ''
        }
        <button type="button" id="btn-brief-goto-academy" class="btn btn-secondary">
          Next Lesson: +${nextLesson.xpReward} XP
        </button>
      </div>
    </section>

    <section class="dawn-strip" aria-label="Gamification Progress">
      <div class="xp-block">
        <div class="xp-header">
          <span class="xp-rank-label">Level ${profile.level || 1} · ${escapeHtml(rank.title)}</span>
          <span class="xp-numbers">${xpIntoLevel} / ${XP_PER_LEVEL} XP (${xp} total)</span>
        </div>
        <div class="progress-track" role="progressbar" aria-valuenow="${xpPct}" aria-valuemin="0" aria-valuemax="100">
          <div class="progress-fill" style="width: ${xpPct}%"></div>
        </div>
        <div class="xp-footnote">
          ${XP_PER_LEVEL - xpIntoLevel} XP to Level ${(profile.level || 1) + 1} · Rank Tier: ${escapeHtml(rank.badge)}
        </div>
      </div>

      <div class="stat-mini">
        <div class="stat-mini-label">Daily Streak</div>
        <div class="stat-mini-value">${profile.streakDays || 0} days</div>
      </div>
      <div class="stat-mini">
        <div class="stat-mini-label">Lessons Mastered</div>
        <div class="stat-mini-value">${profile.completedLessonsCount || 0} / ${KNOWLEDGE_LESSONS.length}</div>
      </div>
      <div class="stat-mini">
        <div class="stat-mini-label">Quests Cleared</div>
        <div class="stat-mini-value">${profile.questsCompletedCount || 0}</div>
      </div>
    </section>

    <section class="metrics-grid" aria-label="Financial Summary">
      <article class="card">
        <p class="card-kicker">Total Net Balance</p>
        <div class="metric-amount">${escapeHtml(formatMoney(stats.totalBalance))}</div>
        <p class="metric-sub">Across ${state.wallets.length} active wallet${state.wallets.length === 1 ? '' : 's'}</p>
      </article>

      <article class="card">
        <p class="card-kicker">This Month's Cashflow</p>
        <div class="metric-amount">${escapeHtml(formatMoney(stats.monthIncome - stats.monthExpense))}</div>
        <p class="metric-sub">
          In: ${escapeHtml(formatMoney(stats.monthIncome))} · Out: ${escapeHtml(formatMoney(stats.monthExpense))} · Saved: ${escapeHtml(formatMoney(stats.monthSaved))}
        </p>
      </article>

      <article class="card">
        <div class="card-header" style="margin-bottom: 4px;">
          <p class="card-kicker" style="margin: 0;">Monthly Expense Pace</p>
          <button type="button" id="btn-toggle-budget" class="btn btn-ghost btn-sm">
            ${state.editingBudget ? 'Cancel' : 'Edit Target'}
          </button>
        </div>
        ${
          state.editingBudget
            ? `<form id="form-budget-target" class="quest-fund-row" style="margin-top: 8px;">
                <label class="sr-only" for="input-budget-target">Monthly Budget Target</label>
                <input id="input-budget-target" class="input input-mono" type="number" min="0" step="10" value="${budgetTarget}" required />
                <button type="submit" id="btn-save-budget" class="btn btn-primary btn-sm">Save</button>
              </form>`
            : `<div class="metric-amount">${budgetUsedPct}%</div>
              <div class="progress-track" style="margin-bottom: 8px;">
                <div class="progress-fill ${budgetUsedPct >= 90 ? 'is-coral' : 'is-emerald'}" style="width: ${budgetUsedPct}%"></div>
              </div>
              <p class="metric-sub">${escapeHtml(formatMoney(stats.monthExpense))} of ${escapeHtml(formatMoney(budgetTarget))} target</p>`
        }
      </article>
    </section>

    <section class="two-col-grid">
      <article class="card">
        <div class="card-header">
          <h2 class="card-title">50 / 30 / 20 Mindful Compass</h2>
          <span class="badge badge-teal">${stats.compassSum > 0 ? 'Live Breakdown' : 'Target Benchmark'}</span>
        </div>

        <div class="compass-bar" aria-label="Spending ratio bar">
          <div class="compass-seg-need" style="width: ${stats.needPct}%"></div>
          <div class="compass-seg-want" style="width: ${stats.wantPct}%"></div>
          <div class="compass-seg-future" style="width: ${stats.futurePct}%"></div>
        </div>

        <div class="compass-legend">
          <div class="legend-item">
            <div class="legend-label"><span class="dot dot-need"></span>Needs (50%)</div>
            <div class="legend-val">${stats.needPct}% · ${escapeHtml(formatMoney(stats.needTotal))}</div>
          </div>
          <div class="legend-item">
            <div class="legend-label"><span class="dot dot-want"></span>Wants (30%)</div>
            <div class="legend-val">${stats.wantPct}% · ${escapeHtml(formatMoney(stats.wantTotal))}</div>
          </div>
          <div class="legend-item">
            <div class="legend-label"><span class="dot dot-future"></span>Future (20%)</div>
            <div class="legend-val">${stats.futurePct}% · ${escapeHtml(formatMoney(stats.futureTotal))}</div>
          </div>
        </div>

        <div class="coach-note">
          <strong>${escapeHtml(coach.headline)}</strong>
          <span>${escapeHtml(coach.body)}</span>
        </div>

        ${
          activeGoals.length > 0
            ? `<div style="margin-top: 16px;">
                <p class="card-kicker">Active Quest Spotlight</p>
                <div class="tx-row">
                  <div class="tx-main">
                    <div class="tx-title">${escapeHtml(activeGoals[0].title)}</div>
                    <div class="tx-meta">${escapeHtml(formatMoney(activeGoals[0].currentAmount))} of ${escapeHtml(formatMoney(activeGoals[0].targetAmount))} funded</div>
                  </div>
                  <button type="button" id="btn-spotlight-quest" class="btn btn-secondary btn-sm">Open Quests</button>
                </div>
              </div>`
            : ''
        }
      </article>

      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Quick Record</h2>
          <span class="badge badge-amber">+20 to +40 XP</span>
        </div>

        <form id="form-quick-tx" class="form-grid">
          <div class="form-field">
            <label for="quick-tx-type">Record Type</label>
            <select id="quick-tx-type" class="select" name="txType">
              <option value="expense">Expense (-Wallet, +25 XP)</option>
              <option value="income">Income (+Wallet, +20 XP)</option>
              <option value="transfer_save">Savings Allocation (+40 XP)</option>
            </select>
          </div>

          <div class="form-field">
            <label for="quick-tx-amount">Amount (${escapeHtml(getCurrencySymbol(state.currency))})</label>
            <input id="quick-tx-amount" class="input input-mono" name="amount" type="number" min="0.01" max="1000000000" step="0.01" placeholder="25.00" required />
          </div>

          <div class="form-field">
            <label for="quick-tx-wallet">Wallet</label>
            <select id="quick-tx-wallet" class="select" name="walletId" ${state.wallets.length ? '' : 'disabled'}>
              ${walletOptionsHtml}
            </select>
          </div>

          <div class="form-field">
            <label for="quick-tx-category">Category</label>
            <select id="quick-tx-category" class="select" name="category">
              ${CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
            </select>
          </div>

          <div class="form-field">
            <label for="quick-tx-tag">Mindful Tag</label>
            <select id="quick-tx-tag" class="select" name="mindfulTag">
              <option value="need">Need (Essential)</option>
              <option value="want">Want (Lifestyle)</option>
              <option value="future">Future (Savings / Debt)</option>
              <option value="income">Income</option>
            </select>
          </div>

          <div class="form-field">
            <label for="quick-tx-date">Date</label>
            <input id="quick-tx-date" class="input input-mono" name="occurredOn" type="date" value="${today}" required />
          </div>

          <div class="form-field is-full">
            <label for="quick-tx-note">Short Note</label>
            <input id="quick-tx-note" class="input" name="note" type="text" maxlength="160" placeholder="Lunch, salary, groceries, or vault deposit" required />
          </div>

          <div class="form-field is-full">
            <button type="submit" id="btn-submit-quick-tx" class="btn btn-solar" ${state.wallets.length === 0 && state.user ? 'disabled' : ''}>
              ${state.user ? 'Log Record & Earn XP' : 'Sign In & Log Record'}
            </button>
          </div>
        </form>
      </article>
    </section>
  `;
}

function renderWalletsAndLedger() {
  const today = getLocalDateIso();
  const filteredTx = state.transactions.filter((tx) => {
    if (state.ledgerFilters.walletId !== 'all' && tx.walletId !== state.ledgerFilters.walletId) {
      return false;
    }
    if (state.ledgerFilters.txType !== 'all' && tx.txType !== state.ledgerFilters.txType) {
      return false;
    }
    if (state.ledgerFilters.search.trim()) {
      const q = state.ledgerFilters.search.trim().toLowerCase();
      const hay = `${tx.note} ${tx.category} ${tx.walletName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const walletsHtml = state.wallets.length
    ? state.wallets
        .map(
          (w) => `
        <article class="wallet-card tone-${escapeHtml(w.accentTone || 'amber')}">
          <div class="wallet-top">
            <div>
              <h3 class="wallet-name">${escapeHtml(w.name)}</h3>
              <span class="badge badge-neutral">${escapeHtml(
                WALLET_TYPES.find((t) => t.value === w.walletType)?.label || w.walletType
              )}</span>
            </div>
          </div>
          <div class="wallet-balance">${escapeHtml(formatMoney(w.balance))}</div>
          <div class="wallet-actions">
            <button type="button" class="btn btn-secondary btn-sm btn-adjust-wallet" data-wallet-id="${escapeHtml(
              w.id
            )}" id="btn-adjust-wallet-${escapeHtml(w.id)}">
              Set Balance
            </button>
            <button type="button" class="btn btn-danger-ghost btn-sm btn-delete-wallet" data-wallet-id="${escapeHtml(
              w.id
            )}" id="btn-delete-wallet-${escapeHtml(w.id)}">
              Remove
            </button>
          </div>
        </article>`
        )
        .join('')
    : `<div class="empty-state" style="grid-column: 1 / -1;">
        <h3>No Wallets Yet</h3>
        <p>Add your bank account, e-wallet, cash pouch, or emergency savings vault—or seed our 3 starter wallets in one click.</p>
        <button type="button" id="btn-seed-starter-wallets" class="btn btn-solar">
          Add 3 Starter Wallets
        </button>
      </div>`;

  const walletOptionsHtml = state.wallets.length
    ? state.wallets
        .map(
          (w) =>
            `<option value="${escapeHtml(w.id)}">${escapeHtml(w.name)} (${escapeHtml(
              formatMoney(w.balance)
            )})</option>`
        )
        .join('')
    : '<option value="">Create a wallet above first</option>';

  const txRowsHtml = filteredTx.length
    ? filteredTx
        .map((tx) => {
          const sign = tx.txType === 'income' ? '+' : '-';
          const amtClass =
            tx.txType === 'income'
              ? 'is-income'
              : tx.txType === 'transfer_save'
              ? 'is-save'
              : 'is-expense';
          return `
            <div class="tx-row">
              <div class="tx-main">
                <div class="tx-title">
                  <span>${escapeHtml(tx.note)}</span>
                  <span class="badge badge-neutral">${escapeHtml(tx.category)}</span>
                  <span class="badge badge-teal">${escapeHtml(tx.mindfulTag)}</span>
                </div>
                <div class="tx-meta">
                  ${escapeHtml(tx.occurredOn)} · ${escapeHtml(tx.walletName)}
                </div>
              </div>
              <span class="badge badge-amber">+${Number(tx.xpEarned) || 0} XP</span>
              <div class="tx-amount ${amtClass}">${sign}${escapeHtml(formatMoney(tx.amount))}</div>
              <button type="button" class="btn btn-danger-ghost btn-sm btn-delete-tx" data-tx-id="${escapeHtml(
                tx.id
              )}" id="btn-delete-tx-${escapeHtml(tx.id)}">
                Undo
              </button>
            </div>
          `;
        })
        .join('')
    : `<div class="empty-state">
        <h3>No Matching Records</h3>
        <p>${
          state.transactions.length === 0
            ? 'Log your first transaction using the form on this page to start building your ledger.'
            : 'Try clearing your search or wallet filter.'
        }</p>
      </div>`;

  return `
    <section class="hero-header">
      <div>
        <h1 id="page-heading">Wallets &amp; Financial Ledger</h1>
        <p class="hero-subtitle">
          Organize where your money lives and keep a clean, mindful record of every inflow, expense, and savings transfer.
        </p>
      </div>
      <div class="hero-actions">
        <button type="button" id="btn-wallets-seed-top" class="btn btn-secondary">
          Seed Starter Wallets
        </button>
      </div>
    </section>

    <section aria-label="Your Wallets" style="margin-bottom: 24px;">
      <div class="wallets-grid">${walletsHtml}</div>
    </section>

    <section class="two-col-grid">
      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Ledger History</h2>
          <span class="badge badge-neutral">${filteredTx.length} entries</span>
        </div>

        <div class="filter-bar">
          <label class="sr-only" for="filter-tx-search">Search ledger</label>
          <input
            id="filter-tx-search"
            class="input"
            type="search"
            placeholder="Search notes or categories..."
            value="${escapeHtml(state.ledgerFilters.search)}"
          />
          <label class="sr-only" for="filter-tx-wallet">Filter by wallet</label>
          <select id="filter-tx-wallet" class="select">
            <option value="all">All Wallets</option>
            ${state.wallets
              .map(
                (w) =>
                  `<option value="${escapeHtml(w.id)}" ${
                    state.ledgerFilters.walletId === w.id ? 'selected' : ''
                  }>${escapeHtml(w.name)}</option>`
              )
              .join('')}
          </select>
          <label class="sr-only" for="filter-tx-type">Filter by type</label>
          <select id="filter-tx-type" class="select">
            <option value="all" ${state.ledgerFilters.txType === 'all' ? 'selected' : ''}>All Types</option>
            <option value="income" ${state.ledgerFilters.txType === 'income' ? 'selected' : ''}>Income</option>
            <option value="expense" ${state.ledgerFilters.txType === 'expense' ? 'selected' : ''}>Expense</option>
            <option value="transfer_save" ${state.ledgerFilters.txType === 'transfer_save' ? 'selected' : ''}>Savings</option>
          </select>
        </div>

        <div class="tx-list">${txRowsHtml}</div>
      </article>

      <div style="display: flex; flex-direction: column; gap: 20px;">
        <article class="card">
          <div class="card-header">
            <h2 class="card-title">New Wallet</h2>
          </div>
          <form id="form-new-wallet" class="form-grid">
            <div class="form-field is-full">
              <label for="new-wallet-name">Wallet Name</label>
              <input id="new-wallet-name" class="input" name="name" type="text" maxlength="60" placeholder="e.g. Travel Savings, Maybank" required />
            </div>
            <div class="form-field">
              <label for="new-wallet-type">Type</label>
              <select id="new-wallet-type" class="select" name="walletType">
                ${WALLET_TYPES.map((t) => `<option value="${t.value}">${escapeHtml(t.label)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label for="new-wallet-balance">Opening Balance</label>
              <input id="new-wallet-balance" class="input input-mono" name="balance" type="number" step="0.01" value="0" required />
            </div>
            <div class="form-field is-full">
              <label for="new-wallet-tone">Accent Color</label>
              <select id="new-wallet-tone" class="select" name="accentTone">
                ${ACCENT_TONES.map((t) => `<option value="${t.value}">${escapeHtml(t.label)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field is-full">
              <button type="submit" id="btn-create-wallet" class="btn btn-primary">Create Wallet</button>
            </div>
          </form>
        </article>

        <article class="card">
          <div class="card-header">
            <h2 class="card-title">Log Transaction</h2>
            <span class="badge badge-amber">+XP Reward</span>
          </div>
          <form id="form-ledger-tx" class="form-grid">
            <div class="form-field">
              <label for="ledger-tx-type">Type</label>
              <select id="ledger-tx-type" class="select" name="txType">
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                <option value="transfer_save">Savings Allocation</option>
              </select>
            </div>
            <div class="form-field">
              <label for="ledger-tx-amount">Amount</label>
              <input id="ledger-tx-amount" class="input input-mono" name="amount" type="number" min="0.01" step="0.01" required />
            </div>
            <div class="form-field">
              <label for="ledger-tx-wallet">Wallet</label>
              <select id="ledger-tx-wallet" class="select" name="walletId" ${state.wallets.length ? '' : 'disabled'}>
                ${walletOptionsHtml}
              </select>
            </div>
            <div class="form-field">
              <label for="ledger-tx-category">Category</label>
              <select id="ledger-tx-category" class="select" name="category">
                ${CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label for="ledger-tx-tag">Mindful Tag</label>
              <select id="ledger-tx-tag" class="select" name="mindfulTag">
                <option value="need">Need</option>
                <option value="want">Want</option>
                <option value="future">Future</option>
                <option value="income">Income</option>
              </select>
            </div>
            <div class="form-field">
              <label for="ledger-tx-date">Date</label>
              <input id="ledger-tx-date" class="input input-mono" name="occurredOn" type="date" value="${today}" required />
            </div>
            <div class="form-field is-full">
              <label for="ledger-tx-note">Note</label>
              <input id="ledger-tx-note" class="input" name="note" type="text" maxlength="160" placeholder="What was this record for?" required />
            </div>
            <div class="form-field is-full">
              <button type="submit" id="btn-submit-ledger-tx" class="btn btn-solar" ${state.wallets.length === 0 && state.user ? 'disabled' : ''}>
                Save Record &amp; Update Balance
              </button>
            </div>
          </form>
        </article>
      </div>
    </section>
  `;
}

function renderQuests() {
  const realQuests = state.quests.filter((q) => q.questKind !== 'knowledge_lesson');
  const displayQuests =
    realQuests.length > 0
      ? realQuests
      : STARTER_QUESTS.map((sq) => ({ ...sq, status: 'active', isPreview: true }));

  const walletOptionsHtml = state.wallets.length
    ? state.wallets
        .map(
          (w) =>
            `<option value="${escapeHtml(w.id)}">${escapeHtml(w.name)} (${escapeHtml(
              formatMoney(w.balance)
            )})</option>`
        )
        .join('')
    : '<option value="">Create a wallet first</option>';

  return `
    <section class="hero-header">
      <div>
        <h1 id="page-heading">Real-Life Quests &amp; Savings Goals</h1>
        <p class="hero-subtitle">
          Turn savings milestones and mindful spending challenges into playable quests that build lasting wealth.
        </p>
      </div>
    </section>

    <section class="two-col-grid" style="margin-bottom: 24px;">
      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Launch a New Quest</h2>
          <span class="badge badge-emerald">+100 to +300 XP</span>
        </div>
        <form id="form-new-quest" class="form-grid">
          <div class="form-field">
            <label for="quest-kind">Quest Type</label>
            <select id="quest-kind" class="select" name="questKind">
              <option value="savings_goal">Savings Goal (Monetary Target)</option>
              <option value="habit_quest">Mindful Habit Quest</option>
            </select>
          </div>
          <div class="form-field">
            <label for="quest-difficulty">Difficulty &amp; XP</label>
            <select id="quest-difficulty" class="select" name="difficulty">
              <option value="starter">Starter (+120 XP)</option>
              <option value="steady">Steady (+180 XP)</option>
              <option value="mastery">Mastery (+300 XP)</option>
            </select>
          </div>
          <div class="form-field">
            <label for="quest-title">Quest Title</label>
            <input id="quest-title" class="input" name="title" type="text" maxlength="100" placeholder="e.g. Tokyo Trip Fund, No-Delivery Week" required />
          </div>
          <div class="form-field">
            <label for="quest-target">Target Amount (0 for Habit Quest)</label>
            <input id="quest-target" class="input input-mono" name="targetAmount" type="number" min="0" step="10" value="500" required />
          </div>
          <div class="form-field is-full">
            <label for="quest-summary">Summary &amp; Success Rule</label>
            <input id="quest-summary" class="input" name="summary" type="text" maxlength="300" placeholder="Describe what finishing this quest looks like in real life" required />
          </div>
          <div class="form-field is-full">
            <button type="submit" id="btn-create-quest" class="btn btn-primary">Add Quest</button>
          </div>
        </form>
      </article>

      <article class="card">
        <div class="card-header">
          <h2 class="card-title">How Quests Reward Consistency</h2>
        </div>
        <div class="coach-note" style="margin-bottom: 12px;">
          <strong>Funding Savings Goals Directly From Wallets</strong>
          <span>Each contribution deducts from your chosen spending wallet, creates a Future ledger entry, awards +35 XP right away, and grants the full quest XP bounty once you hit 100%.</span>
        </div>
        <p class="metric-sub">
          Completed quests stay in your log as milestones toward higher Dawn Ranks.
        </p>
      </article>
    </section>

    <section class="quests-grid" aria-label="Quests List">
      ${displayQuests
        .map((q) => {
          const isCompleted = q.status === 'completed';
          const isGoal = q.questKind === 'savings_goal';
          const target = Number(q.targetAmount) || 0;
          const current = Number(q.currentAmount) || 0;
          const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : isCompleted ? 100 : 0;

          return `
            <article class="quest-card ${isCompleted ? 'is-completed' : ''}">
              <div class="card-header" style="margin-bottom: 0;">
                <span class="badge ${isCompleted ? 'badge-emerald' : 'badge-amber'}">
                  ${isCompleted ? 'Completed' : `+${q.xpReward} XP`}
                </span>
                <span class="badge badge-neutral">${escapeHtml(q.difficulty)}</span>
              </div>
              <h3 class="quest-title">${escapeHtml(q.title)}</h3>
              <p class="quest-summary">${escapeHtml(q.summary)}</p>

              ${
                isGoal
                  ? `<div>
                      <div class="xp-header" style="margin-bottom: 6px;">
                        <span class="tx-meta">${escapeHtml(formatMoney(current))} / ${escapeHtml(formatMoney(target))}</span>
                        <span class="xp-numbers">${pct}%</span>
                      </div>
                      <div class="progress-track">
                        <div class="progress-fill is-emerald" style="width: ${pct}%"></div>
                      </div>
                    </div>`
                  : ''
              }

              ${
                isCompleted
                  ? `<div class="tx-meta" style="color: var(--emerald); font-weight: 600;">Quest cleared and XP claimed.</div>`
                  : isGoal
                  ? `<form class="quest-fund-row form-fund-quest" data-quest-id="${escapeHtml(q.id)}">
                      <label class="sr-only" for="fund-wallet-${escapeHtml(q.id)}">Source wallet</label>
                      <select id="fund-wallet-${escapeHtml(q.id)}" class="select" name="walletId" ${state.wallets.length ? '' : 'disabled'}>
                        ${walletOptionsHtml}
                      </select>
                      <label class="sr-only" for="fund-amount-${escapeHtml(q.id)}">Contribution amount</label>
                      <input id="fund-amount-${escapeHtml(q.id)}" class="input input-mono" name="amount" type="number" min="1" step="1" value="50" required />
                      <button type="submit" id="btn-fund-quest-${escapeHtml(q.id)}" class="btn btn-emerald btn-sm" ${state.wallets.length === 0 && state.user ? 'disabled' : ''}>
                        Fund (+35 XP)
                      </button>
                    </form>`
                  : `<button type="button" class="btn btn-solar btn-sm btn-complete-habit" data-quest-id="${escapeHtml(
                      q.id
                    )}" id="btn-complete-habit-${escapeHtml(q.id)}">
                      Complete Habit Quest (+${q.xpReward} XP)
                    </button>`
              }
            </article>
          `;
        })
        .join('')}
    </section>
  `;
}

function renderAcademy() {
  const lessons = getMergedLessons();
  const activeLesson =
    lessons.find((l) => l.id === state.selectedLessonId) || lessons[0];
  const selectedOpt = state.quizSelections[activeLesson.id];
  const isChecked = Boolean(state.quizChecked[activeLesson.id]);
  const isCorrect = selectedOpt === activeLesson.quizCorrectIndex;
  const isCompleted = activeLesson.status === 'completed';

  const options = [
    activeLesson.quizOptionA,
    activeLesson.quizOptionB,
    activeLesson.quizOptionC,
  ];

  return `
    <section class="hero-header">
      <div>
        <h1 id="page-heading">Financial Knowledge Academy</h1>
        <p class="hero-subtitle">
          Short, practical personal finance playbooks. Master a concept, pass the check, and claim XP toward your next Dawn Rank.
        </p>
      </div>
    </section>

    <section class="academy-layout">
      <div class="lesson-list" aria-label="Curriculum Lessons">
        ${lessons
          .map((l) => {
            const done = l.status === 'completed';
            return `
              <button
                type="button"
                class="lesson-item ${l.id === activeLesson.id ? 'is-selected' : ''}"
                data-lesson-id="${escapeHtml(l.id)}"
                id="btn-select-lesson-${escapeHtml(l.id)}"
              >
                <span class="lesson-item-title">${escapeHtml(l.title)}</span>
                <span class="lesson-item-meta">
                  <span>${escapeHtml(l.difficulty)} · +${l.xpReward} XP</span>
                  <span class="badge ${done ? 'badge-emerald' : 'badge-neutral'}">
                    ${done ? 'Completed' : 'Ready'}
                  </span>
                </span>
              </button>
            `;
          })
          .join('')}
      </div>

      <article class="card">
        <div class="card-header">
          <div>
            <span class="badge ${isCompleted ? 'badge-emerald' : 'badge-amber'}">
              ${isCompleted ? 'Mastered' : `+${activeLesson.xpReward} XP`}
            </span>
          </div>
          <span class="badge badge-teal">${escapeHtml(activeLesson.difficulty)}</span>
        </div>

        <h2 class="card-title" style="font-size: 1.45rem; margin-bottom: 6px;">
          ${escapeHtml(activeLesson.title)}
        </h2>
        <p class="hero-subtitle">${escapeHtml(activeLesson.summary)}</p>

        <div class="lesson-article">${escapeHtml(activeLesson.lessonBody)}</div>

        <div class="quiz-box">
          <p class="card-kicker">Check Your Understanding</p>
          <p class="quiz-question">${escapeHtml(activeLesson.quizQuestion)}</p>

          <div class="quiz-options">
            ${options
              .map((opt, idx) => {
                let cls = 'quiz-option';
                if (isChecked) {
                  if (idx === activeLesson.quizCorrectIndex) cls += ' is-correct';
                  else if (idx === selectedOpt) cls += ' is-wrong';
                } else if (idx === selectedOpt) {
                  cls += ' is-selected';
                }
                return `
                  <button
                    type="button"
                    class="${cls}"
                    data-lesson-id="${escapeHtml(activeLesson.id)}"
                    data-opt-index="${idx}"
                    id="btn-quiz-opt-${escapeHtml(activeLesson.id)}-${idx}"
                  >
                    ${escapeHtml(opt)}
                  </button>
                `;
              })
              .join('')}
          </div>

          ${
            isChecked
              ? `<div class="quiz-feedback ${isCorrect ? 'is-good' : 'is-bad'}">
                  ${
                    isCorrect
                      ? escapeHtml(activeLesson.quizExplanation)
                      : 'Not quite — try selecting the option that strengthens long-term resilience or minimizes interest cost.'
                  }
                </div>`
              : ''
          }

          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
            <button
              type="button"
              id="btn-check-quiz"
              class="btn btn-secondary"
              ${typeof selectedOpt !== 'number' ? 'disabled' : ''}
            >
              Check Answer
            </button>

            ${
              isCompleted
                ? `<span class="badge badge-emerald">XP already claimed for this lesson</span>`
                : `<button
                    type="button"
                    id="btn-claim-lesson-xp"
                    class="btn btn-emerald"
                    ${!(isChecked && isCorrect) ? 'disabled' : ''}
                  >
                    Complete &amp; Claim +${activeLesson.xpReward} XP
                  </button>`
            }
          </div>
        </div>
      </article>
    </section>
  `;
}

async function seedStarterWalletsAction() {
  const user = await ensureSignedIn();
  if (!user) return;
  const profile = state.profile || (await ensureUserSeeded(user));

  const batch = writeBatch(db);
  for (const tpl of STARTER_WALLETS) {
    const wRef = doc(collection(db, 'wallets'));
    batch.set(wRef, {
      ownerId: user.uid,
      name: tpl.name,
      walletType: tpl.walletType,
      balance: tpl.balance,
      accentTone: tpl.accentTone,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  batch.update(doc(db, 'profiles', user.uid), buildProfileUpdateFields(profile, 30));

  try {
    await batch.commit();
    showToast('Starter wallets ready!', 30);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'wallets');
  }
}

async function recordTransactionAction(form) {
  const user = await ensureSignedIn();
  if (!user) return;

  const data = new FormData(form);
  const txType = String(data.get('txType') || 'expense');
  const amount = Number(data.get('amount'));
  const walletId = String(data.get('walletId') || '');
  const category = String(data.get('category') || 'Other');
  const mindfulTag = String(data.get('mindfulTag') || (txType === 'income' ? 'income' : 'need'));
  const occurredOn = String(data.get('occurredOn') || getLocalDateIso());
  const note = String(data.get('note') || '').trim().slice(0, 160);

  if (!walletId || !(amount > 0) || !note) {
    showAlert('Missing Information', 'Please choose a wallet, enter a positive amount, and add a short note.');
    return;
  }

  const wallet = state.wallets.find((w) => w.id === walletId);
  if (!wallet) {
    showAlert('Wallet Required', 'Create a wallet first in Wallets & Ledger before logging a transaction.');
    return;
  }

  const xpEarned = txType === 'transfer_save' ? 40 : txType === 'expense' ? 25 : 20;
  const delta = txType === 'income' ? amount : -amount;
  const nextBalance = Number(wallet.balance || 0) + delta;
  const profile = state.profile || (await ensureUserSeeded(user));

  const batch = writeBatch(db);
  const txRef = doc(collection(db, 'transactions'));
  batch.set(txRef, {
    ownerId: user.uid,
    walletId: wallet.id,
    walletName: wallet.name.slice(0, 60),
    txType,
    category,
    amount,
    note,
    occurredOn,
    xpEarned,
    mindfulTag,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'wallets', wallet.id), {
    balance: nextBalance,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'profiles', user.uid), buildProfileUpdateFields(profile, xpEarned));

  try {
    await batch.commit();
    form.reset();
    showToast(`Recorded "${note}"`, xpEarned);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'transactions');
  }
}

async function deleteTransactionAction(txId) {
  const user = await ensureSignedIn();
  if (!user) return;
  const tx = state.transactions.find((t) => t.id === txId);
  if (!tx) return;

  const wallet = state.wallets.find((w) => w.id === tx.walletId);
  if (wallet) {
    const reverseDelta = tx.txType === 'income' ? -(Number(tx.amount) || 0) : Number(tx.amount) || 0;
    const batch = writeBatch(db);
    batch.delete(doc(db, 'transactions', tx.id));
    batch.update(doc(db, 'wallets', wallet.id), {
      balance: Number(wallet.balance || 0) + reverseDelta,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      showToast('Transaction undone and wallet balance restored');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `transactions/${tx.id}`);
    }
  } else {
    try {
      await deleteDoc(doc(db, 'transactions', tx.id));
      showToast('Transaction removed');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `transactions/${tx.id}`);
    }
  }
}

async function fundSavingsQuestAction(questId, form) {
  const user = await ensureSignedIn();
  if (!user) return;

  const data = new FormData(form);
  const walletId = String(data.get('walletId') || '');
  const amount = Number(data.get('amount'));
  const wallet = state.wallets.find((w) => w.id === walletId);
  const quest = state.quests.find((q) => q.id === questId);

  if (!wallet) {
    showAlert('Wallet Required', 'Create a wallet in Wallets & Ledger before funding a quest.');
    return;
  }
  if (!quest || !(amount > 0)) return;

  const nextCurrent = Math.min(1000000000, Number(quest.currentAmount || 0) + amount);
  const nowCompleted = Number(quest.targetAmount) > 0 && nextCurrent >= Number(quest.targetAmount);
  const xpEarned = 35 + (nowCompleted && quest.status !== 'completed' ? Number(quest.xpReward || 0) : 0);
  const profile = state.profile || (await ensureUserSeeded(user));

  const batch = writeBatch(db);
  const txRef = doc(collection(db, 'transactions'));
  batch.set(txRef, {
    ownerId: user.uid,
    walletId: wallet.id,
    walletName: wallet.name.slice(0, 60),
    txType: 'transfer_save',
    category: 'Savings & Goals',
    amount,
    note: `Funded quest: ${quest.title}`.slice(0, 160),
    occurredOn: getLocalDateIso(),
    xpEarned,
    mindfulTag: 'future',
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'wallets', wallet.id), {
    balance: Number(wallet.balance || 0) - amount,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'quests', quest.id), {
    currentAmount: nextCurrent,
    status: nowCompleted ? 'completed' : 'active',
    updatedAt: serverTimestamp(),
  });
  batch.update(
    doc(db, 'profiles', user.uid),
    buildProfileUpdateFields(profile, xpEarned, {
      questsCompletedCount:
        Number(profile.questsCompletedCount || 0) +
        (nowCompleted && quest.status !== 'completed' ? 1 : 0),
    })
  );

  try {
    await batch.commit();
    showToast(
      nowCompleted ? `Quest "${quest.title}" completed!` : `Funded "${quest.title}"`,
      xpEarned
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `quests/${quest.id}`);
  }
}

async function completeHabitQuestAction(questId) {
  const user = await ensureSignedIn();
  if (!user) return;
  const quest = state.quests.find((q) => q.id === questId);
  if (!quest || quest.status === 'completed') return;

  const profile = state.profile || (await ensureUserSeeded(user));
  const xpEarned = Number(quest.xpReward) || 100;
  const batch = writeBatch(db);

  batch.update(doc(db, 'quests', quest.id), {
    status: 'completed',
    updatedAt: serverTimestamp(),
  });
  batch.update(
    doc(db, 'profiles', user.uid),
    buildProfileUpdateFields(profile, xpEarned, {
      questsCompletedCount: Number(profile.questsCompletedCount || 0) + 1,
    })
  );

  try {
    await batch.commit();
    showToast(`Quest "${quest.title}" cleared!`, xpEarned);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quests/${quest.id}`);
  }
}

async function claimLessonXpAction(lessonId) {
  const user = await ensureSignedIn();
  if (!user) return;
  const lesson = LESSON_MAP[lessonId];
  if (!lesson) return;

  const profile = state.profile || (await ensureUserSeeded(user));
  const questDocId = `${user.uid}_${lesson.id}`;
  const questRef = doc(db, 'quests', questDocId);
  const existing = state.quests.find((q) => q.id === questDocId);
  if (existing?.status === 'completed') return;

  const batch = writeBatch(db);
  if (existing) {
    batch.update(questRef, {
      status: 'completed',
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(
      questRef,
      buildQuestDocPayload(user.uid, { ...lesson, questKind: 'knowledge_lesson' }, 'completed')
    );
  }

  batch.update(
    doc(db, 'profiles', user.uid),
    buildProfileUpdateFields(profile, lesson.xpReward, {
      completedLessonsCount: Math.min(
        KNOWLEDGE_LESSONS.length,
        Number(profile.completedLessonsCount || 0) + 1
      ),
    })
  );

  try {
    await batch.commit();
    showToast(`Mastered "${lesson.title}"`, lesson.xpReward);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `quests/${questDocId}`);
  }
}

function wireBriefEvents() {
  document.getElementById('btn-brief-seed-wallets')?.addEventListener('click', seedStarterWalletsAction);
  document.getElementById('btn-brief-goto-academy')?.addEventListener('click', () => {
    state.activeTab = 'academy';
    render();
  });
  document.getElementById('btn-spotlight-quest')?.addEventListener('click', () => {
    state.activeTab = 'quests';
    render();
  });
  document.getElementById('btn-toggle-budget')?.addEventListener('click', () => {
    state.editingBudget = !state.editingBudget;
    render();
  });
  document.getElementById('form-budget-target')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = await ensureSignedIn();
    if (!user) return;
    const val = Math.max(0, Number(document.getElementById('input-budget-target').value) || 0);
    const batch = writeBatch(db);
    batch.update(doc(db, 'profiles', user.uid), {
      monthlyBudgetTarget: val,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      state.editingBudget = false;
      showToast('Monthly budget target updated');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `profiles/${user.uid}`);
    }
  });

  const typeSelect = document.getElementById('quick-tx-type');
  const tagSelect = document.getElementById('quick-tx-tag');
  typeSelect?.addEventListener('change', () => {
    if (typeSelect.value === 'income') tagSelect.value = 'income';
    else if (typeSelect.value === 'transfer_save') tagSelect.value = 'future';
    else if (tagSelect.value === 'income') tagSelect.value = 'need';
  });

  document.getElementById('form-quick-tx')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await recordTransactionAction(e.currentTarget);
  });
}

function wireWalletsEvents() {
  document.getElementById('btn-seed-starter-wallets')?.addEventListener('click', seedStarterWalletsAction);
  document.getElementById('btn-wallets-seed-top')?.addEventListener('click', seedStarterWalletsAction);

  document.getElementById('form-new-wallet')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = await ensureSignedIn();
    if (!user) return;
    const data = new FormData(e.currentTarget);
    const name = String(data.get('name') || '').trim().slice(0, 60);
    const walletType = String(data.get('walletType') || 'bank');
    const balance = Number(data.get('balance')) || 0;
    const accentTone = String(data.get('accentTone') || 'amber');
    if (!name) return;

    const profile = state.profile || (await ensureUserSeeded(user));
    const batch = writeBatch(db);
    batch.set(doc(collection(db, 'wallets')), {
      ownerId: user.uid,
      name,
      walletType,
      balance,
      accentTone,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'profiles', user.uid), buildProfileUpdateFields(profile, 20));
    try {
      await batch.commit();
      e.currentTarget.reset();
      showToast(`Wallet "${name}" created`, 20);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'wallets');
    }
  });

  const lType = document.getElementById('ledger-tx-type');
  const lTag = document.getElementById('ledger-tx-tag');
  lType?.addEventListener('change', () => {
    if (lType.value === 'income') lTag.value = 'income';
    else if (lType.value === 'transfer_save') lTag.value = 'future';
    else if (lTag.value === 'income') lTag.value = 'need';
  });

  document.getElementById('form-ledger-tx')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await recordTransactionAction(e.currentTarget);
  });

  document.querySelectorAll('.btn-adjust-wallet').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const user = await ensureSignedIn();
      if (!user) return;
      const wallet = state.wallets.find((w) => w.id === btn.dataset.walletId);
      if (!wallet) return;
      const nextStr = window.prompt(
        `Enter updated balance for ${wallet.name}:`,
        String(wallet.balance)
      );
      if (nextStr === null) return;
      const nextBal = Number(nextStr);
      if (Number.isNaN(nextBal)) return;
      const batch = writeBatch(db);
      batch.update(doc(db, 'wallets', wallet.id), {
        balance: nextBal,
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
        showToast(`Updated ${wallet.name} balance`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `wallets/${wallet.id}`);
      }
    });
  });

  document.querySelectorAll('.btn-delete-wallet').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const user = await ensureSignedIn();
      if (!user) return;
      const wallet = state.wallets.find((w) => w.id === btn.dataset.walletId);
      if (!wallet) return;
      try {
        await deleteDoc(doc(db, 'wallets', wallet.id));
        showToast(`Removed wallet "${wallet.name}"`);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `wallets/${wallet.id}`);
      }
    });
  });

  document.querySelectorAll('.btn-delete-tx').forEach((btn) => {
    btn.addEventListener('click', () => deleteTransactionAction(btn.dataset.txId));
  });

  document.getElementById('filter-tx-search')?.addEventListener('input', (e) => {
    state.ledgerFilters.search = e.target.value;
    render();
    const el = document.getElementById('filter-tx-search');
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  });
  document.getElementById('filter-tx-wallet')?.addEventListener('change', (e) => {
    state.ledgerFilters.walletId = e.target.value;
    render();
  });
  document.getElementById('filter-tx-type')?.addEventListener('change', (e) => {
    state.ledgerFilters.txType = e.target.value;
    render();
  });
}

function wireQuestsEvents() {
  document.getElementById('form-new-quest')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = await ensureSignedIn();
    if (!user) return;
    const data = new FormData(e.currentTarget);
    const questKind = String(data.get('questKind') || 'savings_goal');
    const difficulty = String(data.get('difficulty') || 'starter');
    const title = String(data.get('title') || '').trim().slice(0, 100);
    const summary = String(data.get('summary') || '').trim().slice(0, 300);
    const targetAmount =
      questKind === 'savings_goal' ? Math.max(1, Number(data.get('targetAmount')) || 100) : 0;
    const xpReward = difficulty === 'mastery' ? 300 : difficulty === 'steady' ? 180 : 120;
    if (!title || !summary) return;

    const profile = state.profile || (await ensureUserSeeded(user));
    const batch = writeBatch(db);
    batch.set(
      doc(collection(db, 'quests')),
      buildQuestDocPayload(user.uid, {
        questKind,
        title,
        summary,
        lessonBody: summary,
        targetAmount,
        currentAmount: 0,
        xpReward,
        difficulty,
      })
    );
    batch.update(doc(db, 'profiles', user.uid), buildProfileUpdateFields(profile, 20));
    try {
      await batch.commit();
      e.currentTarget.reset();
      showToast(`Quest "${title}" launched!`, 20);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'quests');
    }
  });

  document.querySelectorAll('.form-fund-quest').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      await fundSavingsQuestAction(form.dataset.questId, form);
    });
  });

  document.querySelectorAll('.btn-complete-habit').forEach((btn) => {
    btn.addEventListener('click', () => completeHabitQuestAction(btn.dataset.questId));
  });
}

function wireAcademyEvents() {
  document.querySelectorAll('.lesson-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.selectedLessonId = btn.dataset.lessonId;
      render();
    });
  });

  document.querySelectorAll('.quiz-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lessonId = btn.dataset.lessonId;
      state.quizSelections[lessonId] = Number(btn.dataset.optIndex);
      state.quizChecked[lessonId] = false;
      render();
    });
  });

  document.getElementById('btn-check-quiz')?.addEventListener('click', () => {
    state.quizChecked[state.selectedLessonId] = true;
    render();
  });

  document.getElementById('btn-claim-lesson-xp')?.addEventListener('click', async () => {
    await claimLessonXpAction(state.selectedLessonId);
  });
}

function render() {
  renderTopbarState();

  if (state.activeTab === 'brief') {
    mainContent.innerHTML = renderMorningBrief();
    wireBriefEvents();
  } else if (state.activeTab === 'wallets') {
    mainContent.innerHTML = renderWalletsAndLedger();
    wireWalletsEvents();
  } else if (state.activeTab === 'quests') {
    mainContent.innerHTML = renderQuests();
    wireQuestsEvents();
  } else if (state.activeTab === 'academy') {
    mainContent.innerHTML = renderAcademy();
    wireAcademyEvents();
  }
}

document.querySelectorAll('.nav-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.activeTab = btn.dataset.tab;
    render();
  });
});

document.getElementById('brand-home-link')?.addEventListener('click', (e) => {
  e.preventDefault();
  state.activeTab = 'brief';
  render();
});

document.getElementById('btn-dismiss-alert')?.addEventListener('click', hideAlert);

currencySelect.addEventListener('change', async (e) => {
  const nextCurrency = e.target.value;
  state.currency = nextCurrency;
  render();
  if (auth.currentUser) {
    const batch = writeBatch(db);
    batch.update(doc(db, 'profiles', auth.currentUser.uid), {
      currency: nextCurrency,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      showToast(`Currency set to ${nextCurrency}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `profiles/${auth.currentUser.uid}`);
    }
  }
});

if (!normalizeLoopbackHostname()) {
  if (isEmbeddedPreview()) {
    showAlert(
      'Preview Window Notice',
      'To sign in with Google reliably, you can also open SunRise in a dedicated browser tab.',
      true
    );
  }

  onAuthStateChanged(auth, async (user) => {
    state.user = user;
    state.authReady = true;
    clearSubscriptions();

    if (!user) {
      state.profile = null;
      state.wallets = [];
      state.transactions = [];
      state.quests = [];
      render();
      return;
    }

    try {
      await ensureUserSeeded(user);
      attachUserListeners(user);
    } catch (err) {
      showAlert(
        'Sync Issue',
        err instanceof Error ? err.message : 'Could not sync your financial profile.'
      );
    }
    render();
  });

  render();
}
