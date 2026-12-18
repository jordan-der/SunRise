// Procedural Web Audio synthesizer for crisp arcade feedback (zero external audio files).

let audioCtx = null;
let muted = false;

function getCtx() {
  if (muted) return null;
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, duration, type = 'sine', gainPeak = 0.08, delay = 0, slideTo = null) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) {
    osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  if (!muted) {
    playCoin();
  }
  return muted;
}

export function playCoin() {
  playTone(784, 0.09, 'triangle', 0.08, 0, 1046);
  playTone(1046, 0.14, 'sine', 0.06, 0.065, 1318);
}

export function playCombo(combo = 2) {
  const base = Math.min(880, 440 + combo * 42);
  playTone(base, 0.11, 'triangle', 0.08, 0, base * 1.25);
  playTone(base * 1.25, 0.14, 'sine', 0.07, 0.06);
}

export function playShield() {
  playTone(320, 0.14, 'sine', 0.1, 0, 560);
  playTone(640, 0.18, 'triangle', 0.06, 0.07, 740);
}

export function playHit() {
  playTone(190, 0.12, 'sawtooth', 0.08, 0, 92);
  playTone(130, 0.16, 'square', 0.04, 0.03, 70);
}

export function playError() {
  playTone(230, 0.14, 'sawtooth', 0.06, 0, 155);
  playTone(165, 0.18, 'sawtooth', 0.06, 0.11, 115);
}

export function playUnlock() {
  playTone(523.25, 0.12, 'triangle', 0.08, 0);
  playTone(659.25, 0.12, 'triangle', 0.08, 0.09);
  playTone(783.99, 0.14, 'triangle', 0.09, 0.18);
  playTone(1046.5, 0.28, 'sine', 0.1, 0.28);
}

export function playVictory() {
  playTone(523.25, 0.14, 'triangle', 0.08, 0);
  playTone(659.25, 0.14, 'triangle', 0.08, 0.1);
  playTone(783.99, 0.14, 'triangle', 0.09, 0.2);
  playTone(1046.5, 0.36, 'triangle', 0.1, 0.31);
  playTone(1318.5, 0.42, 'sine', 0.08, 0.43);
}
