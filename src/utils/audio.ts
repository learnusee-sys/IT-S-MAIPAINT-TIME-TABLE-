import type { AlarmSound } from '../types';

let audioCtx: AudioContext | null = null;
let ringInterval: number | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  peakGain = 0.22,
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);

  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(peakGain, ctx.currentTime + startOffset + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.03);
}

export function playSoundOnce(sound: AlarmSound): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  switch (sound) {
    case 'chime':
      playTone(ctx, 587.33, 0, 0.45, 'sine', 0.22); // D5
      playTone(ctx, 880.0, 0.16, 0.55, 'sine', 0.2); // A5
      playTone(ctx, 1174.66, 0.34, 0.7, 'sine', 0.16); // D6
      break;
    case 'bell':
      playTone(ctx, 1046.5, 0, 0.18, 'triangle', 0.26); // C6
      playTone(ctx, 1046.5, 0.22, 0.18, 'triangle', 0.26);
      playTone(ctx, 1318.51, 0.46, 0.45, 'triangle', 0.22); // E6
      break;
    case 'pulse':
      playTone(ctx, 740, 0, 0.14, 'square', 0.08);
      playTone(ctx, 987.77, 0.18, 0.14, 'square', 0.08);
      playTone(ctx, 740, 0.36, 0.14, 'square', 0.08);
      playTone(ctx, 987.77, 0.54, 0.22, 'square', 0.09);
      break;
    case 'morning':
      playTone(ctx, 523.25, 0, 0.5, 'sine', 0.16); // C5
      playTone(ctx, 659.25, 0.22, 0.5, 'sine', 0.16); // E5
      playTone(ctx, 783.99, 0.44, 0.6, 'sine', 0.16); // G5
      playTone(ctx, 1046.5, 0.68, 0.8, 'sine', 0.15); // C6
      break;
  }
}

export function startAlarmLoop(sound: AlarmSound, vibrate: boolean): void {
  stopAlarmLoop();
  playSoundOnce(sound);
  if (vibrate && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate([300, 150, 300, 150, 450]);
    } catch {
      // Ignore vibration errors
    }
  }

  ringInterval = window.setInterval(() => {
    playSoundOnce(sound);
    if (vibrate && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([250, 150, 250]);
      } catch {
        // Ignore
      }
    }
  }, 2400);
}

export function stopAlarmLoop(): void {
  if (ringInterval !== null) {
    window.clearInterval(ringInterval);
    ringInterval = null;
  }
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore
    }
  }
}

/**
 * Unlocks Web Audio on the first user gesture so scheduled alarms
 * can play audio reliably inside mobile browsers and WebViews.
 */
export function unlockAudio(): void {
  getAudioContext();
}
