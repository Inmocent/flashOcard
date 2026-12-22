import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AppSettings,
  AuthUser,
  Card,
  Deck,
  DeckSource,
  ProfileStats,
  SavedAppState,
} from './types';
import { accountStorageSuffix } from './utils/auth';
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
    pronunciation: '[ˌhiːməʊˈsteɪsɪs]',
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
    pronunciation: '[ˌɪnfləˈmeɪʃn]',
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
    pronunciation: '[ˌdaɪəɡˈnəʊsɪs]',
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
    pronunciation: '[rɪˈzɪlɪəns]',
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
    pronunciation: '[nɪˌɡəʊʃiˈeɪʃn]',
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
    pronunciation: '[əˈɡriːmənt]',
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
  joinedAt: todayKey,
  coverPresetId: 'amber',
  coverImageUrl: null,
  avatarImageUrl: null,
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
  bestQuizAccuracy: 0,
  totalMatchesCompleted: 0,
  totalSessionsStarted: 0,
  totalSessionsCompleted: 0,
  totalCardsStudied: 0,
  totalStudySeconds: 0,
  totalScansCompleted: 0,
  activityByDate: {},
  recentSessions: [],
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

export function getEnvOpenRouterKey(): string {
  try {
    return (process.env.EXPO_PUBLIC_OPENROUTER_API_KEY ?? '').trim();
  } catch {
    return '';
  }
}

const DEFAULT_AI_PROXY_URL = 'https://flashcard-ai-proxy.inmocent.workers.dev';

export function getEnvAiProxyUrl(): string {
  try {
    const envUrl = (process.env.EXPO_PUBLIC_AI_PROXY_URL ?? '').trim();
    return envUrl || DEFAULT_AI_PROXY_URL;
  } catch {
    return DEFAULT_AI_PROXY_URL;
  }
}

export function getEnvAccessWebhookUrl(): string {
  try {
    return (process.env.EXPO_PUBLIC_ACCESS_WEBHOOK_URL ?? '').trim();
  } catch {
    return '';
  }
}

export const defaultSettings: AppSettings = {
  appLanguage: 'English',
  themePreference: 'dark',
  reviewBeforeSave: true,
  aiProvider: getEnvAiProxyUrl() ? 'proxy' : 'gemini',
  aiProxyUrl: getEnvAiProxyUrl(),
  accessWebhookUrl: getEnvAccessWebhookUrl(),
  geminiApiKey: getEnvGeminiKey(),
  openRouterApiKey: getEnvOpenRouterKey(),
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
      pronunciation:
        typeof c.pronunciation === 'string' && c.pronunciation.trim()
          ? c.pronunciation.trim()
          : undefined,
      translation: c.translation,
      translationRu:
        typeof c.translationRu === 'string' && c.translationRu.trim()
          ? c.translationRu.trim()
          : undefined,
      translationKz:
        typeof c.translationKz === 'string' && c.translationKz.trim()
          ? c.translationKz.trim()
          : undefined,
      context:
        typeof c.context === 'string' && c.context.trim()
          ? c.context.trim()
          : undefined,
      topic:
        typeof c.topic === 'string' && c.topic.trim()
          ? c.topic.trim()
          : undefined,
      sourceId:
        typeof c.sourceId === 'string' && c.sourceId.trim()
          ? c.sourceId.trim()
          : undefined,
      sourceTitle:
        typeof c.sourceTitle === 'string' && c.sourceTitle.trim()
          ? c.sourceTitle.trim()
          : undefined,
      matchText:
        typeof c.matchText === 'string' && c.matchText.trim()
          ? c.matchText.trim()
          : undefined,
      quizDistractors: Array.isArray(c.quizDistractors)
        ? c.quizDistractors
            .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
            .map((d) => d.trim())
            .slice(0, 3)
        : undefined,
      dueAt: typeof c.dueAt === 'number' ? c.dueAt : 0,
      interval: typeof c.interval === 'number' ? c.interval : 0,
      ease: typeof c.ease === 'number' ? c.ease : 2.5,
      streak: typeof c.streak === 'number' ? c.streak : 0,
      mastery:
        typeof c.mastery === 'number'
          ? c.mastery
          : Math.min(100, (typeof c.streak === 'number' ? c.streak : 0) * 25),
      lapses: typeof c.lapses === 'number' ? c.lapses : 0,
    }));
}

function normalizeSources(rawSources: unknown): DeckSource[] {
  if (!Array.isArray(rawSources)) return [];
  return rawSources
    .filter(
      (s): s is Partial<DeckSource> & { id: string; deckId: string; title: string } =>
        Boolean(s && typeof s === 'object' && (s as DeckSource).id && (s as DeckSource).deckId && (s as DeckSource).title)
    )
    .map((s) => ({
      id: s.id,
      deckId: s.deckId,
      kind: s.kind ?? 'text',
      title: s.title,
      url: typeof s.url === 'string' && s.url.trim() ? s.url.trim() : undefined,
      summary: typeof s.summary === 'string' ? s.summary : '',
      extractedText:
        typeof s.extractedText === 'string' ? s.extractedText.slice(0, 24000) : '',
      cardCount: typeof s.cardCount === 'number' ? s.cardCount : 0,
      createdAt: typeof s.createdAt === 'string' ? s.createdAt : getDateKey(),
    }));
}

function accountKey(user?: AuthUser | null): string {
  if (!user) return STORAGE_KEY_V4;
  return `${STORAGE_KEY_V4}-${accountStorageSuffix(user.email)}`;
}

export async function loadAppState(user?: AuthUser | null): Promise<SavedAppState> {
  const key = accountKey(user);
  const nowKey = getDateKey();
  const fallbackName = user?.name || defaultStats.displayName;
  const fallbackEmail = user?.email;
  const cleanStats: ProfileStats = {
    ...defaultStats,
    joinedAt: nowKey,
    weekKey: getWeekKey(),
    questsDate: nowKey,
    dailyQuests: createDailyQuests(nowKey),
    displayName: fallbackName,
    email: fallbackEmail,
  };

  try {
    const raw = await AsyncStorage.getItem(key);

    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedAppState>;
      return {
        decks: Array.isArray(parsed.decks) ? parsed.decks : [],
        cards: Array.isArray(parsed.cards) ? normalizeCards(parsed.cards) : [],
        sources: normalizeSources(parsed.sources),
        stats: syncDailyStats({
          ...cleanStats,
          ...(parsed.stats ?? {}),
          displayName: user?.name || parsed.stats?.displayName || fallbackName,
          email: fallbackEmail || parsed.stats?.email,
        }),
        settings: (() => {
          const merged = {
            ...defaultSettings,
            ...(parsed.settings ?? {}),
            aiProxyUrl: parsed.settings?.aiProxyUrl || getEnvAiProxyUrl(),
            accessWebhookUrl:
              parsed.settings?.accessWebhookUrl || getEnvAccessWebhookUrl(),
            geminiApiKey: parsed.settings?.geminiApiKey || getEnvGeminiKey(),
            openRouterApiKey:
              parsed.settings?.openRouterApiKey || getEnvOpenRouterKey(),
          };
          if (
            merged.aiProxyUrl &&
            !merged.geminiApiKey &&
            !merged.openRouterApiKey
          ) {
            merged.aiProvider = 'proxy';
          }
          return merged;
        })(),
      };
    }

    if (!user) {
      const v3 = await AsyncStorage.getItem(LEGACY_STORAGE_KEY_V3);
      if (v3) {
        const legacy = JSON.parse(v3) as { decks?: Deck[]; cards?: Array<Partial<Card>> };
        return {
          decks: Array.isArray(legacy.decks) ? legacy.decks : [],
          cards: Array.isArray(legacy.cards) ? normalizeCards(legacy.cards) : [],
          stats: cleanStats,
          settings: defaultSettings,
        };
      }
    }
  } catch {
    // Fall back to empty state if storage is unavailable.
  }

  return {
    decks: [],
    cards: [],
    sources: [],
    stats: cleanStats,
    settings: defaultSettings,
  };
}

export async function saveAppState(
  state: SavedAppState,
  user?: AuthUser | null
): Promise<void> {
  try {
    await AsyncStorage.setItem(accountKey(user), JSON.stringify(state));
  } catch {
    // Best-effort persistence.
  }
}
