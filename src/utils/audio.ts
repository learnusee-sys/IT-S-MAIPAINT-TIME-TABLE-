import { getAnySoundMeta, type SoundId } from '../types';

let audioCtx: AudioContext | null = null;
let ringAudio: HTMLAudioElement | null = null;
let previewAudio: HTMLAudioElement | null = null;
let previewTimer: number | null = null;
let fallbackInterval: number | null = null;
let vibrateInterval: number | null = null;
let wakeLockSentinel: { release: () => Promise<void> } | null = null;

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

function playSynthBurst(soundId: SoundId, volume = 1): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const peak = Math.max(0.15, Math.min(0.45, 0.35 * volume));
  const tone = (freq: number, offset: number, dur: number, type: OscillatorType = 'square') => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + offset);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + offset);
    gain.gain.exponentialRampToValueAtTime(peak, ctx.currentTime + offset + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + offset);
    osc.stop(ctx.currentTime + offset + dur + 0.02);
  };

  if (soundId === 'alafasy' || soundId === 'makkah' || soundId === 'qatami') {
    // Gentle serene reminder chord only if offline MP3 blocked
    tone(440, 0, 0.7, 'sine');
    tone(554.37, 0.25, 0.7, 'sine');
    tone(659.25, 0.5, 0.9, 'sine');
  } else if (soundId === 'siren') {
    tone(880, 0, 0.25, 'sawtooth');
    tone(1520, 0.25, 0.25, 'sawtooth');
    tone(880, 0.5, 0.25, 'sawtooth');
    tone(1520, 0.75, 0.25, 'sawtooth');
  } else if (soundId === 'bell') {
    for (let i = 0; i < 6; i++) {
      tone(i % 2 === 0 ? 1480 : 2220, i * 0.1, 0.09, 'triangle');
    }
  } else if (soundId === 'pulse') {
    tone(2150, 0, 0.11, 'square');
    tone(1720, 0.15, 0.11, 'square');
    tone(2150, 0.3, 0.11, 'square');
    tone(1720, 0.45, 0.11, 'square');
  } else {
    tone(1860, 0, 0.13, 'square');
    tone(1860, 0.2, 0.13, 'square');
    tone(2040, 0.4, 0.18, 'square');
  }
}

export async function requestWakeLock(): Promise<void> {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as unknown as {
    wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
  };
  if (!nav.wakeLock) return;
  try {
    if (wakeLockSentinel) {
      await wakeLockSentinel.release();
      wakeLockSentinel = null;
    }
    wakeLockSentinel = await nav.wakeLock.request('screen');
  } catch {
    // Unsupported or denied
  }
}

export async function releaseWakeLock(): Promise<void> {
  if (!wakeLockSentinel) return;
  try {
    await wakeLockSentinel.release();
  } catch {
    // Ignore
  }
  wakeLockSentinel = null;
}

export function stopPreview(): void {
  if (previewTimer !== null) {
    window.clearTimeout(previewTimer);
    previewTimer = null;
  }
  if (previewAudio) {
    previewAudio.pause();
    previewAudio.currentTime = 0;
    previewAudio = null;
  }
}

export function playSoundPreview(
  soundId: SoundId,
  volume = 1,
  maxMs = 8000,
  onEnd?: () => void,
): void {
  stopPreview();
  const meta = getAnySoundMeta(soundId);
  try {
    const audio = new Audio(meta.url);
    audio.volume = Math.max(0.2, Math.min(1, volume));
    audio.preload = 'auto';
    previewAudio = audio;
    void audio.play().catch(() => {
      playSynthBurst(soundId, volume);
    });
    if (maxMs > 0) {
      previewTimer = window.setTimeout(() => {
        stopPreview();
        onEnd?.();
      }, maxMs);
    }
    audio.onended = () => {
      stopPreview();
      onEnd?.();
    };
  } catch {
    playSynthBurst(soundId, volume);
    previewTimer = window.setTimeout(() => onEnd?.(), 1500);
  }
}

export function startSoundPlayback(
  soundId: SoundId,
  options: {
    loop: boolean;
    vibrate: boolean;
    volume: number;
    onEnded?: () => void;
  },
): void {
  stopAlarmLoop();
  stopPreview();
  void requestWakeLock();

  const meta = getAnySoundMeta(soundId);
  const clampedVol = Math.max(0.4, Math.min(1, options.volume));

  try {
    const audio = new Audio(meta.url);
    audio.loop = options.loop;
    audio.volume = clampedVol;
    audio.preload = 'auto';
    audio.onended = () => {
      if (!options.loop) {
        options.onEnded?.();
      }
    };
    ringAudio = audio;

    void audio.play().catch(() => {
      playSynthBurst(soundId, clampedVol);
      fallbackInterval = window.setInterval(() => {
        playSynthBurst(soundId, clampedVol);
      }, meta.isAzan ? 2400 : 1100);
    });
  } catch {
    playSynthBurst(soundId, clampedVol);
    fallbackInterval = window.setInterval(() => {
      playSynthBurst(soundId, clampedVol);
    }, meta.isAzan ? 2400 : 1100);
  }

  if (options.vibrate && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    const triggerVib = () => {
      try {
        navigator.vibrate(meta.isAzan ? [300, 300, 300] : [700, 200, 700, 200, 900]);
      } catch {
        // Ignore
      }
    };
    triggerVib();
    if (!meta.isAzan) {
      vibrateInterval = window.setInterval(triggerVib, 3100);
    }
  }
}

export function stopAlarmLoop(): void {
  if (ringAudio) {
    ringAudio.pause();
    ringAudio.currentTime = 0;
    ringAudio = null;
  }
  if (fallbackInterval !== null) {
    window.clearInterval(fallbackInterval);
    fallbackInterval = null;
  }
  if (vibrateInterval !== null) {
    window.clearInterval(vibrateInterval);
    vibrateInterval = null;
  }
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore
    }
  }
  void releaseWakeLock();
}

export function unlockAudio(): void {
  getAudioContext();
}
