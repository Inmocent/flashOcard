export type Language = 'Russian' | 'Kazakh' | 'English' | 'Other';
export type DeckType = 'vocab' | 'terminology';
export type SourceKind = 'photo' | 'pdf' | 'docx' | 'file' | 'url' | 'youtube' | 'text';
export type GroundingMode = 'strict' | 'enrich';
export type DefinitionLang = 'en' | 'ru' | 'kz';
export type Tab = 'home' | 'study' | 'quests' | 'settings';
export type Screen =
  | 'home'
  | 'deck'
  | 'import'
  | 'manual'
  | 'flashcards'
  | 'match'
  | 'quiz';

export type AiProvider = 'proxy' | 'gemini' | 'openrouter';
export type ThemePreference = 'auto' | 'dark' | 'light';
export type AppLocale = 'en' | 'ru';

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: string;
};

export type Deck = {
  id: string;
  title: string;
  language: Language;
  deckType?: DeckType;
  color: string;
  createdAt: string;
  bestMatchScore?: number;
  bestMatchTimeSec?: number;
  iconName?: string;
  iconImageUrl?: string | null;
  coverPresetId?: string | null;
  coverImageUrl?: string | null;
};

export type DeckSource = {
  id: string;
  deckId: string;
  kind: SourceKind;
  title: string;
  url?: string;
  summary: string;
  extractedText: string;
  cardCount: number;
  createdAt: string;
};

export type Card = {
  id: string;
  deckId: string;
  term: string;
  pronunciation?: string;
  translation: string;
  translationRu?: string;
  translationKz?: string;
  context?: string;
  topic?: string;
  sourceId?: string;
  sourceTitle?: string;
  matchText?: string;
  quizDistractors?: string[];
  dueAt: number;
  interval: number;
  ease?: number;
  streak: number;
  mastery: number;
  lapses?: number;
};

export type Confidence = 'high' | 'medium' | 'low';

export type ScanCandidate = {
  id: string;
  term: string;
  pronunciation?: string;
  pronunciationIpa?: string;
  translation: string;
  translationRu?: string;
  translationKz?: string;
  context?: string;
  topic?: string;
  matchText?: string;
  quizDistractors?: string[];
  selected: boolean;
  confidence: Confidence;
  note?: string;
};

export type SkipReason =
  | 'missing_translation'
  | 'unclear'
  | 'duplicate'
  | 'non_vocab';

export type SkippedItem = {
  id: string;
  rawText: string;
  reason: SkipReason;
  detail: string;
  partialTerm?: string;
  partialTranslation?: string;
  rescued?: boolean;
};

export type ScanReport = {
  source: 'proxy' | 'gemini' | 'openrouter' | 'ocr' | 'text';
  modelUsed?: string;
  deckType?: DeckType;
  sourceKind?: SourceKind;
  sourceTitle?: string;
  sourceUrl?: string;
  sourceText?: string;
  suggestedDeckTitle: string;
  detectedLanguage: Language;
  overallSummary: string;
  totalLinesFound: number;
  candidates: ScanCandidate[];
  skipped: SkippedItem[];
  rawText: string;
  warnings: string[];
};

export type QuestKind = 'match_pairs' | 'combo_streak' | 'review_cards';

export type DailyQuest = {
  id: string;
  kind: QuestKind;
  title: string;
  target: number;
  progress: number;
  rewardXp: number;
  rewardGems: number;
  claimed: boolean;
};

export type SessionRecord = {
  id: string;
  mode: 'match' | 'flashcards' | 'quiz';
  deckTitle: string;
  score: number;
  accuracy: number;
  cardsCount: number;
  durationSec: number;
  xpEarned: number;
  dateIso: string;
};

export type GroupPeer = {
  id: string;
  name: string;
  weeklyXp: number;
  dailyStreak: number;
  bestCombo: number;
  updatedAt: string;
};

export type ProfileStats = {
  displayName: string;
  email?: string;
  joinedAt?: string;
  coverPresetId?: string;
  coverImageUrl?: string | null;
  avatarImageUrl?: string | null;
  xp: number;
  weeklyXp: number;
  weekKey: string | null;
  dailyXp: number;
  dailyGoal: number;
  dailyStreak: number;
  lastActiveDate: string | null;
  gems: number;
  streakFreezes: number;
  bestMatchCombo: number;
  bestQuizAccuracy: number;
  totalMatchesCompleted: number;
  totalSessionsStarted: number;
  totalSessionsCompleted: number;
  totalCardsStudied: number;
  totalStudySeconds: number;
  totalScansCompleted: number;
  activityByDate: Record<string, number>;
  recentSessions: SessionRecord[];
  unlockedBadges: string[];
  dailyQuests: DailyQuest[];
  questsDate: string | null;
  groupPeers: GroupPeer[];
  invitePin: string | null;
};

export type AppSettings = {
  appLanguage: 'English' | 'Русский';
  themePreference: ThemePreference;
  reviewBeforeSave: boolean;
  aiProvider: AiProvider;
  aiProxyUrl: string;
  accessWebhookUrl: string;
  geminiApiKey: string;
  openRouterApiKey: string;
  soundEnabled: boolean;
};

export type SavedAppState = {
  decks: Deck[];
  cards: Card[];
  sources?: DeckSource[];
  stats: ProfileStats;
  settings: AppSettings;
};
