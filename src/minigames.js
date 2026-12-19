// Playable mini-game engines for SunRise v2:
// 1. Conveyor (Sunlit Market)
// 2. Storm Shelter Survival (Storm Coast)
// 3. Debt Hydra RPG (Ember Cavern)
// 4. Compound Archipelago (Horizon Harbor)
// 5. Life-Stage & FIRE Horizon Sandbox (Pro Island 5: Zenith Spire)

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderResultCard(containerEl, stage, result, context, callbacks, onReplay) {
  const { stars, score, baseCoins, xpReward, headline, insight, statsRows } = result;
  const multiplier = context.beaconActive ? 1.5 : 1;
  const finalCoins = Math.round(baseCoins * multiplier);
  const won = stars >= 1;

  if (won) context.sound.playVictory();
  else context.sound.playError();

  const starsHtml = [1, 2, 3]
    .map((n) => `<span class="result-star ${n <= stars ? 'is-lit' : ''}">★</span>`)
    .join('');

  containerEl.innerHTML = `
    <div class="mg-result-card">
      <div class="result-stars" aria-label="${stars} out of 3 stars">${starsHtml}</div>
      <h3 class="mg-result-title">${esc(headline)}</h3>
      <p class="mg-result-insight">${esc(insight)}</p>

      <div class="mg-result-stats">
        ${statsRows
          .map(
            (r) => `
          <div class="mg-stat-box">
            <span class="mg-stat-label">${esc(r.label)}</span>
            <strong class="mg-stat-val">${esc(r.value)}</strong>
          </div>`
          )
          .join('')}
      </div>

      ${
        won
          ? `<div class="mg-rewards-strip">
              <span class="badge badge-amber">+${finalCoins} Sun Coins ${
              context.beaconActive ? '(1.5x Dawn Beacon!)' : ''
            }</span>
              <span class="badge badge-emerald">+${xpReward} XP</span>
              ${
                stage.codexId
                  ? `<span class="badge badge-teal">Codex Card Unlocked!</span>`
                  : ''
              }
            </div>`
          : `<div class="mg-rewards-strip">
              <span class="badge badge-neutral">Score: ${score} · Earn at least 1 ★ to claim Sun Coins</span>
            </div>`
      }

      <div class="mg-result-actions">
        <button type="button" id="mg-btn-replay" class="btn btn-secondary">
          Play Again
        </button>
        ${
          won
            ? `<button type="button" id="mg-btn-save-exit" class="btn btn-solar">
                Save Rewards &amp; Return to Map
              </button>`
            : `<button type="button" id="mg-btn-exit" class="btn btn-primary">
                Return to Map
              </button>`
        }
      </div>
    </div>
  `;

  containerEl.querySelector('#mg-btn-replay')?.addEventListener('click', () => {
    onReplay();
  });
  containerEl.querySelector('#mg-btn-save-exit')?.addEventListener('click', () => {
    callbacks.onComplete({
      stageId: stage.id,
      stars,
      score,
      baseCoins,
      finalCoins,
      xpReward,
      summaryText: headline,
    });
  });
  containerEl.querySelector('#mg-btn-exit')?.addEventListener('click', () => {
    callbacks.onClose();
  });
}

// ============================================================================
// ENGINE 1: CASHFLOW CONVEYOR (Island 1: Sunlit Market)
// ============================================================================
function mountConveyorGame(containerEl, stage, context, callbacks) {
  const cfg = stage.config;
  let cleaned = false;
  let rafId = 0;
  let shieldCount = context.beaconActive ? 1 : 0;
  let hearts = 3;
  let score = 0;
  let combo = 0;
  let maxCombo = 0;
  let correctCount = 0;
  let processed = 0;
  let spawned = 0;
  let needSorted = 0;
  let wantSorted = 0;
  let futureSorted = 0;
  let leechDrainTimer = 0;
  let nextLeechIn = cfg.leeches ? 4.5 : 9999;

  const NEED_POOL = ['Groceries', 'Rent Share', 'Transit Pass', 'Clinic Visit', 'Utilities'];
  const WANT_POOL = ['Iced Boba', 'Sneakers', 'Arcade Night', 'Cafe Latte'];
  const FUTURE_POOL = ['Emergency Gold', 'Index Seed', 'Debt Strike', 'Vault Deposit'];
  const TRAP_POOL = ['70% OFF Flash!', 'Zero-Down BNPL', 'Impulse Mystery Box'];
  const LEECH_POOL = ['Unused Gym -10/s', 'Ghost Stream -8/s', 'Auto-Trial -12/s'];

  const items = [];
  const leeches = [];
  const particles = [];
  const popups = [];

  containerEl.innerHTML = `
    <div class="mg-arena">
      <div class="mg-hud-bar">
        <div class="mg-hud-group">
          <span class="badge badge-amber" id="conv-score">Score: 0</span>
          <span class="badge badge-teal" id="conv-combo">Combo x1</span>
          <span class="badge badge-neutral" id="conv-left">Left: ${cfg.totalItems}</span>
        </div>
        <div class="mg-hud-group">
          ${
            shieldCount > 0
              ? `<span class="badge badge-emerald" id="conv-shield">Beacon Shield: 1</span>`
              : `<span class="badge badge-neutral" id="conv-shield" hidden></span>`
          }
          <span class="badge badge-coral" id="conv-hearts">Hearts: ♥♥♥</span>
        </div>
      </div>

      <div class="mg-canvas-wrap">
        <canvas id="conv-canvas" width="760" height="360"></canvas>
      </div>

      <div class="conv-controls">
        <button type="button" class="btn-bucket tone-need" id="conv-btn-need" data-lane="need">
          <strong>[1] NEED</strong><span>50% Essentials</span>
        </button>
        <button type="button" class="btn-bucket tone-want" id="conv-btn-want" data-lane="want">
          <strong>[2] WANT</strong><span>30% Lifestyle</span>
        </button>
        <button type="button" class="btn-bucket tone-future" id="conv-btn-future" data-lane="future">
          <strong>[3] FUTURE</strong><span>20% Wealth</span>
        </button>
        <button type="button" class="btn-bucket tone-trap" id="conv-btn-skip" data-lane="trap">
          <strong>[4] REJECT TRAP</strong><span>Skip Flash Sales</span>
        </button>
      </div>
      <p class="mg-hint">
        Keyboard: press <strong>1, 2, 3, 4</strong> or tap the buttons to sort the glowing front item.
        ${cfg.leeches ? ' Click any <strong>Subscription Leech</strong> on the top rail to zap it!' : ''}
      </p>
    </div>
  `;

  const canvas = containerEl.querySelector('#conv-canvas');
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = 760 * dpr;
  canvas.height = 360 * dpr;
  ctx.scale(dpr, dpr);

  const elScore = containerEl.querySelector('#conv-score');
  const elCombo = containerEl.querySelector('#conv-combo');
  const elLeft = containerEl.querySelector('#conv-left');
  const elShield = containerEl.querySelector('#conv-shield');
  const elHearts = containerEl.querySelector('#conv-hearts');

  function updateHud() {
    elScore.textContent = `Score: ${Math.max(0, score)}`;
    elCombo.textContent = `Combo x${Math.max(1, combo)}`;
    elLeft.textContent = `Left: ${Math.max(0, cfg.totalItems - processed)}`;
    elHearts.textContent = `Hearts: ${'♥'.repeat(Math.max(0, hearts))}${'♡'.repeat(
      Math.max(0, 3 - hearts)
    )}`;
    if (shieldCount > 0) {
      elShield.hidden = false;
      elShield.textContent = `Beacon Shield: ${shieldCount}`;
    } else {
      elShield.hidden = true;
    }
  }

  function addPopup(x, y, text, color) {
    popups.push({ x, y, text, color, life: 1.0 });
  }

  function addParticles(x, y, color) {
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI * 2 * i) / 10;
      const spd = 60 + Math.random() * 80;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color,
        life: 0.55,
      });
    }
  }

  function spawnItem() {
    if (spawned >= cfg.totalItems) return;
    spawned += 1;
    const roll = Math.random();
    let kind = 'need';
    let pool = NEED_POOL;
    if (cfg.traps && roll > 0.82) {
      kind = 'trap';
      pool = TRAP_POOL;
    } else if (roll > 0.6) {
      kind = 'future';
      pool = FUTURE_POOL;
    } else if (roll > 0.36) {
      kind = 'want';
      pool = WANT_POOL;
    }
    const label = pool[Math.floor(Math.random() * pool.length)];
    items.push({
      id: spawned,
      kind,
      label,
      x: 44,
      y: 205 + (Math.random() * 14 - 7),
      w: 122,
      h: 54,
    });
  }

  function takeMistake(x, y, msg) {
    if (shieldCount > 0) {
      shieldCount -= 1;
      context.sound.playShield();
      addPopup(x, y - 16, 'SHIELDED!', '#1e855e');
      addParticles(x, y, '#1e855e');
      updateHud();
      return;
    }
    combo = 0;
    hearts -= 1;
    score = Math.max(0, score - 15);
    context.sound.playHit();
    addPopup(x, y - 16, msg, '#d95738');
    addParticles(x, y, '#d95738');
    updateHud();
    if (hearts <= 0) {
      finishGame(false);
    }
  }

  function sortFrontItem(chosenLane) {
    if (cleaned || items.length === 0) return;
    const item = items.shift();
    processed += 1;

    if (item.kind === chosenLane) {
      combo += 1;
      maxCombo = Math.max(maxCombo, combo);
      correctCount += 1;
      const pts = 25 + Math.min(25, combo * 4);
      score += pts;
      if (chosenLane === 'need') needSorted += 1;
      else if (chosenLane === 'want') wantSorted += 1;
      else if (chosenLane === 'future') futureSorted += 1;

      if (combo >= 3) context.sound.playCombo(combo);
      else context.sound.playCoin();

      addPopup(item.x + 50, item.y - 14, `+${pts}`, '#1e855e');
      addParticles(item.x + 55, item.y, '#ea8c1e');
    } else {
      const expected = item.kind === 'trap' ? 'TRAP — SKIP!' : `Was ${item.kind.toUpperCase()}!`;
      takeMistake(item.x + 50, item.y, expected);
    }

    updateHud();
    if (!cleaned && processed >= cfg.totalItems && items.length === 0) {
      finishGame(true);
    }
  }

  function finishGame(completedAll) {
    if (cleaned) return;
    cleaned = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('keydown', onKey);

    const accuracy = processed > 0 ? Math.round((correctCount / cfg.totalItems) * 100) : 0;
    let stars = 0;
    if (completedAll && accuracy >= 82 && hearts >= 2) stars = 3;
    else if (completedAll && accuracy >= 60) stars = 2;
    else if (correctCount >= Math.ceil(cfg.totalItems * 0.45)) stars = 1;

    const baseCoins = stars === 0 ? 0 : Math.round(stage.baseCoins * (0.55 + stars * 0.22));
    const xpReward = stars === 0 ? 15 : stage.xpReward;

    renderResultCard(
      containerEl,
      stage,
      {
        stars,
        score,
        baseCoins,
        xpReward,
        headline: stars > 0 ? `${stage.title} Cleared!` : 'Rent Day Crunch!',
        insight:
          stars === 3
            ? 'Sharp cashflow instincts! You separated Needs, Wants, and Future seeds cleanly while rejecting traps.'
            : stars > 0
            ? 'Good run! Watch for flash-sale traps and subscription leeches to push for 3 ★.'
            : 'Too many mistimed sorts drained your cash buffer before Rent Day. Keep Wants moderate and reject impulse traps.',
        statsRows: [
          { label: 'Accuracy', value: `${accuracy}%` },
          { label: 'Max Combo', value: `x${maxCombo}` },
          { label: 'Need / Want / Future', value: `${needSorted} / ${wantSorted} / ${futureSorted}` },
        ],
      },
      context,
      callbacks,
      () => mountConveyorGame(containerEl, stage, context, callbacks)
    );
  }

  function onKey(e) {
    if (e.key === '1') sortFrontItem('need');
    else if (e.key === '2') sortFrontItem('want');
    else if (e.key === '3') sortFrontItem('future');
    else if (e.key === '4' || e.key === ' ') {
      e.preventDefault();
      sortFrontItem('trap');
    }
  }

  window.addEventListener('keydown', onKey);
  containerEl.querySelectorAll('.btn-bucket').forEach((btn) => {
    btn.addEventListener('click', () => sortFrontItem(btn.dataset.lane));
  });

  canvas.addEventListener('click', (e) => {
    if (!cfg.leeches || leeches.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * 760;
    const cy = ((e.clientY - rect.top) / rect.height) * 360;
    for (let i = leeches.length - 1; i >= 0; i--) {
      const l = leeches[i];
      if (cx >= l.x - 10 && cx <= l.x + 150 && cy >= l.y - 10 && cy <= l.y + 44) {
        leeches.splice(i, 1);
        score += 35;
        context.sound.playCoin();
        addPopup(l.x + 65, l.y + 10, 'ZAPPED! +35', '#238299');
        addParticles(l.x + 65, l.y + 16, '#238299');
        updateHud();
        break;
      }
    }
  });

  let lastTs = performance.now();
  let spawnTimer = 0.4;
  let beltOffset = 0;

  spawnItem();
  updateHud();

  function tick(now) {
    if (cleaned) return;
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;

    spawnTimer -= dt;
    if (spawnTimer <= 0 && spawned < cfg.totalItems) {
      spawnItem();
      spawnTimer = cfg.spawnMs / 1000;
    }

    if (cfg.leeches) {
      nextLeechIn -= dt;
      if (nextLeechIn <= 0 && leeches.length < 2 && spawned < cfg.totalItems) {
        leeches.push({
          label: LEECH_POOL[Math.floor(Math.random() * LEECH_POOL.length)],
          x: 160 + leeches.length * 220,
          y: 34,
        });
        nextLeechIn = 5.5;
      }
      if (leeches.length > 0) {
        leechDrainTimer += dt;
        if (leechDrainTimer >= 1.2) {
          leechDrainTimer = 0;
          score = Math.max(0, score - leeches.length * 6);
          addPopup(240, 88, `-${leeches.length * 6} Leech Drain`, '#d95738');
          updateHud();
        }
      }
    }

    beltOffset = (beltOffset + cfg.fallSpeed * dt) % 44;

    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.x += cfg.fallSpeed * dt;
      if (it.x > 630) {
        items.splice(i, 1);
        processed += 1;
        if (it.kind === 'trap') {
          score += 15;
          context.sound.playCoin();
          addPopup(610, 190, 'DODGED! +15', '#1e855e');
        } else {
          takeMistake(610, 190, 'MISSED!');
        }
        updateHud();
        if (!cleaned && processed >= cfg.totalItems && items.length === 0) {
          finishGame(true);
          return;
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = popups.length - 1; i >= 0; i--) {
      const p = popups[i];
      p.y -= 36 * dt;
      p.life -= dt;
      if (p.life <= 0) popups.splice(i, 1);
    }

    // Draw Canvas
    ctx.clearRect(0, 0, 760, 360);
    ctx.fillStyle = '#fcf6eb';
    ctx.fillRect(0, 0, 760, 360);

    // Top Subscription Rail
    ctx.fillStyle = '#efe5d3';
    ctx.fillRect(24, 18, 712, 62);
    ctx.strokeStyle = '#dfd0b8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(24, 18, 712, 62);
    ctx.fillStyle = '#736452';
    ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      cfg.leeches
        ? 'RECURRING BILL RAIL — CLICK SUBSCRIPTION LEECHES TO ZAP THEM!'
        : 'MARKET AWNING — SORT FRONT HIGHLIGHTED TOKEN BEFORE IT HITS THE GATE',
      38,
      34
    );

    // Leeches
    for (const l of leeches) {
      ctx.fillStyle = '#d95738';
      ctx.beginPath();
      ctx.roundRect(l.x, l.y, 150, 36, 10);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`⚡ ${l.label}`, l.x + 10, l.y + 22);
    }

    // Conveyor Belt Track
    ctx.fillStyle = '#332920';
    ctx.beginPath();
    ctx.roundRect(24, 158, 636, 128, 16);
    ctx.fill();
    ctx.fillStyle = '#473a2f';
    ctx.fillRect(36, 174, 612, 96);

    ctx.strokeStyle = '#6b5847';
    ctx.lineWidth = 3;
    for (let x = 40 + beltOffset; x < 640; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, 178);
      ctx.lineTo(x, 266);
      ctx.stroke();
    }

    // Sorting Gate on Right
    ctx.fillStyle = '#e7dac2';
    ctx.beginPath();
    ctx.roundRect(666, 140, 72, 164, 12);
    ctx.fill();
    ctx.fillStyle = '#635342';
    ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('GATE', 684, 226);

    // Items on Belt (draw back-to-front so items[0] highlights cleanly)
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      const isFront = i === 0;
      const bg =
        it.kind === 'need'
          ? '#238299'
          : it.kind === 'want'
          ? '#d95738'
          : it.kind === 'future'
          ? '#1e855e'
          : '#b45309';

      ctx.save();
      if (isFront) {
        ctx.shadowColor = 'rgba(234, 140, 30, 0.55)';
        ctx.shadowBlur = 14;
      }
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(it.x, it.y - 26, it.w, it.h, 12);
      ctx.fill();

      if (isFront) {
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.restore();

      ctx.fillStyle = '#fff';
      ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(it.label, it.x + 10, it.y + 4);
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(
        it.kind === 'trap' ? 'IMPULSE TRAP!' : isFront ? 'SORT NOW' : 'QUEUED',
        it.x + 10,
        it.y - 10
      );
    }

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life * 1.8);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const pop of popups) {
      ctx.globalAlpha = Math.max(0, pop.life);
      ctx.fillStyle = pop.color;
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;

    rafId = requestAnimationFrame(tick);
  }

  rafId = requestAnimationFrame(tick);

  return () => {
    cleaned = true;
    cancelAnimationFrame(rafId);
    window.removeEventListener('keydown', onKey);
  };
}

// ============================================================================
// ENGINE 2: STORM SHELTER SURVIVAL (Island 2: Storm Coast)
// ============================================================================
function mountStormShelterGame(containerEl, stage, context, callbacks) {
  const cfg = stage.config;
  let season = 1;
  let sandbags = 120;
  let orchards = 100;
  let sharkDebt = 0;
  let shield = context.beaconActive ? 1 : 0;
  let stormsBlocked = 0;
  let scamsStopped = 0;
  let walletBuffer = cfg.payday;
  let logMsg = 'Season 1 Payday arrived! Allocate between liquid Sandbags (2% safe) and high-yield Orchards (12% growth, -25% penalty if chopped early).';
  let pendingStorm = null;
  let pendingScam = null;
  let scamTimerId = 0;
  let scamSecondsLeft = 0;

  const STORMS = [
    { name: 'Flat Scooter Tire', cost: Math.round(95 * cfg.stormSeverity) },
    { name: 'Sudden Clinic Bill', cost: Math.round(145 * cfg.stormSeverity) },
    { name: 'Roof Monsoon Leak', cost: Math.round(190 * cfg.stormSeverity) },
    { name: 'Paycheck Delay', cost: Math.round(170 * cfg.stormSeverity) },
  ];

  const SCAMS = [
    {
      prompt: 'URGENT POP-UP: "Guaranteed 45% weekly crypto return — transfer within 60 seconds!"',
      isScam: true,
    },
    {
      prompt: 'SMS ALERT: "Your bank account will close today unless you log in via bit.ly/verify-now"',
      isScam: true,
    },
    {
      prompt: 'MONTHLY STATEMENT: "Official utility bill matches your normal metered usage."',
      isScam: false,
    },
  ];

  function clearScamTimer() {
    if (scamTimerId) {
      clearInterval(scamTimerId);
      scamTimerId = 0;
    }
  }

  function finish() {
    clearScamTimer();
    const netWorth = Math.round(sandbags + orchards + walletBuffer - sharkDebt);
    let stars = 0;
    if (sharkDebt === 0 && netWorth >= cfg.seasons * 155) stars = 3;
    else if (sharkDebt <= 120 && netWorth >= cfg.seasons * 105) stars = 2;
    else if (netWorth > 0) stars = 1;

    const baseCoins = stars === 0 ? 0 : Math.round(stage.baseCoins * (0.55 + stars * 0.22));
    renderResultCard(
      containerEl,
      stage,
      {
        stars,
        score: Math.max(0, netWorth),
        baseCoins,
        xpReward: stars === 0 ? 20 : stage.xpReward,
        headline: stars > 0 ? 'Coastal Shelter Stood Strong!' : 'Overwhelmed by 24% Debt!',
        insight:
          sharkDebt === 0
            ? 'Keeping liquid Sandbags prevented panic-chopping your compounding Orchards or borrowing from the 24% APR Loan Shark.'
            : 'Because liquid Sandbags ran dry during storms, high-interest 24% APR debt compounded against you. Aim for 3–6 seasons of Sandbags!',
        statsRows: [
          { label: 'Ending Net Worth', value: `${netWorth}` },
          { label: 'Storms Blocked Cleanly', value: `${stormsBlocked}` },
          { label: 'Remaining Shark Debt', value: `${sharkDebt}` },
        ],
      },
      context,
      callbacks,
      () => mountStormShelterGame(containerEl, stage, context, callbacks)
    );
  }

  function allocate(target, amount) {
    if (pendingStorm || pendingScam) return;
    const amt = Math.min(walletBuffer, amount);
    if (amt <= 0) return;
    walletBuffer -= amt;
    if (target === 'sandbags') sandbags += amt;
    else orchards += amt;
    context.sound.playCoin();
    render();
  }

  function payDebt(amount) {
    if (pendingStorm || pendingScam || sharkDebt <= 0) return;
    const amt = Math.min(walletBuffer, sharkDebt, amount);
    if (amt <= 0) return;
    walletBuffer -= amt;
    sharkDebt -= amt;
    context.sound.playShield();
    logMsg = `Paid ${amt} off your 24% APR Loan Shark debt!`;
    render();
  }

  function advanceSeason() {
    if (pendingStorm || pendingScam) return;
    // Grow assets & compound debt
    sandbags = Math.round(sandbags * 1.02);
    orchards = Math.round(orchards * 1.12);
    if (sharkDebt > 0) {
      sharkDebt = Math.round(sharkDebt * 1.24);
    }

    // Check Boss Scam Event
    if (cfg.scams && (season === 3 || season === 6 || season === 9)) {
      const scam = SCAMS[Math.floor(Math.random() * SCAMS.length)];
      pendingScam = scam;
      scamSecondsLeft = 7;
      clearScamTimer();
      scamTimerId = setInterval(() => {
        scamSecondsLeft -= 1;
        const badge = containerEl.querySelector('#scam-countdown');
        if (badge) badge.textContent = `${scamSecondsLeft}s`;
        if (scamSecondsLeft <= 0) {
          resolveScam(false);
        }
      }, 1000);
      render();
      return;
    }

    rollStormOrCalm();
  }

  function resolveScam(clickedBlockScam) {
    clearScamTimer();
    const s = pendingScam;
    pendingScam = null;
    if (!s) return;
    const correct = s.isScam ? clickedBlockScam : !clickedBlockScam;
    if (correct) {
      scamsStopped += 1;
      walletBuffer += 45;
      context.sound.playShield();
      logMsg = s.isScam
        ? 'Scam Siren blocked! Spot urgency + fake returns and never click. (+45 bonus)'
        : 'Verified legitimate bill safely. (+45 bonus)';
    } else if (shield > 0) {
      shield -= 1;
      context.sound.playShield();
      logMsg = 'Dawn Beacon Shield blocked the scam damage!';
    } else {
      sandbags = Math.max(0, sandbags - 85);
      context.sound.playError();
      logMsg = 'Oops! A rushed scam trap cost 85 coins from your shelter reserves.';
    }
    rollStormOrCalm();
  }

  function rollStormOrCalm() {
    const stormChance = season === 1 ? 0.4 : 0.68;
    if (Math.random() < stormChance) {
      const storm = STORMS[Math.floor(Math.random() * STORMS.length)];
      if (sandbags >= storm.cost) {
        sandbags -= storm.cost;
        stormsBlocked += 1;
        context.sound.playShield();
        logMsg = `${storm.name} hit (${storm.cost}) — your liquid Sandbags absorbed it completely while Orchards kept growing!`;
        nextSeasonStep();
      } else {
        const shortfall = storm.cost - sandbags;
        pendingStorm = { ...storm, shortfall };
        context.sound.playHit();
        render();
      }
    } else {
      context.sound.playCoin();
      logMsg = 'Calm coastal skies! Your Orchards grew +12% uninterrupted.';
      nextSeasonStep();
    }
  }

  function resolveStormShortfall(choice) {
    if (!pendingStorm) return;
    const { shortfall, name } = pendingStorm;
    sandbags = 0;
    pendingStorm = null;

    if (choice === 'chop') {
      const chopNeeded = Math.ceil(shortfall / 0.75);
      if (orchards >= chopNeeded) {
        orchards -= chopNeeded;
        logMsg = `${name}: Chopped ${chopNeeded} from Orchards (25% early penalty) to cover the ${shortfall} shortfall.`;
      } else {
        const rem = shortfall - Math.floor(orchards * 0.75);
        orchards = 0;
        sharkDebt += rem;
        logMsg = `${name}: Sold all Orchards and borrowed ${rem} at 24% APR.`;
      }
      context.sound.playError();
    } else {
      sharkDebt += shortfall;
      context.sound.playHit();
      logMsg = `${name}: Borrowed ${shortfall} from the 24% APR Loan Shark. Pay it off quickly!`;
    }
    nextSeasonStep();
  }

  function nextSeasonStep() {
    if (season >= cfg.seasons) {
      finish();
      return;
    }
    season += 1;
    walletBuffer += cfg.payday;
    render();
  }

  function render() {
    const sandHeight = Math.min(100, Math.round((sandbags / 350) * 100));
    const orchardHeight = Math.min(100, Math.round((orchards / 450) * 100));

    containerEl.innerHTML = `
      <div class="mg-arena">
        <div class="mg-hud-bar">
          <div class="mg-hud-group">
            <span class="badge badge-teal">Season ${season} / ${cfg.seasons}</span>
            <span class="badge badge-amber">Payday Unallocated: ${walletBuffer}</span>
            ${shield > 0 ? `<span class="badge badge-emerald">Beacon Shield: 1</span>` : ''}
          </div>
          <div class="mg-hud-group">
            <span class="badge ${sharkDebt > 0 ? 'badge-coral' : 'badge-emerald'}">
              24% APR Debt: ${sharkDebt}
            </span>
          </div>
        </div>

        <div class="storm-stage">
          <div class="storm-pillar">
            <div class="storm-meter"><div class="storm-fill is-sand" style="height: ${sandHeight}%"></div></div>
            <strong>Liquid Sandbags</strong>
            <span class="input-mono">${sandbags} (+2%/szn)</span>
            <small>Blocks storms with 0 penalty</small>
          </div>

          <div class="storm-pillar">
            <div class="storm-meter"><div class="storm-fill is-orchard" style="height: ${orchardHeight}%"></div></div>
            <strong>Orchard Trees</strong>
            <span class="input-mono">${orchards} (+12%/szn)</span>
            <small>-25% penalty if chopped early</small>
          </div>

          <div class="storm-log-box">
            <p class="card-kicker">Coastal Weather Log</p>
            <p>${esc(logMsg)}</p>
            ${
              pendingScam
                ? `<div class="scam-popup">
                    <div class="card-header" style="margin-bottom: 6px;">
                      <strong>⚠️ Incoming Alert</strong>
                      <span class="badge badge-coral" id="scam-countdown">${scamSecondsLeft}s</span>
                    </div>
                    <p style="margin: 0 0 10px;">${esc(pendingScam.prompt)}</p>
                    <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                      <button type="button" id="storm-btn-block-scam" class="btn btn-coral btn-sm">Block Scam</button>
                      <button type="button" id="storm-btn-trust-msg" class="btn btn-emerald btn-sm">Verify Safe Notice</button>
                    </div>
                  </div>`
                : pendingStorm
                ? `<div class="scam-popup">
                    <strong>⛈️ ${esc(pendingStorm.name)} Shortfall: ${pendingStorm.shortfall}</strong>
                    <p style="margin: 6px 0 10px;">Sandbags ran dry! Choose how to cover the emergency:</p>
                    <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                      <button type="button" id="storm-btn-chop" class="btn btn-secondary btn-sm">Chop Orchards (-25% penalty)</button>
                      <button type="button" id="storm-btn-borrow" class="btn btn-coral btn-sm">Loan Shark (24% APR)</button>
                    </div>
                  </div>`
                : `<div class="storm-actions-grid">
                    <button type="button" class="btn btn-secondary btn-sm" id="storm-add-sand-50">+50 Sandbags</button>
                    <button type="button" class="btn btn-secondary btn-sm" id="storm-add-sand-all">All → Sandbags</button>
                    <button type="button" class="btn btn-secondary btn-sm" id="storm-add-orch-50">+50 Orchards</button>
                    <button type="button" class="btn btn-secondary btn-sm" id="storm-add-orch-all">All → Orchards</button>
                    ${
                      sharkDebt > 0
                        ? `<button type="button" class="btn btn-emerald btn-sm" id="storm-pay-debt">Pay 50 Debt</button>`
                        : ''
                    }
                    <button type="button" class="btn btn-solar" id="storm-btn-next" style="grid-column: 1 / -1;">
                      Face Season ${season} Weather →
                    </button>
                  </div>`
            }
          </div>
        </div>
      </div>
    `;

    containerEl.querySelector('#storm-add-sand-50')?.addEventListener('click', () => allocate('sandbags', 50));
    containerEl.querySelector('#storm-add-sand-all')?.addEventListener('click', () => allocate('sandbags', walletBuffer));
    containerEl.querySelector('#storm-add-orch-50')?.addEventListener('click', () => allocate('orchards', 50));
    containerEl.querySelector('#storm-add-orch-all')?.addEventListener('click', () => allocate('orchards', walletBuffer));
    containerEl.querySelector('#storm-pay-debt')?.addEventListener('click', () => payDebt(50));
    containerEl.querySelector('#storm-btn-next')?.addEventListener('click', advanceSeason);
    containerEl.querySelector('#storm-btn-chop')?.addEventListener('click', () => resolveStormShortfall('chop'));
    containerEl.querySelector('#storm-btn-borrow')?.addEventListener('click', () => resolveStormShortfall('borrow'));
    containerEl.querySelector('#storm-btn-block-scam')?.addEventListener('click', () => resolveScam(true));
    containerEl.querySelector('#storm-btn-trust-msg')?.addEventListener('click', () => resolveScam(false));
  }

  render();
  return () => clearScamTimer();
}

// ============================================================================
// ENGINE 3: DEBT HYDRA BREAKER (Island 3: Ember Cavern)
// ============================================================================
function mountDebtHydraGame(containerEl, stage, context, callbacks) {
  const cfg = stage.config;
  let turn = 1;
  let playerHp = context.beaconActive ? 130 : 100;
  const maxHp = playerHp;
  let shield = context.beaconActive ? 1 : 0;
  let bolts = cfg.boltsPerTurn;
  let interestAddedTotal = 0;
  let consolidatedUsed = false;
  let battleLog = 'Pay Minimums on each head to block its bite, then fire Cash Bolts at the highest-APR head (Avalanche) or lowest-HP head (Snowball)!';

  const heads = cfg.heads.map((h) => ({
    ...h,
    maxHp: h.hp,
    minPaid: false,
  }));

  function livingHeads() {
    return heads.filter((h) => h.hp > 0);
  }

  function finish(won) {
    let stars = 0;
    if (won) {
      if (turn <= cfg.parTurns && playerHp >= 65) stars = 3;
      else if (turn <= cfg.parTurns + 2) stars = 2;
      else stars = 1;
    }
    const baseCoins = stars === 0 ? 0 : Math.round(stage.baseCoins * (0.55 + stars * 0.22));
    renderResultCard(
      containerEl,
      stage,
      {
        stars,
        score: Math.max(0, 1500 - interestAddedTotal - turn * 70 + playerHp * 4),
        baseCoins,
        xpReward: stars === 0 ? 25 : stage.xpReward,
        headline: won ? 'Debt Hydra Defeated!' : 'Overwhelmed by Compounding APR!',
        insight: won
          ? `Victory in ${turn} turns! Targeting high-APR heads early slashes regeneration, while paying minimums stops penalty bites.`
          : 'Unpaid minimums trigger painful penalties while high-APR heads regenerate rapidly. Shield minimums first, then focus fire one head at a time!',
        statsRows: [
          { label: 'Turns Taken', value: `${turn} (Par ${cfg.parTurns})` },
          { label: 'Interest Compounded', value: `${interestAddedTotal}` },
          { label: 'Player HP Left', value: `${Math.max(0, playerHp)} / ${maxHp}` },
        ],
      },
      context,
      callbacks,
      () => mountDebtHydraGame(containerEl, stage, context, callbacks)
    );
  }

  function payMin(id) {
    const h = heads.find((x) => x.id === id);
    if (!h || h.hp <= 0 || h.minPaid) return;
    const pay = Math.min(h.minPay, h.hp, bolts);
    if (pay <= 0) return;
    bolts -= pay;
    h.hp = Math.max(0, h.hp - pay);
    h.minPaid = true;
    context.sound.playShield();
    battleLog = `Paid minimum (${pay}) on ${h.name} — attack shielded for this turn!`;
    if (livingHeads().length === 0) {
      finish(true);
      return;
    }
    render();
  }

  function strikeHead(id, amt) {
    const h = heads.find((x) => x.id === id);
    if (!h || h.hp <= 0 || bolts <= 0) return;
    const hit = Math.min(amt, h.hp, bolts);
    if (hit <= 0) return;
    bolts -= hit;
    h.hp = Math.max(0, h.hp - hit);
    context.sound.playHit();
    battleLog = `Struck ${h.name} for ${hit} principal damage!`;
    if (livingHeads().length === 0) {
      finish(true);
      return;
    }
    render();
  }

  function useConsolidate() {
    if (!cfg.canConsolidate || consolidatedUsed || livingHeads().length < 2) return;
    consolidatedUsed = true;
    const sorted = [...livingHeads()].sort((a, b) => b.apr - a.apr);
    const a = sorted[0];
    const b = sorted[1];
    a.name = 'Consolidated Loan';
    a.hp = a.hp + b.hp;
    a.maxHp = a.maxHp + b.maxHp;
    a.apr = 10;
    a.minPay = Math.round((a.minPay + b.minPay) * 0.75);
    b.hp = 0;
    context.sound.playUnlock();
    battleLog = 'Refinanced top two high-APR heads into one 10% APR Consolidated Loan!';
    render();
  }

  function endTurn() {
    let turnInterest = 0;
    let penaltyDamage = 0;
    for (const h of livingHeads()) {
      const regen = Math.max(5, Math.round(h.hp * (h.apr / 100)));
      h.hp = Math.min(h.maxHp + 400, h.hp + regen);
      turnInterest += regen;
      if (!h.minPaid) {
        penaltyDamage += 22;
      }
      h.minPaid = false;
    }
    interestAddedTotal += turnInterest;

    if (penaltyDamage > 0) {
      if (shield > 0) {
        shield -= 1;
        context.sound.playShield();
        battleLog = `Beacon Shield absorbed ${penaltyDamage} late-fee damage! Heads regenerated +${turnInterest} interest.`;
      } else {
        playerHp = Math.max(0, playerHp - penaltyDamage);
        context.sound.playError();
        battleLog = `Missed minimums! Took ${penaltyDamage} penalty damage and heads regenerated +${turnInterest} interest.`;
      }
    } else {
      context.sound.playCoin();
      battleLog = `All minimums shielded! Heads regenerated +${turnInterest} interest. Refilled ${cfg.boltsPerTurn} Cash Bolts.`;
    }

    if (playerHp <= 0) {
      finish(false);
      return;
    }
    turn += 1;
    bolts = cfg.boltsPerTurn;
    render();
  }

  function render() {
    containerEl.innerHTML = `
      <div class="mg-arena">
        <div class="mg-hud-bar">
          <div class="mg-hud-group">
            <span class="badge badge-teal">Turn ${turn} (Par ${cfg.parTurns})</span>
            <span class="badge badge-amber">Cash Bolts: ${bolts} / ${cfg.boltsPerTurn}</span>
          </div>
          <div class="mg-hud-group">
            ${shield > 0 ? `<span class="badge badge-emerald">Beacon Shield: 1</span>` : ''}
            <span class="badge badge-coral">Player HP: ${playerHp} / ${maxHp}</span>
          </div>
        </div>

        <div class="hydra-grid">
          ${heads
            .map((h) => {
              const dead = h.hp <= 0;
              const pct = Math.min(100, Math.round((h.hp / h.maxHp) * 100));
              return `
                <article class="hydra-head ${dead ? 'is-defeated' : ''}">
                  <div class="card-header" style="margin-bottom: 6px;">
                    <strong>${dead ? '💀 ' : '🐉 '}${esc(h.name)}</strong>
                    <span class="badge ${h.apr >= 20 ? 'badge-coral' : 'badge-amber'}">${h.apr}% APR</span>
                  </div>
                  <div class="xp-header" style="margin-bottom: 6px;">
                    <span class="tx-meta">Principal HP</span>
                    <span class="xp-numbers">${h.hp}</span>
                  </div>
                  <div class="progress-track" style="margin-bottom: 10px;">
                    <div class="progress-fill is-coral" style="width: ${pct}%"></div>
                  </div>
                  ${
                    dead
                      ? `<span class="badge badge-emerald">Cleared! Zero interest.</span>`
                      : `<div class="hydra-btns">
                          <button type="button" class="btn btn-secondary btn-sm btn-hydra-min" data-id="${esc(h.id)}" ${
                            h.minPaid || bolts <= 0 ? 'disabled' : ''
                          }>
                            ${h.minPaid ? '✓ Shielded' : `Pay Min (${Math.min(h.minPay, h.hp)})`}
                          </button>
                          <button type="button" class="btn btn-solar btn-sm btn-hydra-strike" data-id="${esc(h.id)}" data-amt="120" ${
                            bolts <= 0 ? 'disabled' : ''
                          }>
                            Strike 120
                          </button>
                          <button type="button" class="btn btn-primary btn-sm btn-hydra-strike" data-id="${esc(h.id)}" data-amt="${bolts}" ${
                            bolts <= 0 ? 'disabled' : ''
                          }>
                            All (${bolts})
                          </button>
                        </div>`
                  }
                </article>
              `;
            })
            .join('')}
        </div>

        <div class="coach-note" style="margin-top: 14px; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
          <span>${esc(battleLog)}</span>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            ${
              cfg.canConsolidate && !consolidatedUsed && livingHeads().length >= 2
                ? `<button type="button" id="hydra-btn-consolidate" class="btn btn-secondary btn-sm">
                    Use Consolidate Skill (Once)
                  </button>`
                : ''
            }
            <button type="button" id="hydra-btn-endturn" class="btn btn-coral">
              End Turn →
            </button>
          </div>
        </div>
      </div>
    `;

    containerEl.querySelectorAll('.btn-hydra-min').forEach((btn) => {
      btn.addEventListener('click', () => payMin(btn.dataset.id));
    });
    containerEl.querySelectorAll('.btn-hydra-strike').forEach((btn) => {
      btn.addEventListener('click', () => strikeHead(btn.dataset.id, Number(btn.dataset.amt)));
    });
    containerEl.querySelector('#hydra-btn-consolidate')?.addEventListener('click', useConsolidate);
    containerEl.querySelector('#hydra-btn-endturn')?.addEventListener('click', endTurn);
  }

  render();
  return () => {};
}

// ============================================================================
// ENGINE 4: COMPOUND ARCHIPELAGO (Island 4: Horizon Harbor)
// ============================================================================
function mountCompoundGame(containerEl, stage, context, callbacks) {
  const cfg = stage.config;
  let year = 0;
  let timerId = 0;
  let autoPlaying = false;
  let alloc = { cash: 25, pier: 25, index: 35, spice: 15 };
  let prevGrowthShare = 50;
  let panicPenaltyCount = 0;

  let nominal = cfg.startCash;
  let realValue = cfg.startCash;
  let lastMarketNote = 'Set your allocation mix and sail year by year. Watch how Inflation Rust shrinks idle cash!';
  const history = [{ year: 0, nominal, real: realValue }];

  const CYCLES = [0.09, 0.14, 0.06, -0.22, 0.28, 0.11, -0.14, 0.22, 0.08, 0.12, -0.18, 0.31, 0.1, 0.09, 0.15, -0.12, 0.24, 0.11, 0.08, 0.16];

  function stopAuto() {
    autoPlaying = false;
    if (timerId) {
      clearInterval(timerId);
      timerId = 0;
    }
  }

  function finish() {
    stopAuto();
    const realRounded = Math.round(realValue);
    let stars = 0;
    if (realRounded >= cfg.targetReal && panicPenaltyCount === 0) stars = 3;
    else if (realRounded >= cfg.targetReal * 0.8) stars = 2;
    else if (realRounded >= cfg.targetReal * 0.55) stars = 1;

    const baseCoins = stars === 0 ? 0 : Math.round(stage.baseCoins * (0.55 + stars * 0.22));
    renderResultCard(
      containerEl,
      stage,
      {
        stars,
        score: realRounded,
        baseCoins,
        xpReward: stars === 0 ? 30 : stage.xpReward,
        headline: stars >= 2 ? 'Compounding Voyage Triumphant!' : 'Harbor Voyage Complete',
        insight:
          panicPenaltyCount > 0
            ? 'You pulled out of growth assets right after a crash, locking in temporary losses. Steady diversification beats market timing.'
            : 'Putting idle cash to work in diversified Piers & Index Orchards outpaced Inflation Rust over time!',
        statsRows: [
          { label: 'Nominal Portfolio', value: `${Math.round(nominal)}` },
          { label: 'Real Purchasing Power', value: `${realRounded} (Goal ${cfg.targetReal})` },
          { label: 'Panic Sells', value: `${panicPenaltyCount}` },
        ],
      },
      context,
      callbacks,
      () => mountCompoundGame(containerEl, stage, context, callbacks)
    );
  }

  function stepYear() {
    if (year >= cfg.years) {
      finish();
      return;
    }
    year += 1;
    const prevCycle = year >= 2 ? CYCLES[(year - 2) % CYCLES.length] : 0.08;
    const growthShare = alloc.index + alloc.spice;
    if (prevCycle < -0.1 && prevGrowthShare - growthShare >= 25) {
      panicPenaltyCount += 1;
    }
    prevGrowthShare = growthShare;

    const indexRet = CYCLES[(year - 1) % CYCLES.length];
    const spiceRet = indexRet < 0 ? indexRet * 1.45 : indexRet * 1.65;
    const weightedRet =
      (alloc.cash / 100) * 0.0 +
      (alloc.pier / 100) * 0.045 +
      (alloc.index / 100) * indexRet +
      (alloc.spice / 100) * spiceRet;

    nominal = (nominal + cfg.annualAdd) * (1 + weightedRet);
    const inflFactor = Math.pow(1 + cfg.inflation, year);
    realValue = nominal / inflFactor;
    history.push({ year, nominal, real: realValue });

    if (indexRet < -0.1) {
      context.sound.playHit();
      lastMarketNote = `Year ${year}: Market Storm (${Math.round(indexRet * 100)}%)! Holding steady lets future contributions buy cheap shares.`;
    } else if (indexRet >= 0.2) {
      context.sound.playCombo(3);
      lastMarketNote = `Year ${year}: Strong Expansion (+${Math.round(indexRet * 100)}%) boosted your invested fleet!`;
    } else {
      context.sound.playCoin();
      lastMarketNote = `Year ${year}: Steady sailing (+${Math.round(weightedRet * 100)}% blend). Inflation Rust trimmed idle cash by ${(cfg.inflation * 100).toFixed(1)}%.`;
    }

    if (year >= cfg.years) {
      finish();
      return;
    }
    render();
  }

  function applyPreset(preset) {
    if (preset === 'cash') alloc = { cash: 85, pier: 15, index: 0, spice: 0 };
    else if (preset === 'balanced') alloc = { cash: 10, pier: 25, index: 45, spice: 20 };
    else if (preset === 'growth') alloc = { cash: 5, pier: 15, index: 50, spice: 30 };
    render();
  }

  function drawChart() {
    const canvas = containerEl.querySelector('#comp-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = 740 * dpr;
    canvas.height = 240 * dpr;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, 740, 240);
    ctx.fillStyle = '#fcf8f0';
    ctx.fillRect(0, 0, 740, 240);

    const maxVal = Math.max(cfg.targetReal * 1.15, ...history.map((h) => h.nominal), 1200);
    const padL = 56;
    const padR = 24;
    const padT = 22;
    const padB = 30;
    const w = 740 - padL - padR;
    const h = 240 - padT - padB;

    const toX = (yr) => padL + (yr / cfg.years) * w;
    const toY = (val) => padT + h - (Math.min(maxVal, val) / maxVal) * h;

    // Target line
    const ty = toY(cfg.targetReal);
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = '#ea8c1e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padL, ty);
    ctx.lineTo(740 - padR, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#b45309';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText(`Real Goal: ${cfg.targetReal}`, padL + 8, ty - 6);

    // Nominal line
    ctx.strokeStyle = '#1e855e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    history.forEach((pt, i) => {
      const x = toX(pt.year);
      const y = toY(pt.nominal);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Real purchasing power line
    ctx.strokeStyle = '#238299';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    history.forEach((pt, i) => {
      const x = toX(pt.year);
      const y = toY(pt.real);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Green: Nominal Value   ·   Teal: Real Value (after Inflation Rust)', padL, 230);
  }

  function render() {
    containerEl.innerHTML = `
      <div class="mg-arena">
        <div class="mg-hud-bar">
          <div class="mg-hud-group">
            <span class="badge badge-teal">Year ${year} / ${cfg.years}</span>
            <span class="badge badge-emerald">Nominal: ${Math.round(nominal)}</span>
            <span class="badge badge-amber">Real Power: ${Math.round(realValue)} / ${cfg.targetReal}</span>
          </div>
          <span class="badge badge-neutral">Inflation Rust: ${(cfg.inflation * 100).toFixed(1)}%/yr</span>
        </div>

        <div class="mg-canvas-wrap">
          <canvas id="comp-canvas" width="740" height="240"></canvas>
        </div>

        <div class="comp-controls">
          <div class="comp-presets">
            <button type="button" class="btn btn-secondary btn-sm" id="comp-pre-cash">85% Cash (See Rust)</button>
            <button type="button" class="btn btn-secondary btn-sm" id="comp-pre-bal">Balanced Harbor (10/25/45/20)</button>
            <button type="button" class="btn btn-secondary btn-sm" id="comp-pre-grow">Growth Fleet (5/15/50/30)</button>
          </div>
          <div class="tx-meta">
            Current Mix — Idle Cash: <strong>${alloc.cash}%</strong> · Safe Pier (4.5%): <strong>${alloc.pier}%</strong> · Index Orchard (9% avg): <strong>${alloc.index}%</strong> · Spice Fleet (14% volatile): <strong>${alloc.spice}%</strong>
          </div>
          <div class="coach-note" style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
            <span>${esc(lastMarketNote)}</span>
            <div style="display: flex; gap: 8px;">
              <button type="button" id="comp-btn-auto" class="btn btn-secondary btn-sm">
                ${autoPlaying ? 'Pause' : 'Auto-Sail'}
              </button>
              <button type="button" id="comp-btn-step" class="btn btn-solar">
                Sail Next Year →
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    drawChart();
    containerEl.querySelector('#comp-pre-cash')?.addEventListener('click', () => applyPreset('cash'));
    containerEl.querySelector('#comp-pre-bal')?.addEventListener('click', () => applyPreset('balanced'));
    containerEl.querySelector('#comp-pre-grow')?.addEventListener('click', () => applyPreset('growth'));
    containerEl.querySelector('#comp-btn-step')?.addEventListener('click', stepYear);
    containerEl.querySelector('#comp-btn-auto')?.addEventListener('click', () => {
      if (autoPlaying) {
        stopAuto();
        render();
      } else {
        autoPlaying = true;
        timerId = setInterval(() => {
          stepYear();
        }, 650);
        render();
      }
    });
  }

  render();
  return () => stopAuto();
}

// ============================================================================
// ENGINE 5: PRO LIFE-STAGE & FIRE SANDBOX (Pro Island 5: Zenith Spire)
// ============================================================================
function mountLifeStageGame(containerEl, stage, context, callbacks) {
  const cfg = stage.config;
  let year = 0;
  let strategy = 'balanced_home';
  let savingsRate = 25;
  let netWorth = 25000;
  let annualExpenses = cfg.expenses * 12;
  let annualIncome = cfg.income * 12;
  const fireNumber = () => annualExpenses * 25;
  const history = [{ year: 0, nw: netWorth, target: fireNumber() }];
  let simNote =
    cfg.mode === 'home'
      ? 'Compare Rent & Invest vs. Balanced 20% Down Home vs. Stretch Luxury Mortgage across 18 years.'
      : 'Tune your savings rate & living expense control until 4% passive income covers 100% of annual expenses.';

  function finish() {
    const crossoverPct = Math.min(200, Math.round((netWorth / fireNumber()) * 100));
    let stars = 1;
    if (crossoverPct >= 95) stars = 3;
    else if (crossoverPct >= 65) stars = 2;

    const baseCoins = Math.round(stage.baseCoins * (0.55 + stars * 0.22));
    renderResultCard(
      containerEl,
      stage,
      {
        stars,
        score: Math.round(netWorth),
        baseCoins,
        xpReward: stage.xpReward,
        headline: crossoverPct >= 100 ? 'FIRE Crossover Reached!' : 'Horizon Plan Complete',
        insight:
          strategy === 'stretch_home'
            ? 'A heavy mortgage compresses your savings rate and delays passive compounding. Keeping housing affordable accelerates freedom.'
            : 'Combining high savings discipline with steady asset compounding dramatically shrinks the years required to reach your 25× Crossover.',
        statsRows: [
          { label: 'Ending Net Worth', value: `${Math.round(netWorth).toLocaleString()}` },
          { label: '25× FIRE Target', value: `${Math.round(fireNumber()).toLocaleString()}` },
          { label: 'Freedom Progress', value: `${crossoverPct}%` },
        ],
      },
      context,
      callbacks,
      () => mountLifeStageGame(containerEl, stage, context, callbacks)
    );
  }

  function stepYear() {
    if (year >= cfg.years) {
      finish();
      return;
    }
    year += 1;
    annualIncome = Math.round(annualIncome * 1.035);
    const housingDrag = strategy === 'stretch_home' ? 0.14 : strategy === 'balanced_home' ? 0.04 : 0;
    const effectiveSaveRate = Math.max(0.05, (savingsRate / 100) - housingDrag);
    const added = annualIncome * effectiveSaveRate;
    const assetReturn = strategy === 'rent_invest' ? 0.085 : strategy === 'balanced_home' ? 0.075 : 0.055;
    netWorth = (netWorth + added) * (1 + assetReturn);
    annualExpenses = Math.round(annualExpenses * (strategy === 'stretch_home' ? 1.035 : 1.02));
    history.push({ year, nw: netWorth, target: fireNumber() });

    const pct = Math.round((netWorth / fireNumber()) * 100);
    simNote = `Year ${year}: Net Worth ${Math.round(netWorth).toLocaleString()} (${pct}% of your 25× FIRE number).`;
    context.sound.playCoin();

    if (year >= cfg.years) {
      finish();
      return;
    }
    render();
  }

  function drawChart() {
    const canvas = containerEl.querySelector('#life-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = 740 * dpr;
    canvas.height = 230 * dpr;
    ctx.scale(dpr, dpr);

    ctx.clearRect(0, 0, 740, 230);
    ctx.fillStyle = '#fcf8f0';
    ctx.fillRect(0, 0, 740, 230);

    const maxVal = Math.max(fireNumber() * 1.1, ...history.map((h) => h.nw), 100000);
    const padL = 64;
    const padR = 20;
    const padT = 20;
    const padB = 28;
    const w = 740 - padL - padR;
    const h = 230 - padT - padB;
    const toX = (yr) => padL + (yr / cfg.years) * w;
    const toY = (val) => padT + h - (Math.min(maxVal, val) / maxVal) * h;

    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#d95738';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    history.forEach((pt, i) => {
      const x = toX(pt.year);
      const y = toY(pt.target);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = '#1e855e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    history.forEach((pt, i) => {
      const x = toX(pt.year);
      const y = toY(pt.nw);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Green: Net Worth   ·   Coral Dashed: 25× FIRE Crossover Line', padL, 220);
  }

  function render() {
    const pct = Math.min(200, Math.round((netWorth / fireNumber()) * 100));
    containerEl.innerHTML = `
      <div class="mg-arena">
        <div class="mg-hud-bar">
          <div class="mg-hud-group">
            <span class="badge badge-amber">Pro Sandbox · Year ${year} / ${cfg.years}</span>
            <span class="badge badge-emerald">Net Worth: ${Math.round(netWorth).toLocaleString()}</span>
            <span class="badge badge-teal">FIRE Progress: ${pct}%</span>
          </div>
          <span class="badge badge-neutral">25× Target: ${Math.round(fireNumber()).toLocaleString()}</span>
        </div>

        <div class="mg-canvas-wrap">
          <canvas id="life-canvas" width="740" height="230"></canvas>
        </div>

        <div class="comp-controls">
          <div class="form-grid">
            <div class="form-field">
              <label for="life-strategy">Housing Path</label>
              <select id="life-strategy" class="select">
                <option value="rent_invest" ${strategy === 'rent_invest' ? 'selected' : ''}>Rent Modestly &amp; Invest Difference</option>
                <option value="balanced_home" ${strategy === 'balanced_home' ? 'selected' : ''}>Balanced 20% Down Home</option>
                <option value="stretch_home" ${strategy === 'stretch_home' ? 'selected' : ''}>Stretch 5% Down Luxury Home</option>
              </select>
            </div>
            <div class="form-field">
              <label for="life-save-rate">Savings Rate: ${savingsRate}%</label>
              <input id="life-save-rate" type="range" min="10" max="55" step="5" value="${savingsRate}" />
            </div>
          </div>

          <div class="coach-note" style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
            <span>${esc(simNote)}</span>
            <div style="display: flex; gap: 8px;">
              <button type="button" id="life-btn-step" class="btn btn-solar">Advance 1 Year →</button>
              <button type="button" id="life-btn-fast" class="btn btn-secondary btn-sm">Jump 3 Years</button>
            </div>
          </div>
        </div>
      </div>
    `;

    drawChart();
    containerEl.querySelector('#life-strategy')?.addEventListener('change', (e) => {
      strategy = e.target.value;
      render();
    });
    containerEl.querySelector('#life-save-rate')?.addEventListener('input', (e) => {
      savingsRate = Number(e.target.value);
      render();
    });
    containerEl.querySelector('#life-btn-step')?.addEventListener('click', stepYear);
    containerEl.querySelector('#life-btn-fast')?.addEventListener('click', () => {
      for (let i = 0; i < 3 && year < cfg.years; i++) {
        stepYear();
        if (year >= cfg.years) break;
      }
    });
  }

  render();
  return () => {};
}

export function launchMiniGame(containerEl, stage, context, callbacks) {
  if (stage.engine === 'conveyor') {
    return mountConveyorGame(containerEl, stage, context, callbacks);
  }
  if (stage.engine === 'storm') {
    return mountStormShelterGame(containerEl, stage, context, callbacks);
  }
  if (stage.engine === 'hydra') {
    return mountDebtHydraGame(containerEl, stage, context, callbacks);
  }
  if (stage.engine === 'compound') {
    return mountCompoundGame(containerEl, stage, context, callbacks);
  }
  return mountLifeStageGame(containerEl, stage, context, callbacks);
}
