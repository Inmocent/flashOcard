import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppSettings, Card, Deck, ProfileStats, SavedAppState } from './types';
import {
  createDailyQuests,
  DAY_MS,
  getDateKey,
  getWeekKey,
  syncDailyStats,
} from './utils/gamification';

const STORAGE_KEY_V4 = 'flashcard-local-v4';
const LEGACY_STORAGE_KEY_V3 = 'flashcard-local-v3';

export const starterDecks: Deck[] = [
  {
    id: 'medical',
    title: 'Medical terminology',
    language: 'Russian',
    color: '#6757D9',
    createdAt: 'today',
  },
  {
    id: 'kazakh',
    title: 'Business Kazakh',
    language: 'Kazakh',
    color: '#E17C51',
    createdAt: 'today',
  },
];

export const starterCards: Card[] = [
  {
    id: '1',
    deckId: 'medical',
    term: 'Hemostasis',
    translation: 'Гемостаз',
    dueAt: 0,
    interval: 0,
    streak: 0,
    mastery: 0,
    lapses: 0,
  },
  {
    id: '2',
    deckId: 'medical',
    term: 'Inflammation',
    translation: 'Воспаление',
    dueAt: 0,
    interval: 0,
    streak: 0,
    mastery: 0,
    lapses: 0,
  },
  {
    id: '3',
    deckId: 'medical',
    term: 'Diagnosis',
    translation: 'Диагноз',
    dueAt: Date.now() + DAY_MS,
    interval: 1,
    streak: 1,
    mastery: 35,
    lapses: 0,
  },
  {
    id: '4',
    deckId: 'medical',
    term: 'Resilience',
    translation: 'Устойчивость',
    dueAt: 0,
    interval: 0,
    streak: 0,
    mastery: 0,
    lapses: 0,
  },
  {
    id: '5',
    deckId: 'kazakh',
    term: 'Negotiation',
    translation: 'Келіссөз',
    dueAt: 0,
    interval: 0,
    streak: 0,
    mastery: 0,
    lapses: 0,
  },
  {
    id: '6',
    deckId: 'kazakh',
    term: 'Agreement',
    translation: 'Келісім',
    dueAt: 0,
    interval: 0,
    streak: 0,
    mastery: 0,
    lapses: 0,
  },
];

const todayKey = getDateKey();

export const defaultStats: ProfileStats = {
  displayName: 'Ermek',
  xp: 0,
  weeklyXp: 0,
  weekKey: getWeekKey(),
  dailyXp: 0,
  dailyGoal: 50,
  dailyStreak: 0,
  lastActiveDate: null,
  gems: 30,
  streakFreezes: 1,
  bestMatchCombo: 0,
  totalMatchesCompleted: 0,
  totalScansCompleted: 0,
  unlockedBadges: [],
  dailyQuests: createDailyQuests(todayKey),
  questsDate: todayKey,
  groupPeers: [],
  invitePin: null,
};

export function getEnvGeminiKey(): string {
  try {
    return (process.env.EXPO_PUBLIC_GEMINI_API_KEY ?? '').trim();
  } catch {
    return '';
  }
}

export const defaultSettings: AppSettings = {
  appLanguage: 'English',
  reviewBeforeSave: true,
  geminiApiKey: getEnvGeminiKey(),
  soundEnabled: true,
};

function normalizeCards(rawCards: Array<Partial<Card>>): Card[] {
  return rawCards
    .filter((c): c is Partial<Card> & { id: string; deckId: string; term: string; translation: string } =>
      Boolean(c.id && c.deckId && c.term && c.translation)
    )
    .map((c) => ({
      id: c.id,
      deckId: c.deckId,
      term: c.term,
      translation: c.translation,
      dueAt: typeof c.dueAt === 'number' ? c.dueAt : 0,
      interval: typeof c.interval === 'number' ? c.interval : 0,
      streak: typeof c.streak === 'number' ? c.streak : 0,
      mastery:
        typeof c.mastery === 'number'
          ? c.mastery
          : Math.min(100, (typeof c.streak === 'number' ? c.streak : 0) * 25),
      lapses: typeof c.lapses === 'number' ? c.lapses : 0,
    }));
}

export async function loadAppState(): Promise<SavedAppState> {
  try {
    const v4 = await AsyncStorage.getItem(STORAGE_KEY_V4);
    if (v4) {
      const parsed = JSON.parse(v4) as Partial<SavedAppState>;
      return {
        decks: Array.isArray(parsed.decks) && parsed.decks.length ? parsed.decks : starterDecks,
        cards: Array.isArray(parsed.cards) ? normalizeCards(parsed.cards) : starterCards,
        stats: syncDailyStats({ ...defaultStats, ...(parsed.stats ?? {}) }),
        settings: {
          ...defaultSettings,
          ...(parsed.settings ?? {}),
          geminiApiKey: parsed.settings?.geminiApiKey || getEnvGeminiKey(),
        },
      };
    }

    const v3 = await AsyncStorage.getItem(LEGACY_STORAGE_KEY_V3);
    if (v3) {
      const legacy = JSON.parse(v3) as { decks?: Deck[]; cards?: Array<Partial<Card>> };
      return {
        decks: Array.isArray(legacy.decks) && legacy.decks.length ? legacy.decks : starterDecks,
        cards: Array.isArray(legacy.cards) ? normalizeCards(legacy.cards) : starterCards,
        stats: defaultStats,
        settings: defaultSettings,
      };
    }
  } catch {
    // Fall back to starter data if storage is unavailable.
  }

  return {
    decks: starterDecks,
    cards: starterCards,
    stats: defaultStats,
    settings: defaultSettings,
  };
}

export async function saveAppState(state: SavedAppState): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY_V4, JSON.stringify(state));
  } catch {
    // Best-effort persistence.
  }
}
