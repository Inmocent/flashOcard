import * as Speech from 'expo-speech';
import { Platform } from 'react-native';
import { Language } from '../types';

let cachedVoices: Speech.Voice[] = [];
let speechSequence = 0;

function warmVoices() {
  Speech.getAvailableVoicesAsync()
    .then((voices) => {
      if (Array.isArray(voices) && voices.length > 0) {
        cachedVoices = voices;
      }
    })
    .catch(() => {});

  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    'speechSynthesis' in window
  ) {
    try {
      const synth = window.speechSynthesis;
      if (synth.getVoices().length > 0) {
        Speech.getAvailableVoicesAsync()
          .then((voices) => {
            if (voices.length > 0) cachedVoices = voices;
          })
          .catch(() => {});
      }
      synth.addEventListener?.('voiceschanged', () => {
        Speech.getAvailableVoicesAsync()
          .then((voices) => {
            if (voices.length > 0) cachedVoices = voices;
          })
          .catch(() => {});
      });
    } catch {
      // ignore web synth listener errors
    }
  }
}

warmVoices();

function languageCodeFor(lang?: Language | 'English'): string {
  switch (lang) {
    case 'Russian':
      return 'ru-RU';
    case 'Kazakh':
      return 'kk-KZ';
    default:
      return 'en-US';
  }
}

function findMatchingVoice(targetLang: string): string | undefined {
  if (!cachedVoices.length) return undefined;
  const lower = targetLang.toLowerCase();
  const base = lower.split('-')[0];
  const exact = cachedVoices.find((v) => v.language?.toLowerCase() === lower);
  if (exact) return exact.identifier;
  const prefix = cachedVoices.find((v) => v.language?.toLowerCase().startsWith(base));
  return prefix?.identifier;
}

function speakWithFallback(clean: string, targetLang: string, token: number) {
  if (token !== speechSequence) return;
  const voiceId = findMatchingVoice(targetLang);
  const options: Speech.SpeechOptions = {
    language: targetLang,
    rate: 0.9,
    pitch: 1.0,
    volume: 1.0,
    ...(voiceId ? { voice: voiceId } : {}),
    onError: () => {
      if (token !== speechSequence) return;
      // Retry once without forcing a locale/voice in case that voice pack is missing.
      try {
        Speech.speak(clean, { rate: 0.9, volume: 1.0 });
      } catch {
        // ignore
      }
    },
  };

  try {
    Speech.speak(clean, options);
  } catch {
    try {
      Speech.speak(clean, { rate: 0.9, volume: 1.0 });
    } catch {
      // ignore
    }
  }
}

export function speakTerm(
  text: string,
  lang: Language | 'English' = 'English'
): void {
  const clean = text.trim();
  if (!clean) return;
  const targetLang = languageCodeFor(lang);
  const token = ++speechSequence;

  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    'speechSynthesis' in window
  ) {
    try {
      const synth = window.speechSynthesis;
      const wasActive = synth.speaking || synth.pending;
      if (synth.paused) {
        synth.resume();
      }
      if (wasActive) {
        // Chromium drops utterances queued in the same tick right after cancel().
        synth.cancel();
        setTimeout(() => {
          if (token !== speechSequence) return;
          if (synth.paused) synth.resume();
          speakWithFallback(clean, targetLang, token);
        }, 60);
      } else {
        speakWithFallback(clean, targetLang, token);
      }
      return;
    } catch {
      // Fall through to standard Expo Speech.
    }
  }

  Speech.isSpeakingAsync()
    .then(async (speaking) => {
      if (token !== speechSequence) return;
      if (speaking) {
        await Speech.stop();
        await new Promise((r) => setTimeout(r, 45));
      }
      speakWithFallback(clean, targetLang, token);
    })
    .catch(() => {
      speakWithFallback(clean, targetLang, token);
    });
}

export function stopSpeaking(): void {
  speechSequence += 1;
  try {
    Speech.stop();
  } catch {
    // ignore
  }
}
