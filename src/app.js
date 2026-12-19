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
import * as audio from './audio.js';
import {
  ACCENT_TONES,
  CATEGORIES,
  CODEX_CARDS,
  createDefaultGameState,
  CURRENCIES,
  getRankForLevel,
  getSanctuaryTier,
  ISLANDS,
  LANDMARKS,
  MAP_THEMES,
  MONETIZATION_TIERS,
  POLL_OPTIONS,
  STAGE_IDS,
  STAGE_MAP,
  STAGES,
  STARTER_QUESTS,
  STARTER_WALLETS,
  WALLET_TYPES,
  XP_PER_LEVEL,
} from './worldData.js';
import { launchMiniGame } from './minigames.js';

const state = {
  user: null,
  activeTab: 'world',
  currency: 'MYR',
  profile: null,
  gameState: null,
  guestProPreview: false,
  wallets: [],
  transactions: [],
  quests: [],
  monetizationVote: null,
  selectedStageId: 'm1',
  ledgerFilters: { search: '', walletId: 'all', txType: 'all' },
  seedingPromise: null,
  activeGameCleanup: null,
};

let unsubs = [];

const mainContent = document.getElementById('main-content');
const authControls = document.getElementById('auth-controls');
const currencySelect = document.getElementById('currency-select');
const hudLevel = document.getElementById('hud-level');
const hudStars = document.getElementById('hud-stars');
const hudCoins = document.getElementById('hud-coins');
const hudBeaconPill = document.getElementById('hud-beacon-pill');
const hudBeaconText = document.getElementById('hud-beacon-text');
const btnMute = document.getElementById('btn-mute-audio');
const alertBanner = document.getElementById('alert-banner');
const alertTitle = document.getElementById('alert-title');
const alertMessage = document.getElementById('alert-message');
const alertExternalLink = document.getElementById('alert-external-link');
const toastRegion = document.getElementById('toast-region');
const arenaModal = document.getElementById('arena-modal');
const arenaStageBadge = document.getElementById('arena-stage-badge');
const arenaStageTitle = document.getElementById('arena-stage-title');
const arenaStageBrief = document.getElementById('arena-stage-brief');
const arenaStageMount = document.getElementById('arena-stage-mount');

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
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function getCurrencySymbol(code = state.currency) {
  return CURRENCIES.find((c) => c.code === code)?.symbol || 'RM';
}

function formatMoney(amount) {
  const sym = getCurrencySymbol();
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
  el.innerHTML =
    xpGain > 0
      ? `<span>${escapeHtml(message)}</span><span class="toast-xp">+${xpGain} XP</span>`
      : `<span>${escapeHtml(message)}</span>`;
  toastRegion.appendChild(el);
  setTimeout(() => el.remove(), 3400);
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

function getEffectiveGameState() {
  if (state.gameState) return state.gameState;
  return {
    ...createDefaultGameState(),
    founderProPreview: state.guestProPreview,
  };
}

function isBeaconActive() {
  return getEffectiveGameState().lastBeaconDate === getLocalDateIso();
}

function isProActive() {
  return Boolean(getEffectiveGameState().founderProPreview);
}

function isIslandUnlocked(island) {
  if (island.isPro) return isProActive();
  return (getEffectiveGameState().totalStars || 0) >= island.starsRequired;
}

function isStageUnlocked(stage) {
  const island = ISLANDS.find((i) => i.id === stage.islandId);
  if (!island || !isIslandUnlocked(island)) return false;
  const idx = STAGES.filter((s) => s.islandId === island.id).findIndex((s) => s.id === stage.id);
  if (idx <= 0) return true;
  const prev = STAGES.filter((s) => s.islandId === island.id)[idx - 1];
  const gs = getEffectiveGameState();
  return (gs.stageStars?.[prev.id] || 0) >= 1;
}

function isThemeUnlocked(theme) {
  if (!theme.unlockField) return true;
  if (isProActive() && theme.proIncluded) return true;
  return Boolean(getEffectiveGameState()[theme.unlockField]);
}

function calculateStreak(profile) {
  const today = getLocalDateIso();
  const yesterday = getLocalDateIso(-1);
  if (!profile) return { streakDays: 1, lastActiveDate: today };
  if (profile.lastActiveDate === today) {
    return { streakDays: Math.max(1, Number(profile.streakDays) || 1), lastActiveDate: today };
  }
  if (profile.lastActiveDate === yesterday) {
    return { streakDays: (Number(profile.streakDays) || 0) + 1, lastActiveDate: today };
  }
  return { streakDays: 1, lastActiveDate: today };
}

function buildProfileUpdateFields(profile, xpGain, extra = {}) {
  const prevXp = Number(profile?.xp) || 0;
  const clampedGain = Math.max(0, Math.min(500, Math.round(xpGain)));
  const nextXp = Math.min(10000000, prevXp + clampedGain);
  const nextLevel = Math.min(500, Math.max(Number(profile?.level) || 1, Math.floor(nextXp / XP_PER_LEVEL) + 1));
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
  const rawName = (user.displayName || user.email?.split('@')[0] || 'Explorer').trim();
  return {
    ownerId: user.uid,
    displayName: rawName.slice(0, 80) || 'Explorer',
    currency: state.currency || 'MYR',
    xp: 50,
    level: 1,
    streakDays: 1,
    lastActiveDate: getLocalDateIso(),
    completedLessonsCount: 0,
    questsCompletedCount: 0,
    monthlyBudgetTarget: 2500,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildInitialGameState(user) {
  return {
    ownerId: user.uid,
    ...createDefaultGameState(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function buildQuestDocPayload(ownerId, template) {
  return {
    ownerId,
    questKind: template.questKind || 'savings_goal',
    title: template.title.slice(0, 100),
    summary: template.summary.slice(0, 300),
    lessonBody: (template.lessonBody || '').slice(0, 3000),
    quizQuestion: '',
    quizOptionA: '',
    quizOptionB: '',
    quizOptionC: '',
    quizCorrectIndex: -1,
    targetAmount: Number(template.targetAmount) || 0,
    currentAmount: 0,
    xpReward: Math.max(10, Math.min(1000, Math.round(Number(template.xpReward) || 120))),
    difficulty: template.difficulty || 'starter',
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

async function ensureUserSeeded(user) {
  if (!user) return;
  if (state.seedingPromise) return state.seedingPromise;

  state.seedingPromise = (async () => {
    const profileRef = doc(db, 'profiles', user.uid);
    const gsRef = doc(db, 'gameStates', user.uid);

    let pSnap;
    let gSnap;
    try {
      [pSnap, gSnap] = await Promise.all([getDoc(profileRef), getDoc(gsRef)]);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `profiles/${user.uid}`);
    }

    if (pSnap.exists() && gSnap.exists()) return;

    const batch = writeBatch(db);
    if (!pSnap.exists()) {
      batch.set(profileRef, buildInitialProfile(user));
      for (const sq of STARTER_QUESTS) {
        batch.set(doc(db, 'quests', `${user.uid}_${sq.id}`), buildQuestDocPayload(user.uid, sq));
      }
    }
    if (!gSnap.exists()) {
      batch.set(gsRef, buildInitialGameState(user));
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `gameStates/${user.uid}`);
    }
  })().finally(() => {
    state.seedingPromise = null;
  });

  return state.seedingPromise;
}

async function ensureSignedIn() {
  if (auth.currentUser) {
    if (!state.profile || !state.gameState) {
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
        'Pop-up sign-in was blocked in this frame or domain. Open SunRise in a dedicated browser tab to sign in with Google.',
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
      // Ignore cleanup issues
    }
  }
  unsubs = [];
}

function attachUserListeners(user) {
  clearSubscriptions();

  unsubs.push(
    onSnapshot(
      doc(db, 'profiles', user.uid),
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

  unsubs.push(
    onSnapshot(
      doc(db, 'gameStates', user.uid),
      (snap) => {
        if (snap.exists()) {
          state.gameState = { id: snap.id, ...snap.data() };
        }
        render();
      },
      (err) => handleFirestoreError(err, OperationType.GET, `gameStates/${user.uid}`)
    )
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'monetizationVotes', user.uid),
      (snap) => {
        state.monetizationVote = snap.exists() ? { id: snap.id, ...snap.data() } : null;
        if (state.activeTab === 'airship') render();
      },
      (err) => handleFirestoreError(err, OperationType.GET, `monetizationVotes/${user.uid}`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'wallets'), where('ownerId', '==', user.uid)),
      (snap) => {
        state.wallets = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => a.name.localeCompare(b.name));
        render();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'wallets')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'transactions'), where('ownerId', '==', user.uid)),
      (snap) => {
        state.transactions = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => {
            const c = (b.occurredOn || '').localeCompare(a.occurredOn || '');
            if (c !== 0) return c;
            return (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0);
          });
        render();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'quests'), where('ownerId', '==', user.uid)),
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

function closeArena() {
  if (state.activeGameCleanup) {
    state.activeGameCleanup();
    state.activeGameCleanup = null;
  }
  arenaModal.hidden = true;
  arenaStageMount.innerHTML = '';
}

function openStageArena(stage) {
  if (!isStageUnlocked(stage)) {
    audio.playError();
    const island = ISLANDS.find((i) => i.id === stage.islandId);
    if (island?.isPro) {
      showAlert('Pro Island Preview Locked', 'Open the SunRise Pass tab and toggle Founder Pro Preview ON to play Zenith Spire!');
    } else {
      showAlert('Stage Locked', 'Earn more Stars on earlier stages to unlock the bridge to this challenge.');
    }
    return;
  }

  arenaStageBadge.textContent = `${stage.label} · ${stage.difficulty}`;
  arenaStageTitle.textContent = stage.title;
  arenaStageBrief.textContent = stage.brief;
  arenaModal.hidden = false;

  if (state.activeGameCleanup) state.activeGameCleanup();

  state.activeGameCleanup = launchMiniGame(
    arenaStageMount,
    stage,
    {
      beaconActive: isBeaconActive(),
      sound: audio,
      currencySymbol: getCurrencySymbol(),
    },
    {
      onClose: closeArena,
      onComplete: async (result) => {
        await saveStageResult(result);
        closeArena();
      },
    }
  );
}

async function saveStageResult(result) {
  const user = await ensureSignedIn();
  if (!user) return;
  const profile = state.profile || { level: 1, xp: 50, streakDays: 1, lastActiveDate: getLocalDateIso() };
  const gs = state.gameState || createDefaultGameState();

  const nextStarsMap = {};
  let totalStars = 0;
  let completedStagesCount = 0;
  for (const id of STAGE_IDS) {
    const prev = Number(gs.stageStars?.[id]) || 0;
    const val = id === result.stageId ? Math.max(prev, Math.min(3, Math.round(result.stars))) : prev;
    nextStarsMap[id] = val;
    totalStars += val;
    if (val >= 1) completedStagesCount += 1;
  }

  const nextCoins = Math.min(10000000, Math.round((Number(gs.sunCoins) || 0) + result.finalCoins));
  const batch = writeBatch(db);
  batch.update(doc(db, 'gameStates', user.uid), {
    sunCoins: nextCoins,
    totalStars,
    completedStagesCount,
    stageStars: nextStarsMap,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'profiles', user.uid), buildProfileUpdateFields(profile, result.xpReward));

  try {
    await batch.commit();
    audio.playUnlock();
    showToast(`+${result.finalCoins} Sun Coins saved!`, result.xpReward);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gameStates/${user.uid}`);
  }
}

function renderTopbarState() {
  const profile = getEffectiveProfile();
  const gs = getEffectiveGameState();
  const rank = getRankForLevel(profile.level || 1);
  const beaconLit = isBeaconActive();

  document.body.dataset.theme = gs.activeTheme || 'golden_dawn';
  hudLevel.textContent = `Lv. ${profile.level || 1}`;
  hudLevel.title = rank.title;
  hudStars.textContent = String(gs.totalStars || 0);
  hudCoins.textContent = String(gs.sunCoins || 0);
  hudBeaconPill.classList.toggle('is-lit', beaconLit);
  hudBeaconText.textContent = beaconLit ? '1.5× + Shield' : 'Beacon Dim';
  btnMute.textContent = audio.isMuted() ? '🔇 Muted' : '🔊 Sound';
  currencySelect.value = state.currency;

  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tab === state.activeTab);
  });

  if (state.user) {
    const initial = (profile.displayName || 'S').charAt(0).toUpperCase();
    authControls.innerHTML = `
      <div class="user-chip">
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
      <button type="button" id="btn-signin" class="btn btn-primary btn-sm">
        Sign in with Google
      </button>
    `;
    document.getElementById('btn-signin').addEventListener('click', () => ensureSignedIn());
  }
}

function renderWorldMap() {
  const gs = getEffectiveGameState();
  const sanctTier = getSanctuaryTier(gs.totalStars || 0);
  const selectedStage = STAGE_MAP[state.selectedStageId] || STAGES[0];
  const selectedIsland = ISLANDS.find((i) => i.id === selectedStage.islandId) || ISLANDS[0];
  const selUnlocked = isStageUnlocked(selectedStage);
  const selStars = Number(gs.stageStars?.[selectedStage.id]) || 0;
  const beaconLit = isBeaconActive();

  const starPips = (count) =>
    [1, 2, 3].map((n) => `<span class="${n <= count ? 'is-lit' : ''}">★</span>`).join('');

  return `
    <section class="hero-header">
      <div>
        <h1 id="page-heading">Dawn Valley Overworld</h1>
        <p class="hero-subtitle">
          Play through 4 islands from cashflow sorting to compounding strategy. Keep real wallet records in Vault House to ignite your 1.5× Dawn Beacon!
        </p>
      </div>
      <div class="hero-actions">
        ${
          isProActive()
            ? `<span class="badge badge-emerald">★ SunRise Pass Preview Active</span>`
            : `<button type="button" id="btn-world-goto-pass" class="btn btn-secondary btn-sm">
                Explore SunRise Pass Lab
              </button>`
        }
        <button type="button" id="btn-world-goto-vault" class="btn btn-solar btn-sm">
          Open Vault House
        </button>
      </div>
    </section>

    <section class="world-stage-grid">
      <div class="world-map-frame">
        <svg class="world-svg" viewBox="0 0 1000 540" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Illustrated Overworld Adventure Map of Dawn Valley">
          <!-- Ocean Waves -->
          <path class="map-wave" d="M40 160 Q85 150 130 160 T220 160" />
          <path class="map-wave is-delay" d="M310 470 Q355 460 400 470 T490 470" />
          <path class="map-wave" d="M770 485 Q820 475 870 485 T960 485" />
          <path class="map-wave is-delay" d="M80 485 Q125 475 170 485 T260 485" />

          <!-- Bridges between islands -->
          <path d="M265 375 Q340 315 395 278" fill="none" stroke="${
            isIslandUnlocked(ISLANDS[1]) ? 'var(--map-bridge-on)' : 'var(--map-bridge-off)'
          }" stroke-width="7" stroke-dasharray="${isIslandUnlocked(ISLANDS[1]) ? '0' : '10 9'}" stroke-linecap="round" />
          <path d="M510 285 Q585 335 645 385" fill="none" stroke="${
            isIslandUnlocked(ISLANDS[2]) ? 'var(--map-bridge-on)' : 'var(--map-bridge-off)'
          }" stroke-width="7" stroke-dasharray="${isIslandUnlocked(ISLANDS[2]) ? '0' : '10 9'}" stroke-linecap="round" />
          <path d="M750 375 Q805 315 835 262" fill="none" stroke="${
            isIslandUnlocked(ISLANDS[3]) ? 'var(--map-bridge-on)' : 'var(--map-bridge-off)'
          }" stroke-width="7" stroke-dasharray="${isIslandUnlocked(ISLANDS[3]) ? '0' : '10 9'}" stroke-linecap="round" />
          <path d="M540 155 Q580 135 605 128" fill="none" stroke="${
            isProActive() ? '#eab308' : 'var(--map-bridge-off)'
          }" stroke-width="5" stroke-dasharray="${isProActive() ? '0' : '6 8'}" />

          <!-- Home Sanctuary Island + Vault House -->
          <g transform="translate(105, 165)" class="vault-building" id="svg-sanctuary-node">
            <ellipse cx="0" cy="25" rx="92" ry="52" class="island-shape" />
            <!-- Sanctuary Roof Tier -->
            <rect x="-32" y="-12" width="64" height="34" rx="5" fill="#fffaf0" stroke="#9a7b4f" stroke-width="2" />
            <polygon points="-40,-10 0,-38 40,-10" fill="${
              gs.totalStars >= 12 ? '#eab308' : gs.totalStars >= 7 ? '#ea8c1e' : gs.totalStars >= 3 ? '#c2410c' : '#856444'
            }" />
            <rect x="-8" y="4" width="16" height="18" rx="3" fill="#1b2432" />
            ${
              beaconLit
                ? `<circle cx="0" cy="-42" r="11" fill="#f59e0b" opacity="0.9" /><circle cx="0" cy="-42" r="19" fill="#fbbf24" opacity="0.28" />`
                : `<circle cx="0" cy="-42" r="5" fill="#94a3b8" />`
            }
            <!-- Built Landmarks -->
            ${
              gs.landmarks?.windmill
                ? `<g transform="translate(-56, -2)">
                    <rect x="-5" y="0" width="10" height="24" fill="#d6c2a2" stroke="#785a32" stroke-width="1.5" />
                    <g class="windmill-blades">
                      <rect x="-2" y="-20" width="4" height="40" fill="#ea8c1e" />
                      <rect x="-20" y="-2" width="40" height="4" fill="#ea8c1e" />
                    </g>
                    <circle cx="0" cy="0" r="3" fill="#1b2432" />
                  </g>`
                : ''
            }
            ${
              gs.landmarks?.lighthouse
                ? `<g transform="translate(56, -8)">
                    <polygon points="0,-6 52,-22 52,10" fill="#fde68a" class="lighthouse-beam" />
                    <polygon points="-7,28 -4,-6 4,-6 7,28" fill="#f8fafc" stroke="#1b2432" stroke-width="1.5" />
                    <rect x="-6" y="-12" width="12" height="6" fill="#d95738" />
                  </g>`
                : ''
            }
            ${
              gs.landmarks?.forge
                ? `<g transform="translate(-26, 28)">
                    <rect x="-12" y="-6" width="24" height="14" rx="3" fill="#475569" />
                    <circle cx="0" cy="0" r="5" fill="#f97316" class="forge-glow" />
                  </g>`
                : ''
            }
            ${
              gs.landmarks?.observatory
                ? `<g transform="translate(26, -32)">
                    <path d="M-12,8 A12,12 0 0,1 12,8 Z" fill="#1e855e" stroke="#fde68a" stroke-width="1.5" />
                    <rect x="-12" y="8" width="24" height="8" fill="#f8fafc" />
                  </g>`
                : ''
            }
            <rect x="-78" y="42" width="156" height="30" rx="8" class="map-label-box" />
            <text x="0" y="56" text-anchor="middle" class="map-label-text">Vault House</text>
            <text x="0" y="68" text-anchor="middle" class="map-sub-text">${escapeHtml(sanctTier.name)}</text>
          </g>

          <!-- Merchant Airship (Monetization Lab) -->
          <g transform="translate(365, 86)" class="map-airship" id="svg-airship-node">
            <ellipse cx="0" cy="0" rx="44" ry="20" fill="#ea8c1e" stroke="#1b2432" stroke-width="2" />
            <path d="M-24 -16 Q0 0 24 -16" fill="none" stroke="#fef3c7" stroke-width="3" />
            <rect x="-14" y="20" width="28" height="12" rx="3" fill="#fffaf0" stroke="#1b2432" stroke-width="1.5" />
            <rect x="-56" y="36" width="112" height="22" rx="6" class="map-label-box" />
            <text x="0" y="51" text-anchor="middle" class="map-sub-text">Merchant Airship</text>
          </g>

          <!-- Playable Islands -->
          ${ISLANDS.map((island) => {
            const unlocked = isIslandUnlocked(island);
            return `
              <g class="island-group ${unlocked ? '' : 'is-locked'}">
                <ellipse cx="${island.cx}" cy="${island.cy}" rx="${island.isPro ? 76 : 92}" ry="${
              island.isPro ? 44 : 58
            }" class="island-shape" />
                <ellipse cx="${island.cx}" cy="${island.cy - 6}" rx="${island.isPro ? 62 : 76}" ry="${
              island.isPro ? 30 : 40
            }" fill="${island.accent}" opacity="0.2" />
                <rect x="${island.cx - 82}" y="${island.cy + (island.isPro ? 30 : 42)}" width="164" height="32" rx="8" class="map-label-box" />
                <text x="${island.cx}" y="${island.cy + (island.isPro ? 45 : 57)}" text-anchor="middle" class="map-label-text">${escapeHtml(
              island.name
            )}</text>
                <text x="${island.cx}" y="${island.cy + (island.isPro ? 57 : 69)}" text-anchor="middle" class="map-sub-text">${
              island.isPro
                ? unlocked
                  ? 'Pro Sandbox Unlocked'
                  : 'SunRise Pass Preview'
                : unlocked
                ? escapeHtml(island.genre)
                : `Unlock at ${island.starsRequired} ★`
            }</text>
              </g>
            `;
          }).join('')}

          <!-- Stage Nodes -->
          ${STAGES.map((st) => {
            const unlocked = isStageUnlocked(st);
            const stars = Number(gs.stageStars?.[st.id]) || 0;
            const cls = [
              'stage-node',
              state.selectedStageId === st.id ? 'is-selected' : '',
              stars >= 1 ? 'is-cleared' : '',
              unlocked ? '' : 'is-locked',
            ]
              .filter(Boolean)
              .join(' ');
            return `
              <g class="${cls}" data-stage-id="${st.id}" id="map-node-${st.id}">
                <circle class="node-ring" cx="${st.mapX}" cy="${st.mapY}" r="18" />
                <text x="${st.mapX}" y="${st.mapY + 4}" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700" fill="#1b2432">${
              unlocked ? escapeHtml(st.label) : '🔒'
            }</text>
                <text x="${st.mapX}" y="${st.mapY - 22}" text-anchor="middle" font-size="11" fill="#eab308">${
              stars > 0 ? '★'.repeat(stars) : ''
            }</text>
              </g>
            `;
          }).join('')}
        </svg>
      </div>

      <aside class="world-inspector">
        <article class="card">
          <div class="card-header" style="margin-bottom: 6px;">
            <span class="badge badge-amber">${escapeHtml(selectedStage.label)} · ${escapeHtml(selectedStage.difficulty)}</span>
            <span class="star-row">${starPips(selStars)}</span>
          </div>
          <h2 class="card-title" style="margin-bottom: 6px;">${escapeHtml(selectedStage.title)}</h2>
          <p class="card-kicker" style="margin-bottom: 8px;">${escapeHtml(selectedIsland.name)} · ${escapeHtml(selectedIsland.concept)}</p>
          <p class="metric-sub" style="margin-bottom: 12px;">${escapeHtml(selectedStage.brief)}</p>

          <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 14px;">
            <span class="badge badge-amber">☀ ${Math.round(selectedStage.baseCoins * (beaconLit ? 1.5 : 1))} Coins</span>
            <span class="badge badge-emerald">+${selectedStage.xpReward} XP</span>
            ${beaconLit ? `<span class="badge badge-teal">Shield Ready</span>` : ''}
          </div>

          <button type="button" id="btn-launch-stage" class="btn btn-solar" style="width: 100%;" ${
            selUnlocked ? '' : 'disabled'
          }>
            ${
              selUnlocked
                ? `Play ${escapeHtml(selectedStage.title)} →`
                : selectedIsland.isPro
                ? 'Enable Pro Preview to Play'
                : `Locked (${selectedIsland.starsRequired} ★ / Prev Stage)`
            }
          </button>
        </article>

        <article class="card">
          <p class="card-kicker">Dawn Sanctuary Status</p>
          <h3 class="card-title" style="margin-bottom: 4px;">${escapeHtml(sanctTier.name)}</h3>
          <p class="metric-sub" style="margin-bottom: 10px;">${escapeHtml(sanctTier.desc)}</p>
          <div class="progress-track" style="margin-bottom: 10px;">
            <div class="progress-fill" style="width: ${Math.min(100, Math.round(((gs.totalStars || 0) / 12) * 100))}%"></div>
          </div>
          <div class="tx-meta">${gs.totalStars || 0} / 12 Core Stars toward Golden Citadel</div>
        </article>

        <article class="card">
          <p class="card-kicker">Dawn Beacon Bridge</p>
          <p class="metric-sub" style="margin-bottom: 10px;">
            ${
              beaconLit
                ? 'Your Beacon is burning bright today! Mini-games grant 1.5× Sun Coins + 1 Free Protective Shield.'
                : 'Log any real transaction or savings transfer in Vault House today to light your 1.5× Sun Coin boost and Shield!'
            }
          </p>
          <button type="button" id="btn-inspector-vault" class="btn btn-secondary btn-sm" style="width: 100%;">
            ${beaconLit ? 'View Vault House' : 'Light Beacon in Vault House →'}
          </button>
        </article>
      </aside>
    </section>
  `;
}

function renderVaultHouse() {
  const today = getLocalDateIso();
  const totalBalance = state.wallets.reduce((sum, w) => sum + (Number(w.balance) || 0), 0);
  const walletCap = isProActive() ? Infinity : 5;
  const atFreeCap = !isProActive() && state.wallets.length >= walletCap;

  let needTotal = 0;
  let wantTotal = 0;
  let futureTotal = 0;
  for (const tx of state.transactions) {
    if (tx.txType === 'income') continue;
    const amt = Number(tx.amount) || 0;
    if (tx.mindfulTag === 'need') needTotal += amt;
    else if (tx.mindfulTag === 'want') wantTotal += amt;
    else if (tx.mindfulTag === 'future') futureTotal += amt;
  }
  const cSum = needTotal + wantTotal + futureTotal;
  const needPct = cSum > 0 ? Math.round((needTotal / cSum) * 100) : 50;
  const wantPct = cSum > 0 ? Math.round((wantTotal / cSum) * 100) : 30;
  const futurePct = cSum > 0 ? Math.max(0, 100 - needPct - wantPct) : 20;

  const filteredTx = state.transactions.filter((tx) => {
    if (state.ledgerFilters.walletId !== 'all' && tx.walletId !== state.ledgerFilters.walletId) return false;
    if (state.ledgerFilters.txType !== 'all' && tx.txType !== state.ledgerFilters.txType) return false;
    if (state.ledgerFilters.search.trim()) {
      const q = state.ledgerFilters.search.trim().toLowerCase();
      if (!`${tx.note} ${tx.category} ${tx.walletName}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const realQuests = state.quests.filter((q) => q.questKind !== 'knowledge_lesson');
  const walletOptions = state.wallets.length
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
        <h1 id="page-heading">Vault House (Real Wallets &amp; Ledger)</h1>
        <p class="hero-subtitle">
          Keep your real finances cleanly separated from Sun Coins. Every real entry today lights your Dawn Beacon for 1.5× mini-game rewards!
        </p>
      </div>
      <div class="hero-actions">
        <span class="badge ${isBeaconActive() ? 'badge-emerald' : 'badge-amber'}">
          ${isBeaconActive() ? '🔥 Dawn Beacon Active Today' : 'Log a record to ignite Beacon'}
        </span>
        <button type="button" id="btn-seed-wallets" class="btn btn-secondary btn-sm">
          Seed 3 Starter Wallets
        </button>
      </div>
    </section>

    <section class="metrics-grid">
      <article class="card">
        <p class="card-kicker">Total Net Balance</p>
        <div class="metric-amount">${escapeHtml(formatMoney(totalBalance))}</div>
        <p class="metric-sub">${state.wallets.length} / ${isProActive() ? 'Unlimited' : '5 Free'} Wallets</p>
      </article>
      <article class="card">
        <p class="card-kicker">50 / 30 / 20 Compass</p>
        <div class="compass-bar">
          <div class="compass-seg-need" style="width: ${needPct}%"></div>
          <div class="compass-seg-want" style="width: ${wantPct}%"></div>
          <div class="compass-seg-future" style="width: ${futurePct}%"></div>
        </div>
        <p class="metric-sub">Need ${needPct}% · Want ${wantPct}% · Future ${futurePct}%</p>
      </article>
      <article class="card">
        <p class="card-kicker">Dawn Progression</p>
        <div class="metric-amount">Lv. ${getEffectiveProfile().level || 1}</div>
        <p class="metric-sub">${getEffectiveProfile().streakDays || 0}-day streak · ${getEffectiveProfile().xp || 0} total XP</p>
      </article>
    </section>

    <section class="wallets-grid">
      ${
        state.wallets.length
          ? state.wallets
              .map(
                (w) => `
              <article class="wallet-card tone-${escapeHtml(w.accentTone || 'amber')}">
                <h3 class="wallet-name">${escapeHtml(w.name)}</h3>
                <span class="badge badge-neutral">${escapeHtml(
                  WALLET_TYPES.find((t) => t.value === w.walletType)?.label || w.walletType
                )}</span>
                <div class="wallet-balance">${escapeHtml(formatMoney(w.balance))}</div>
                <div class="wallet-actions">
                  <button type="button" class="btn btn-secondary btn-sm btn-adjust-wallet" data-wallet-id="${escapeHtml(w.id)}">Set Balance</button>
                  <button type="button" class="btn btn-danger-ghost btn-sm btn-delete-wallet" data-wallet-id="${escapeHtml(w.id)}">Remove</button>
                </div>
              </article>`
              )
              .join('')
          : `<div class="empty-state" style="grid-column: 1 / -1;">
              <h3>No Real Wallets Yet</h3>
              <p>Create your first bank, e-wallet, or savings vault—or add the 3 starter wallets.</p>
            </div>`
      }
    </section>

    <section class="two-col-grid">
      <div style="display: flex; flex-direction: column; gap: 16px;">
        <article class="card">
          <div class="card-header">
            <h2 class="card-title">Ledger History</h2>
            <span class="badge badge-neutral">${filteredTx.length} entries</span>
          </div>
          <div class="form-grid" style="margin-bottom: 12px;">
            <input id="filter-tx-search" class="input" type="search" placeholder="Search notes..." value="${escapeHtml(state.ledgerFilters.search)}" />
            <select id="filter-tx-wallet" class="select">
              <option value="all">All Wallets</option>
              ${state.wallets
                .map(
                  (w) => `<option value="${escapeHtml(w.id)}" ${state.ledgerFilters.walletId === w.id ? 'selected' : ''}>${escapeHtml(w.name)}</option>`
                )
                .join('')}
            </select>
          </div>
          <div class="tx-list">
            ${
              filteredTx.length
                ? filteredTx
                    .map((tx) => {
                      const sign = tx.txType === 'income' ? '+' : '-';
                      const cls = tx.txType === 'income' ? 'is-income' : tx.txType === 'transfer_save' ? 'is-save' : 'is-expense';
                      return `
                        <div class="tx-row">
                          <div>
                            <div class="tx-title">
                              <span>${escapeHtml(tx.note)}</span>
                              <span class="badge badge-teal">${escapeHtml(tx.mindfulTag)}</span>
                            </div>
                            <div class="tx-meta">${escapeHtml(tx.occurredOn)} · ${escapeHtml(tx.walletName)} · ${escapeHtml(tx.category)}</div>
                          </div>
                          <span class="badge badge-amber">+${tx.xpEarned || 0} XP</span>
                          <div class="tx-amount ${cls}">${sign}${escapeHtml(formatMoney(tx.amount))}</div>
                          <button type="button" class="btn btn-danger-ghost btn-sm btn-delete-tx" data-tx-id="${escapeHtml(tx.id)}">Undo</button>
                        </div>`;
                    })
                    .join('')
                : `<div class="empty-state"><p>No matching records yet.</p></div>`
            }
          </div>
        </article>

        ${
          realQuests.length
            ? `<article class="card">
                <h2 class="card-title" style="margin-bottom: 12px;">Real Savings Goals &amp; Habit Quests</h2>
                <div class="tx-list">
                  ${realQuests
                    .map((q) => {
                      const done = q.status === 'completed';
                      const pct = q.targetAmount > 0 ? Math.min(100, Math.round((q.currentAmount / q.targetAmount) * 100)) : done ? 100 : 0;
                      return `
                        <div class="card" style="padding: 12px 14px;">
                          <div class="card-header" style="margin-bottom: 4px;">
                            <strong>${escapeHtml(q.title)}</strong>
                            <span class="badge ${done ? 'badge-emerald' : 'badge-amber'}">${done ? 'Done' : `+${q.xpReward} XP`}</span>
                          </div>
                          <p class="tx-meta" style="margin: 0 0 8px;">${escapeHtml(q.summary)}</p>
                          ${
                            q.questKind === 'savings_goal'
                              ? `<div class="progress-track" style="margin-bottom: 6px;"><div class="progress-fill is-emerald" style="width: ${pct}%"></div></div>
                                 <div class="tx-meta" style="margin-bottom: 8px;">${escapeHtml(formatMoney(q.currentAmount))} / ${escapeHtml(formatMoney(q.targetAmount))}</div>`
                              : ''
                          }
                          ${
                            !done && q.questKind === 'savings_goal'
                              ? `<form class="form-fund-quest" data-quest-id="${escapeHtml(q.id)}" style="display: flex; gap: 6px; flex-wrap: wrap;">
                                  <select name="walletId" class="select" style="flex: 1 1 120px;">${walletOptions}</select>
                                  <input name="amount" class="input input-mono" type="number" min="1" value="50" style="width: 90px;" required />
                                  <button type="submit" class="btn btn-emerald btn-sm">Fund (+35 XP)</button>
                                </form>`
                              : !done
                              ? `<button type="button" class="btn btn-solar btn-sm btn-complete-habit" data-quest-id="${escapeHtml(q.id)}">Complete Quest</button>`
                              : ''
                          }
                        </div>`;
                    })
                    .join('')}
                </div>
              </article>`
            : ''
        }
      </div>

      <div style="display: flex; flex-direction: column; gap: 16px;">
        <article class="card">
          <h2 class="card-title" style="margin-bottom: 10px;">Log Transaction (Lights Beacon!)</h2>
          <form id="form-vault-tx" class="form-grid">
            <div class="form-field">
              <label for="vtx-type">Type</label>
              <select id="vtx-type" class="select" name="txType">
                <option value="expense">Expense (+25 XP)</option>
                <option value="income">Income (+20 XP)</option>
                <option value="transfer_save">Savings (+40 XP)</option>
              </select>
            </div>
            <div class="form-field">
              <label for="vtx-amount">Amount</label>
              <input id="vtx-amount" class="input input-mono" name="amount" type="number" min="0.01" step="0.01" required />
            </div>
            <div class="form-field">
              <label for="vtx-wallet">Wallet</label>
              <select id="vtx-wallet" class="select" name="walletId" ${state.wallets.length ? '' : 'disabled'}>${walletOptions}</select>
            </div>
            <div class="form-field">
              <label for="vtx-category">Category</label>
              <select id="vtx-category" class="select" name="category">
                ${CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label for="vtx-tag">Mindful Tag</label>
              <select id="vtx-tag" class="select" name="mindfulTag">
                <option value="need">Need</option>
                <option value="want">Want</option>
                <option value="future">Future</option>
                <option value="income">Income</option>
              </select>
            </div>
            <div class="form-field">
              <label for="vtx-date">Date</label>
              <input id="vtx-date" class="input input-mono" name="occurredOn" type="date" value="${today}" required />
            </div>
            <div class="form-field is-full">
              <label for="vtx-note">Note</label>
              <input id="vtx-note" class="input" name="note" type="text" maxlength="160" placeholder="Lunch, salary, groceries, or vault transfer" required />
            </div>
            <div class="form-field is-full">
              <button type="submit" id="btn-submit-vault-tx" class="btn btn-solar" ${state.wallets.length === 0 && state.user ? 'disabled' : ''}>
                Save Record &amp; Ignite Beacon
              </button>
            </div>
          </form>
        </article>

        <article class="card">
          <div class="card-header" style="margin-bottom: 10px;">
            <h2 class="card-title">New Wallet</h2>
            ${atFreeCap ? `<span class="badge badge-amber">Free Limit (5/5)</span>` : ''}
          </div>
          ${
            atFreeCap
              ? `<div class="coach-note">
                  <strong>Free Explorer Cap Reached (5 Wallets)</strong>
                  <span>Try toggling <strong>SunRise Pass Pro Preview</strong> in the Merchant Airship tab to unlock unlimited wallets!</span>
                </div>`
              : `<form id="form-new-wallet" class="form-grid">
                  <div class="form-field is-full">
                    <label for="nw-name">Wallet Name</label>
                    <input id="nw-name" class="input" name="name" type="text" maxlength="60" placeholder="e.g. Travel Vault" required />
                  </div>
                  <div class="form-field">
                    <label for="nw-type">Type</label>
                    <select id="nw-type" class="select" name="walletType">
                      ${WALLET_TYPES.map((t) => `<option value="${t.value}">${escapeHtml(t.label)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="form-field">
                    <label for="nw-bal">Opening Balance</label>
                    <input id="nw-bal" class="input input-mono" name="balance" type="number" step="0.01" value="0" required />
                  </div>
                  <div class="form-field is-full">
                    <label for="nw-tone">Color Accent</label>
                    <select id="nw-tone" class="select" name="accentTone">
                      ${ACCENT_TONES.map((t) => `<option value="${t.value}">${escapeHtml(t.label)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="form-field is-full">
                    <button type="submit" id="btn-create-wallet" class="btn btn-primary">Create Wallet</button>
                  </div>
                </form>`
          }
        </article>
      </div>
    </section>
  `;
}

function renderSanctuaryShop() {
  const gs = getEffectiveGameState();
  return `
    <section class="hero-header">
      <div>
        <h1 id="page-heading">Sanctuary Builder &amp; Theme Shop</h1>
        <p class="hero-subtitle">
          Spend earned Sun Coins on animated landmarks for your Vault House island and cosmetic world map themes. Zero pay-to-win advantages!
        </p>
      </div>
      <span class="badge badge-amber" style="font-size: 0.9rem; padding: 6px 12px;">☀ ${gs.sunCoins || 0} Sun Coins</span>
    </section>

    <h2 class="card-title" style="margin-bottom: 12px;">Animated Sanctuary Landmarks</h2>
    <section class="cards-grid-auto" style="margin-bottom: 26px;">
      ${LANDMARKS.map((lm) => {
        const built = Boolean(gs.landmarks?.[lm.id]);
        const canAfford = (gs.sunCoins || 0) >= lm.cost;
        return `
          <article class="card">
            <div class="card-header" style="margin-bottom: 6px;">
              <span class="badge ${built ? 'badge-emerald' : 'badge-neutral'}">${built ? 'Built on Map' : escapeHtml(lm.badge)}</span>
              <span class="badge badge-amber">☀ ${lm.cost}</span>
            </div>
            <h3 class="card-title">${escapeHtml(lm.name)}</h3>
            <p class="metric-sub" style="margin: 6px 0 14px;">${escapeHtml(lm.desc)}</p>
            <button type="button" class="btn ${built ? 'btn-secondary' : 'btn-solar'} btn-sm btn-buy-landmark" data-id="${lm.id}" ${
          built || (!canAfford && state.user) ? 'disabled' : ''
        } style="width: 100%;">
              ${built ? '✓ Active on Sanctuary Island' : canAfford ? `Construct (${lm.cost} Coins)` : `Need ${lm.cost - (gs.sunCoins || 0)} more Coins`}
            </button>
          </article>`;
      }).join('')}
    </section>

    <h2 class="card-title" style="margin-bottom: 12px;">World Map Cosmetic Themes</h2>
    <section class="cards-grid-auto">
      ${MAP_THEMES.map((t) => {
        const unlocked = isThemeUnlocked(t);
        const active = gs.activeTheme === t.id;
        return `
          <article class="card">
            <div class="card-header" style="margin-bottom: 4px;">
              <h3 class="card-title">${escapeHtml(t.name)}</h3>
              <span class="badge ${active ? 'badge-emerald' : unlocked ? 'badge-teal' : 'badge-amber'}">
                ${active ? 'Active' : unlocked ? 'Unlocked' : `☀ ${t.cost} or Pro`}
              </span>
            </div>
            <div class="swatch-row">
              ${t.swatch.map((hex) => `<span class="swatch-dot" style="background: ${hex}"></span>`).join('')}
            </div>
            <p class="metric-sub" style="margin-bottom: 14px;">${escapeHtml(t.desc)}</p>
            <button type="button" class="btn ${active ? 'btn-secondary' : unlocked ? 'btn-primary' : 'btn-solar'} btn-sm btn-theme-action" data-theme-id="${t.id}" ${
          active ? 'disabled' : ''
        } style="width: 100%;">
              ${active ? 'Equipped' : unlocked ? 'Equip Theme' : `Unlock with ${t.cost} Coins`}
            </button>
          </article>`;
      }).join('')}
    </section>
  `;
}

function renderCodex() {
  const gs = getEffectiveGameState();
  const unlockedCount = CODEX_CARDS.filter((c) => (gs.stageStars?.[c.unlockStageId] || 0) >= 1).length;
  return `
    <section class="hero-header">
      <div>
        <h1 id="page-heading">Financial Codex Cards</h1>
        <p class="hero-subtitle">
          No textbook walls — every 30-second cheat sheet below unlocks automatically as you beat mini-game stages across Dawn Valley.
        </p>
      </div>
      <span class="badge badge-teal" style="font-size: 0.88rem;">${unlockedCount} / ${CODEX_CARDS.length} Unlocked</span>
    </section>

    <section class="cards-grid-auto">
      ${CODEX_CARDS.map((card) => {
        const unlocked = (gs.stageStars?.[card.unlockStageId] || 0) >= 1;
        const stage = STAGE_MAP[card.unlockStageId];
        return `
          <article class="card codex-card ${unlocked ? '' : 'is-locked'}">
            <div class="card-header" style="margin-bottom: 4px;">
              <span class="badge ${unlocked ? 'badge-emerald' : 'badge-neutral'}">
                ${unlocked ? 'Unlocked' : `Clear ${stage ? stage.label : card.unlockStageId}`}
              </span>
              <span class="tx-meta">${escapeHtml(card.island)}</span>
            </div>
            <h3 class="card-title">${unlocked ? escapeHtml(card.title) : 'Locked Concept'}</h3>
            ${
              unlocked
                ? `<div class="codex-rule">${escapeHtml(card.rule)}</div>
                   <p class="metric-sub">${escapeHtml(card.insight)}</p>`
                : `<p class="metric-sub" style="margin-top: 8px;">Beat <strong>${escapeHtml(stage?.title || card.unlockStageId)}</strong> on ${escapeHtml(card.island)} to unlock this quick cheat-sheet.</p>`
            }
          </article>`;
      }).join('')}
    </section>
  `;
}

function renderAirshipLab() {
  const proOn = isProActive();
  const vote = state.monetizationVote || {
    favoriteTier: 'sunrise_pass_monthly',
    topProFeature: 'pro_life_simulators',
    fairMonthlyPrice: 'rm15_usd4',
    feedbackNote: '',
  };

  return `
    <section class="hero-header">
      <div>
        <h1 id="page-heading">Merchant Airship · Monetization Lab</h1>
        <p class="hero-subtitle">
          Test SunRise's Free Forever vs. Pro boundaries live without real payments, and record your feedback on what feels worth paying for.
        </p>
      </div>
    </section>

    <section class="founder-banner">
      <div>
        <strong style="font-size: 1rem;">Founder Preview Toggle: ${proOn ? 'SunRise Pass PRO Active' : 'Free Explorer Mode'}</strong>
        <p class="metric-sub" style="margin-top: 2px;">
          Flip this switch to test unlocking <strong>Pro Island 5 (Zenith Spire)</strong>, all <strong>World Map Themes</strong>, and <strong>Unlimited Wallets</strong> live.
        </p>
      </div>
      <button type="button" id="btn-toggle-pro-preview" class="btn ${proOn ? 'btn-emerald' : 'btn-primary'}">
        ${proOn ? 'Switch Back to Free Explorer' : 'Enable SunRise Pass Pro Preview →'}
      </button>
    </section>

    <section class="tiers-grid">
      ${MONETIZATION_TIERS.map(
        (t) => `
          <article class="card tier-card ${t.id === 'pro' ? 'is-featured' : ''}">
            <div class="card-header" style="margin-bottom: 4px;">
              <h2 class="card-title">${escapeHtml(t.name)}</h2>
              ${t.badge ? `<span class="badge badge-amber">${escapeHtml(t.badge)}</span>` : ''}
            </div>
            <div class="tier-price">${escapeHtml(t.price)}</div>
            <p class="card-kicker" style="margin-bottom: 10px;">${escapeHtml(t.sub)}</p>
            <ul class="tier-list">
              ${t.perks.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}
            </ul>
          </article>`
      ).join('')}
    </section>

    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Player Feature &amp; Pricing Vote</h2>
        ${state.monetizationVote ? `<span class="badge badge-emerald">Saved!</span>` : `<span class="badge badge-neutral">Monetization Research</span>`}
      </div>
      <form id="form-monetization-vote" class="form-grid">
        <div class="form-field">
          <label for="poll-tier">Preferred Business Model</label>
          <select id="poll-tier" class="select" name="favoriteTier">
            ${POLL_OPTIONS.favoriteTier
              .map((o) => `<option value="${o.value}" ${vote.favoriteTier === o.value ? 'selected' : ''}>${escapeHtml(o.label)}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-field">
          <label for="poll-feature">Most Valuable Paid Feature</label>
          <select id="poll-feature" class="select" name="topProFeature">
            ${POLL_OPTIONS.topProFeature
              .map((o) => `<option value="${o.value}" ${vote.topProFeature === o.value ? 'selected' : ''}>${escapeHtml(o.label)}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-field">
          <label for="poll-price">Fair Monthly Price</label>
          <select id="poll-price" class="select" name="fairMonthlyPrice">
            ${POLL_OPTIONS.fairMonthlyPrice
              .map((o) => `<option value="${o.value}" ${vote.fairMonthlyPrice === o.value ? 'selected' : ''}>${escapeHtml(o.label)}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-field">
          <label for="poll-note">Optional Note (max 280 chars)</label>
          <input id="poll-note" class="input" name="feedbackNote" type="text" maxlength="280" placeholder="Any feature you'd happily pay for?" value="${escapeHtml(vote.feedbackNote || '')}" />
        </div>
        <div class="form-field is-full">
          <button type="submit" id="btn-submit-poll" class="btn btn-solar">
            Save Monetization Vote
          </button>
        </div>
      </form>
    </section>
  `;
}

async function seedStarterWalletsAction() {
  const user = await ensureSignedIn();
  if (!user) return;
  const profile = state.profile || { level: 1, xp: 50, streakDays: 1, lastActiveDate: getLocalDateIso() };
  const gs = state.gameState || createDefaultGameState();
  const batch = writeBatch(db);
  for (const tpl of STARTER_WALLETS) {
    batch.set(doc(collection(db, 'wallets')), {
      ownerId: user.uid,
      ...tpl,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  batch.update(doc(db, 'profiles', user.uid), buildProfileUpdateFields(profile, 30));
  batch.update(doc(db, 'gameStates', user.uid), {
    lastBeaconDate: getLocalDateIso(),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    audio.playUnlock();
    showToast('Starter wallets added & Dawn Beacon lit!', 30);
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
  const mindfulTag = String(data.get('mindfulTag') || 'need');
  const occurredOn = String(data.get('occurredOn') || getLocalDateIso());
  const note = String(data.get('note') || '').trim().slice(0, 160);
  const wallet = state.wallets.find((w) => w.id === walletId);
  if (!wallet || !(amount > 0) || !note) {
    showAlert('Missing Information', 'Choose a wallet, enter a positive amount, and add a short note.');
    return;
  }

  const xpEarned = txType === 'transfer_save' ? 40 : txType === 'expense' ? 25 : 20;
  const delta = txType === 'income' ? amount : -amount;
  const profile = state.profile || { level: 1, xp: 50, streakDays: 1, lastActiveDate: getLocalDateIso() };

  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'transactions')), {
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
    balance: Number(wallet.balance || 0) + delta,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'profiles', user.uid), buildProfileUpdateFields(profile, xpEarned));
  batch.update(doc(db, 'gameStates', user.uid), {
    lastBeaconDate: getLocalDateIso(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    form.reset();
    audio.playCoin();
    showToast(`Recorded "${note}" · Dawn Beacon Lit (1.5× + Shield)!`, xpEarned);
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
    const rev = tx.txType === 'income' ? -(Number(tx.amount) || 0) : Number(tx.amount) || 0;
    const batch = writeBatch(db);
    batch.delete(doc(db, 'transactions', tx.id));
    batch.update(doc(db, 'wallets', wallet.id), {
      balance: Number(wallet.balance || 0) + rev,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      showToast('Transaction undone & balance restored');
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
  const wallet = state.wallets.find((w) => w.id === String(data.get('walletId') || ''));
  const quest = state.quests.find((q) => q.id === questId);
  const amount = Number(data.get('amount'));
  if (!wallet || !quest || !(amount > 0)) return;

  const nextCurrent = Math.min(1000000000, Number(quest.currentAmount || 0) + amount);
  const nowDone = Number(quest.targetAmount) > 0 && nextCurrent >= Number(quest.targetAmount);
  const xpEarned = 35 + (nowDone && quest.status !== 'completed' ? Number(quest.xpReward || 0) : 0);
  const profile = state.profile || { level: 1, xp: 50, streakDays: 1, lastActiveDate: getLocalDateIso() };

  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'transactions')), {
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
    status: nowDone ? 'completed' : 'active',
    updatedAt: serverTimestamp(),
  });
  batch.update(
    doc(db, 'profiles', user.uid),
    buildProfileUpdateFields(profile, xpEarned, {
      questsCompletedCount: Number(profile.questsCompletedCount || 0) + (nowDone && quest.status !== 'completed' ? 1 : 0),
    })
  );
  batch.update(doc(db, 'gameStates', user.uid), {
    lastBeaconDate: getLocalDateIso(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    audio.playVictory();
    showToast(nowDone ? `Quest "${quest.title}" completed!` : `Funded "${quest.title}" · Beacon Lit!`, xpEarned);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `quests/${quest.id}`);
  }
}

function wireWorldEvents() {
  document.querySelectorAll('.stage-node').forEach((node) => {
    node.addEventListener('click', () => {
      state.selectedStageId = node.dataset.stageId;
      audio.playCoin();
      render();
    });
  });

  document.getElementById('svg-sanctuary-node')?.addEventListener('click', () => {
    state.activeTab = 'vault';
    render();
  });
  document.getElementById('svg-airship-node')?.addEventListener('click', () => {
    state.activeTab = 'airship';
    render();
  });
  document.getElementById('btn-world-goto-vault')?.addEventListener('click', () => {
    state.activeTab = 'vault';
    render();
  });
  document.getElementById('btn-inspector-vault')?.addEventListener('click', () => {
    state.activeTab = 'vault';
    render();
  });
  document.getElementById('btn-world-goto-pass')?.addEventListener('click', () => {
    state.activeTab = 'airship';
    render();
  });
  document.getElementById('btn-launch-stage')?.addEventListener('click', () => {
    const stage = STAGE_MAP[state.selectedStageId];
    if (stage) openStageArena(stage);
  });
}

function wireVaultEvents() {
  document.getElementById('btn-seed-wallets')?.addEventListener('click', seedStarterWalletsAction);

  const vt = document.getElementById('vtx-type');
  const vtag = document.getElementById('vtx-tag');
  vt?.addEventListener('change', () => {
    if (vt.value === 'income') vtag.value = 'income';
    else if (vt.value === 'transfer_save') vtag.value = 'future';
    else if (vtag.value === 'income') vtag.value = 'need';
  });

  document.getElementById('form-vault-tx')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await recordTransactionAction(e.currentTarget);
  });

  document.getElementById('form-new-wallet')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = await ensureSignedIn();
    if (!user) return;
    const data = new FormData(e.currentTarget);
    const name = String(data.get('name') || '').trim().slice(0, 60);
    if (!name) return;
    const profile = state.profile || { level: 1, xp: 50, streakDays: 1, lastActiveDate: getLocalDateIso() };
    const batch = writeBatch(db);
    batch.set(doc(collection(db, 'wallets')), {
      ownerId: user.uid,
      name,
      walletType: String(data.get('walletType') || 'bank'),
      balance: Number(data.get('balance')) || 0,
      accentTone: String(data.get('accentTone') || 'amber'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'profiles', user.uid), buildProfileUpdateFields(profile, 20));
    try {
      await batch.commit();
      e.currentTarget.reset();
      audio.playCoin();
      showToast(`Wallet "${name}" created`, 20);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'wallets');
    }
  });

  document.querySelectorAll('.btn-adjust-wallet').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const user = await ensureSignedIn();
      if (!user) return;
      const wallet = state.wallets.find((w) => w.id === btn.dataset.walletId);
      if (!wallet) return;
      const str = window.prompt(`Updated balance for ${wallet.name}:`, String(wallet.balance));
      if (str === null || Number.isNaN(Number(str))) return;
      const batch = writeBatch(db);
      batch.update(doc(db, 'wallets', wallet.id), {
        balance: Number(str),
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
        showToast(`Removed "${wallet.name}"`);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `wallets/${wallet.id}`);
      }
    });
  });

  document.querySelectorAll('.btn-delete-tx').forEach((btn) => {
    btn.addEventListener('click', () => deleteTransactionAction(btn.dataset.txId));
  });

  document.querySelectorAll('.form-fund-quest').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      await fundSavingsQuestAction(form.dataset.questId, form);
    });
  });

  document.querySelectorAll('.btn-complete-habit').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const user = await ensureSignedIn();
      if (!user) return;
      const q = state.quests.find((x) => x.id === btn.dataset.questId);
      if (!q || q.status === 'completed') return;
      const profile = state.profile || { level: 1, xp: 50, streakDays: 1, lastActiveDate: getLocalDateIso() };
      const batch = writeBatch(db);
      batch.update(doc(db, 'quests', q.id), { status: 'completed', updatedAt: serverTimestamp() });
      batch.update(
        doc(db, 'profiles', user.uid),
        buildProfileUpdateFields(profile, q.xpReward || 100, {
          questsCompletedCount: Number(profile.questsCompletedCount || 0) + 1,
        })
      );
      batch.update(doc(db, 'gameStates', user.uid), {
        lastBeaconDate: getLocalDateIso(),
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
        audio.playVictory();
        showToast(`Cleared "${q.title}" · Beacon Lit!`, q.xpReward || 100);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `quests/${q.id}`);
      }
    });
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
}

function wireSanctuaryEvents() {
  document.querySelectorAll('.btn-buy-landmark').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const user = await ensureSignedIn();
      if (!user) return;
      const lm = LANDMARKS.find((x) => x.id === btn.dataset.id);
      const gs = state.gameState;
      if (!lm || !gs || gs.landmarks?.[lm.id] || (gs.sunCoins || 0) < lm.cost) return;

      const batch = writeBatch(db);
      batch.update(doc(db, 'gameStates', user.uid), {
        sunCoins: (gs.sunCoins || 0) - lm.cost,
        landmarks: { ...gs.landmarks, [lm.id]: true },
        updatedAt: serverTimestamp(),
      });
      try {
        await batch.commit();
        audio.playUnlock();
        showToast(`Built ${lm.name} on your Sanctuary Island!`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `gameStates/${user.uid}`);
      }
    });
  });

  document.querySelectorAll('.btn-theme-action').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const theme = MAP_THEMES.find((t) => t.id === btn.dataset.themeId);
      if (!theme) return;
      const user = await ensureSignedIn();
      if (!user) return;
      const gs = state.gameState;
      if (!gs) return;

      const alreadyUnlocked = isThemeUnlocked(theme);
      if (!alreadyUnlocked && (gs.sunCoins || 0) < theme.cost) {
        audio.playError();
        showAlert('Need More Sun Coins', `Play mini-games to earn ${theme.cost - (gs.sunCoins || 0)} more Sun Coins, or toggle SunRise Pass Pro Preview!`);
        return;
      }

      const updateObj = {
        activeTheme: theme.id,
        updatedAt: serverTimestamp(),
      };
      if (!alreadyUnlocked && theme.unlockField) {
        updateObj.sunCoins = (gs.sunCoins || 0) - theme.cost;
        updateObj[theme.unlockField] = true;
      }

      const batch = writeBatch(db);
      batch.update(doc(db, 'gameStates', user.uid), updateObj);
      try {
        await batch.commit();
        audio.playUnlock();
        showToast(`${theme.name} theme equipped!`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `gameStates/${user.uid}`);
      }
    });
  });
}

function wireAirshipEvents() {
  document.getElementById('btn-toggle-pro-preview')?.addEventListener('click', async () => {
    const nextVal = !isProActive();
    audio.playUnlock();
    if (!auth.currentUser) {
      state.guestProPreview = nextVal;
      render();
      showToast(nextVal ? 'Pro Preview ON (Guest Mode)' : 'Free Explorer Mode');
      return;
    }
    const batch = writeBatch(db);
    batch.update(doc(db, 'gameStates', auth.currentUser.uid), {
      founderProPreview: nextVal,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      showToast(nextVal ? 'SunRise Pass Pro Preview Unlocked!' : 'Switched to Free Explorer Mode');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `gameStates/${auth.currentUser.uid}`);
    }
  });

  document.getElementById('form-monetization-vote')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = await ensureSignedIn();
    if (!user) return;
    const data = new FormData(e.currentTarget);
    const voteRef = doc(db, 'monetizationVotes', user.uid);
    const payload = {
      ownerId: user.uid,
      favoriteTier: String(data.get('favoriteTier') || 'sunrise_pass_monthly'),
      topProFeature: String(data.get('topProFeature') || 'pro_life_simulators'),
      fairMonthlyPrice: String(data.get('fairMonthlyPrice') || 'rm15_usd4'),
      feedbackNote: String(data.get('feedbackNote') || '').trim().slice(0, 280),
      updatedAt: serverTimestamp(),
    };
    const batch = writeBatch(db);
    if (state.monetizationVote) {
      batch.update(voteRef, payload);
    } else {
      batch.set(voteRef, { ...payload, createdAt: serverTimestamp() });
    }
    try {
      await batch.commit();
      audio.playCoin();
      showToast('Monetization feedback saved — thank you!');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `monetizationVotes/${user.uid}`);
    }
  });
}

function render() {
  renderTopbarState();
  if (state.activeTab === 'world') {
    mainContent.innerHTML = renderWorldMap();
    wireWorldEvents();
  } else if (state.activeTab === 'vault') {
    mainContent.innerHTML = renderVaultHouse();
    wireVaultEvents();
  } else if (state.activeTab === 'sanctuary') {
    mainContent.innerHTML = renderSanctuaryShop();
    wireSanctuaryEvents();
  } else if (state.activeTab === 'codex') {
    mainContent.innerHTML = renderCodex();
  } else if (state.activeTab === 'airship') {
    mainContent.innerHTML = renderAirshipLab();
    wireAirshipEvents();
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
  state.activeTab = 'world';
  render();
});

document.getElementById('btn-dismiss-alert')?.addEventListener('click', hideAlert);
document.getElementById('btn-close-arena')?.addEventListener('click', closeArena);
document.getElementById('arena-backdrop')?.addEventListener('click', closeArena);
btnMute?.addEventListener('click', () => {
  audio.toggleMute();
  renderTopbarState();
});

currencySelect.addEventListener('change', async (e) => {
  state.currency = e.target.value;
  render();
  if (auth.currentUser) {
    const batch = writeBatch(db);
    batch.update(doc(db, 'profiles', auth.currentUser.uid), {
      currency: state.currency,
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
      showToast(`Currency updated to ${state.currency}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `profiles/${auth.currentUser.uid}`);
    }
  }
});

if (!normalizeLoopbackHostname()) {
  if (isEmbeddedPreview()) {
    showAlert(
      'Preview Window Notice',
      'Open SunRise in a dedicated browser tab for the smoothest Google Sign-In experience.',
      true
    );
  }

  onAuthStateChanged(auth, async (user) => {
    state.user = user;
    clearSubscriptions();
    if (!user) {
      state.profile = null;
      state.gameState = null;
      state.monetizationVote = null;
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
      showAlert('Sync Issue', err instanceof Error ? err.message : 'Unable to sync game state.');
    }
    render();
  });

  render();
}
