import { Platform } from 'react-native';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08,
  delaySec = 0
) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // Ignore audio errors on unsupported devices.
  }
}

export function playMatchSuccessSound(comboStreak: number, enabled: boolean) {
  if (!enabled) return;
  const semitoneSteps = Math.min(comboStreak - 1, 7);
  const baseFreq = 440 * Math.pow(2, semitoneSteps / 12);
  playTone(baseFreq, 0.14, 'triangle', 0.09, 0);
  playTone(baseFreq * 1.25, 0.16, 'sine', 0.07, 0.06);
}

export function playMatchErrorSound(enabled: boolean) {
  if (!enabled) return;
  playTone(210, 0.14, 'sawtooth', 0.05, 0);
  playTone(170, 0.16, 'sawtooth', 0.04, 0.08);
}

export function playVictorySound(enabled: boolean) {
  if (!enabled) return;
  playTone(523.25, 0.14, 'triangle', 0.08, 0);
  playTone(659.25, 0.14, 'triangle', 0.08, 0.1);
  playTone(783.99, 0.18, 'triangle', 0.09, 0.2);
  playTone(1046.5, 0.28, 'sine', 0.09, 0.32);
}
