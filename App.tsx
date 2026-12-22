import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/inter';
import {
  JetBrainsMono_500Medium,
  JetBrainsMono_700Bold,
} from '@expo-google-fonts/jetbrains-mono';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { ActivityHeatmap } from './src/components/ActivityHeatmap';
import { AuthScreen } from './src/screens/AuthScreen';
import {
  DeckScreen,
  ManualCardScreen,
} from './src/screens/DeckAndManualScreens';
import { ImportReportScreen } from './src/screens/ImportReportScreen';
import { MatchScreen } from './src/screens/MatchScreen';
import { QuestsAndLeagueScreen } from './src/screens/QuestsAndLeagueScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { FlashcardsScreen, QuizScreen } from './src/screens/StudyScreens';
import {
  analyzeSourceWithGemini,
  analyzeSourceWithProxy,
  CardExplanationResult,
  explainCardWithAi,
} from './src/services/scanner';
import {
  defaultSettings,
  defaultStats,
  loadAppState,
  saveAppState,
} from './src/storage';
import {
  COVER_PRESETS,
  deckColors,
  LANGUAGES,
  radii,
  spacing,
  typography,
} from './src/theme';
import {
  AppSettings,
  AuthUser,
  Card,
  Deck,
  DeckSource,
  DeckType,
  Language,
  ProfileStats,
  ScanReport,
  Screen,
  SourceKind,
  Tab,
  ThemePreference,
} from './src/types';
import {
  loadActiveUser,
  loadStoredUsers,
  signOutUser,
} from './src/utils/auth';
import {
  advanceQuestProgress,
  awardXp,
  boostCardFromGame,
  buildWeightedWeakQuiz,
  buyStreakFreeze,
  calculateLevel,
  claimQuestReward,
  evaluateUnlockedBadges,
  getDateKey,
  incrementDailyActivity,
  isCardDue,
  makeId,
  RecallGrade,
  recordSessionActivity,
  scheduleCard,
  STREAK_FREEZE_COST,
} from './src/utils/gamification';
import { hapticSelection } from './src/utils/haptics';
import { getStrings } from './src/utils/i18n';
import { useAppTheme } from './src/utils/useAppTheme';

const SESSION_CARD_CAP = 20;

export default function App() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    JetBrainsMono_500Medium,
    JetBrainsMono_700Bold,
  });

  return (
    <SafeAreaProvider>
      <AppShell fontsLoaded={fontsLoaded} />
    </SafeAreaProvider>
  );
}

function AppShell({ fontsLoaded }: { fontsLoaded: boolean }) {
  const insets = useSafeAreaInsets();

  const [hydrated, setHydrated] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [hasExistingAccounts, setHasExistingAccounts] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [screen, setScreen] = useState<Screen>('home');

  const [decks, setDecks] = useState<Deck[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [sources, setSources] = useState<DeckSource[]>([]);
  const [stats, setStats] = useState<ProfileStats>(defaultStats);
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);

  const [selectedDeckId, setSelectedDeckId] = useState<string>('');
  const [importInitialMode, setImportInitialMode] = useState<'new' | 'existing'>('new');
  const [pendingImportReport, setPendingImportReport] = useState<ScanReport | null>(
    null
  );
  const [extractingSourceId, setExtractingSourceId] = useState<string | null>(
    null
  );
  const [deckSearch, setDeckSearch] = useState('');

  const [showDeckForm, setShowDeckForm] = useState(false);
  const [newDeckName, setNewDeckName] = useState('');
  const [newDeckLanguage, setNewDeckLanguage] = useState<Language>('Russian');

  const [manualTerm, setManualTerm] = useState('');
  const [manualPronunciation, setManualPronunciation] = useState('');
  const [manualTranslation, setManualTranslation] = useState('');

  const [sessionCards, setSessionCards] = useState<Card[]>([]);
  const [flashReturnScreen, setFlashReturnScreen] = useState<Screen>('deck');
  const [quizMeta, setQuizMeta] = useState<{
    title: string;
    subtitle: string;
    returnScreen: Screen;
  }>({
    title: 'Quiz',
    subtitle: '',
    returnScreen: 'deck',
  });

  const theme = useAppTheme(settings.themePreference);
  const strings = useMemo(
    () => getStrings(settings.appLanguage),
    [settings.appLanguage]
  );

  const hydrateForUser = useCallback(async (user: AuthUser | null) => {
    const loaded = await loadAppState(user);
    setDecks(loaded.decks);
    setCards(loaded.cards);
    setSources(loaded.sources ?? []);
    setStats(loaded.stats);
    setSettings(loaded.settings);
    setSelectedDeckId(loaded.decks[0]?.id ?? '');
  }, []);

  useEffect(() => {
    Promise.all([loadActiveUser(), loadStoredUsers()]).then(
      async ([active, allUsers]) => {
        setHasExistingAccounts(allUsers.length > 0);
        setAuthUser(active);
        if (active) {
          await hydrateForUser(active);
        }
        setHydrated(true);
      }
    );
  }, [hydrateForUser]);

  useEffect(() => {
    if (!hydrated || !authUser) return;
    saveAppState({ decks, cards, sources, stats, settings }, authUser);
  }, [hydrated, authUser, decks, cards, sources, stats, settings]);

  // Android hardware back button handling so pressing Back never exits mid-session.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showDeckForm) {
        setShowDeckForm(false);
        return true;
      }
      if (screen === 'manual') {
        setScreen('deck');
        return true;
      }
      if (screen === 'flashcards') {
        setScreen(flashReturnScreen);
        return true;
      }
      if (screen === 'quiz') {
        setScreen(quizMeta.returnScreen);
        return true;
      }
      if (screen === 'match') {
        setScreen('deck');
        return true;
      }
      if (screen === 'import' || screen === 'deck') {
        setScreen('home');
        return true;
      }
      if (tab !== 'home') {
        setTab('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [showDeckForm, screen, tab, flashReturnScreen, quizMeta.returnScreen]);

  const applyBadgeCheck = useCallback(
    (nextStats: ProfileStats, currentCards: Card[]): ProfileStats => {
      const { newlyUnlocked, nextBadges } = evaluateUnlockedBadges(
        nextStats,
        currentCards
      );
      if (newlyUnlocked.length > 0) {
        const names = newlyUnlocked.map((b) => b.title).join(', ');
        setTimeout(() => {
          Alert.alert('Badge unlocked', names);
        }, 350);
      }
      return { ...nextStats, unlockedBadges: nextBadges };
    },
    []
  );

  const selectedDeck = decks.find((d) => d.id === selectedDeckId) ?? decks[0];
  const selectedDeckCards = useMemo(
    () => cards.filter((c) => c.deckId === selectedDeckId),
    [cards, selectedDeckId]
  );
  const selectedDeckSources = useMemo(
    () => sources.filter((s) => s.deckId === selectedDeckId),
    [sources, selectedDeckId]
  );
  const dueCards = useMemo(() => cards.filter((c) => isCardDue(c)), [cards]);
  const weakCardsCount = useMemo(
    () => cards.filter((c) => (c.mastery ?? 0) < 60 || (c.lapses ?? 0) > 0).length,
    [cards]
  );
  const filteredDecks = useMemo(() => {
    const q = deckSearch.trim().toLowerCase();
    if (!q) return decks;
    return decks.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.language.toLowerCase().includes(q)
    );
  }, [decks, deckSearch]);

  const levelInfo = useMemo(() => calculateLevel(stats.xp), [stats.xp]);
  const dailyGoalPct = Math.min(
    100,
    Math.round((stats.dailyXp / Math.max(1, stats.dailyGoal)) * 100)
  );
  const claimableQuestsCount = useMemo(
    () => stats.dailyQuests.filter((q) => !q.claimed && q.progress >= q.target).length,
    [stats.dailyQuests]
  );

  const openDeck = useCallback((deckId: string) => {
    hapticSelection();
    setSelectedDeckId(deckId);
    setScreen('deck');
  }, []);

  const createDeck = useCallback(() => {
    const title = newDeckName.trim();
    if (!title) return;
    const deck: Deck = {
      id: makeId(),
      title,
      language: newDeckLanguage,
      color: deckColors[decks.length % deckColors.length],
      createdAt: 'today',
    };
    setDecks((prev) => [...prev, deck]);
    setNewDeckName('');
    setShowDeckForm(false);
    openDeck(deck.id);
  }, [newDeckName, newDeckLanguage, decks.length, openDeck]);

  const beginImport = useCallback((mode: 'new' | 'existing') => {
    hapticSelection();
    setPendingImportReport(null);
    setImportInitialMode(mode);
    setScreen('import');
  }, []);

  const handleConfirmImport = useCallback(
    (params: {
      mode: 'new' | 'existing';
      existingDeckId: string;
      newDeckTitle: string;
      newDeckLanguage: Language;
      newDeckType: DeckType;
      newDeckColor: string;
      sourceMeta?: {
        kind: SourceKind;
        title: string;
        url?: string;
        summary: string;
        extractedText: string;
      };
      cardsToAdd: Array<{
        term: string;
        pronunciation?: string;
        translation: string;
        translationRu?: string;
        translationKz?: string;
        context?: string;
        topic?: string;
        matchText?: string;
        quizDistractors?: string[];
      }>;
    }) => {
      let targetId = params.existingDeckId;

      if (params.mode === 'new') {
        targetId = makeId();
        const newDeck: Deck = {
          id: targetId,
          title: params.newDeckTitle,
          language: params.newDeckLanguage,
          deckType: params.newDeckType,
          color: params.newDeckColor,
          createdAt: 'today',
        };
        setDecks((prev) => [newDeck, ...prev]);
      }

      let createdSourceId: string | undefined;
      if (params.sourceMeta) {
        createdSourceId = makeId();
        const newSource: DeckSource = {
          id: createdSourceId,
          deckId: targetId,
          kind: params.sourceMeta.kind,
          title: params.sourceMeta.title,
          url: params.sourceMeta.url,
          summary: params.sourceMeta.summary,
          extractedText: params.sourceMeta.extractedText.slice(0, 24000),
          cardCount: params.cardsToAdd.length,
          createdAt: getDateKey(),
        };
        setSources((prev) => [newSource, ...prev]);
      }

      const newCards: Card[] = params.cardsToAdd.map((item) => ({
        id: makeId(),
        deckId: targetId,
        term: item.term,
        pronunciation: item.pronunciation,
        translation: item.translation,
        translationRu: item.translationRu,
        translationKz: item.translationKz,
        context: item.context,
        topic: item.topic,
        sourceId: createdSourceId,
        sourceTitle: params.sourceMeta?.title,
        matchText: item.matchText,
        quizDistractors: item.quizDistractors,
        dueAt: 0,
        interval: 0,
        ease: 2.5,
        streak: 0,
        mastery: 0,
        lapses: 0,
      }));

      const nextCards = [...cards, ...newCards];
      setCards(nextCards);
      setPendingImportReport(null);
      setStats((prev) => {
        const progressed = awardXp(
          { ...prev, totalScansCompleted: prev.totalScansCompleted + 1 },
          15,
          10
        );
        return applyBadgeCheck(progressed, nextCards);
      });
      setSelectedDeckId(targetId);
      setScreen('deck');
    },
    [cards, applyBadgeCheck]
  );

  const handleDeleteSource = useCallback((sourceId: string) => {
    setSources((prev) => prev.filter((s) => s.id !== sourceId));
  }, []);

  const handleExtractMoreFromSource = useCallback(
    async (src: DeckSource) => {
      if (!src.extractedText.trim() || extractingSourceId) return;
      const deckObj = decks.find((d) => d.id === src.deckId);
      const deckCards = cards.filter((c) => c.deckId === src.deckId);
      const mode: DeckType = deckObj?.deckType || 'terminology';
      setExtractingSourceId(src.id);
      try {
        const hasProxy = settings.aiProxyUrl.trim().length > 0;
        const hasGemini = settings.geminiApiKey.trim().length > 0;
        let nextReport: ScanReport;
        if (hasProxy && (settings.aiProvider === 'proxy' || !hasGemini)) {
          nextReport = await analyzeSourceWithProxy({
            sourceKind: 'text',
            extractionMode: mode,
            grounding: 'strict',
            text: src.extractedText,
            fileName: src.title,
            proxyUrl: settings.aiProxyUrl,
            userEmail: authUser?.email,
            userName: authUser?.name,
            existingCards: deckCards,
          });
        } else if (hasGemini) {
          nextReport = await analyzeSourceWithGemini({
            sourceKind: 'text',
            extractionMode: mode,
            grounding: 'strict',
            text: src.extractedText,
            fileName: src.title,
            geminiApiKey: settings.geminiApiKey,
            existingCards: deckCards,
          });
        } else {
          Alert.alert(
            'AI not configured',
            'Connect Managed AI Proxy or a Gemini key in Settings.'
          );
          return;
        }
        nextReport.sourceKind = src.kind;
        nextReport.sourceTitle = src.title;
        nextReport.sourceUrl = src.url;
        setPendingImportReport(nextReport);
        setImportInitialMode('existing');
        setSelectedDeckId(src.deckId);
        setScreen('import');
      } catch (err) {
        Alert.alert(
          'Could not extract more terms',
          err instanceof Error ? err.message : 'Please try again.'
        );
      } finally {
        setExtractingSourceId(null);
      }
    },
    [
      extractingSourceId,
      decks,
      cards,
      settings.aiProxyUrl,
      settings.geminiApiKey,
      settings.aiProvider,
      authUser?.email,
      authUser?.name,
    ]
  );

  const handleExplainCard = useCallback(
    async (card: Card): Promise<CardExplanationResult> => {
      const matchedSource =
        (card.sourceId
          ? sources.find((s) => s.id === card.sourceId)
          : undefined) ?? sources.find((s) => s.deckId === card.deckId);
      return explainCardWithAi({
        term: card.term,
        definition: card.translation,
        context: card.context,
        sourceTitle: card.sourceTitle || matchedSource?.title,
        sourceText: matchedSource?.extractedText,
        appLanguage: settings.appLanguage,
        aiProvider: settings.aiProvider,
        proxyUrl: settings.aiProxyUrl,
        geminiApiKey: settings.geminiApiKey,
        userEmail: authUser?.email,
      });
    },
    [
      sources,
      settings.appLanguage,
      settings.aiProvider,
      settings.aiProxyUrl,
      settings.geminiApiKey,
      authUser?.email,
    ]
  );

  const handleSaveManualCard = useCallback(() => {
    if (!manualTerm.trim() || !manualTranslation.trim()) {
      Alert.alert('Complete both sides', 'Enter term and translation.');
      return;
    }
    const newCard: Card = {
      id: makeId(),
      deckId: selectedDeckId,
      term: manualTerm.trim(),
      pronunciation: manualPronunciation.trim() || undefined,
      translation: manualTranslation.trim(),
      dueAt: 0,
      interval: 0,
      ease: 2.5,
      streak: 0,
      mastery: 0,
      lapses: 0,
    };
    setCards((prev) => [...prev, newCard]);
    setManualTerm('');
    setManualPronunciation('');
    setManualTranslation('');
    setScreen('deck');
  }, [manualTerm, manualPronunciation, manualTranslation, selectedDeckId]);

  const startFlashcards = useCallback(
    (deckId = selectedDeckId) => {
      const deckItems = cards.filter((c) => c.deckId === deckId);
      if (!deckItems.length) {
        Alert.alert('No cards yet', 'Add cards first.');
        return;
      }
      const due = deckItems.filter((c) => isCardDue(c));
      setSelectedDeckId(deckId);
      setFlashReturnScreen('deck');
      setSessionCards((due.length ? due : deckItems).slice(0, SESSION_CARD_CAP));
      setScreen('flashcards');
    },
    [cards, selectedDeckId]
  );

  const startReviewAllDue = useCallback(() => {
    if (!cards.length) {
      Alert.alert('No cards yet', 'Create or scan a deck first.');
      return;
    }
    const queue = dueCards.length ? dueCards : cards;
    setFlashReturnScreen('home');
    setSessionCards(queue.slice(0, SESSION_CARD_CAP));
    setScreen('flashcards');
  }, [cards, dueCards]);

  const startAllDecksWeakQuiz = useCallback(() => {
    if (cards.length < 2) {
      Alert.alert('Add more cards', 'Quiz needs at least 2 cards.');
      return;
    }
    const weighted = buildWeightedWeakQuiz(cards, 10);
    setSessionCards(weighted);
    setQuizMeta({
      title: strings.quizAllTitle,
      subtitle: strings.quizAllSub,
      returnScreen: 'home',
    });
    setScreen('quiz');
  }, [cards, strings.quizAllTitle, strings.quizAllSub]);

  const startMatch = useCallback(
    (deckId = selectedDeckId) => {
      const deckItems = cards.filter((c) => c.deckId === deckId);
      if (deckItems.length < 2) {
        Alert.alert('Need 2+ cards', 'Match requires at least 2 cards.');
        return;
      }
      setSelectedDeckId(deckId);
      setScreen('match');
    },
    [cards, selectedDeckId]
  );

  const startQuiz = useCallback(
    (deckId = selectedDeckId) => {
      const deckItems = cards.filter((c) => c.deckId === deckId);
      if (!deckItems.length) {
        Alert.alert('No cards yet', 'Add cards first.');
        return;
      }
      const deckObj = decks.find((d) => d.id === deckId);
      setSelectedDeckId(deckId);
      setSessionCards(
        [...deckItems].sort(() => Math.random() - 0.5).slice(0, SESSION_CARD_CAP)
      );
      setQuizMeta({
        title: deckObj ? deckObj.title : strings.quizMode,
        subtitle: strings.quizPickSub,
        returnScreen: 'deck',
      });
      setScreen('quiz');
    },
    [cards, decks, selectedDeckId, strings.quizMode, strings.quizPickSub]
  );

  const handleGradeFlashcard = useCallback((cardId: string, grade: RecallGrade) => {
    setCards((prev) =>
      prev.map((c) => (c.id === cardId ? scheduleCard(c, grade) : c))
    );
    setStats((prev) =>
      incrementDailyActivity(
        advanceQuestProgress(prev, 'review_cards', 1, 'increment'),
        1
      )
    );
  }, []);

  const handleGameCardResult = useCallback((cardId: string, correct: boolean) => {
    setCards((prev) =>
      prev.map((c) => (c.id === cardId ? boostCardFromGame(c, correct) : c))
    );
    setStats((prev) => incrementDailyActivity(prev, 1));
  }, []);

  const handleQuizFinish = useCallback(
    (score: number, xpEarned: number, durationSec: number) => {
      const accuracy = sessionCards.length
        ? Math.round((score / sessionCards.length) * 100)
        : 100;
      setStats((prev) => {
        let next = awardXp(prev, xpEarned, 5);
        next = advanceQuestProgress(
          next,
          'review_cards',
          sessionCards.length,
          'increment'
        );
        next = recordSessionActivity(next, {
          mode: 'quiz',
          deckTitle: quizMeta.title,
          score,
          accuracy,
          cardsCount: sessionCards.length,
          durationSec,
          xpEarned,
          skipHeatmapIncrement: true,
        });
        return applyBadgeCheck(next, cards);
      });
    },
    [sessionCards.length, quizMeta.title, cards, applyBadgeCheck]
  );

  const handleFlashcardFinish = useCallback(
    (rememberedCount: number, xpEarned: number, durationSec: number) => {
      const accuracy = sessionCards.length
        ? Math.round((rememberedCount / sessionCards.length) * 100)
        : 100;
      setStats((prev) => {
        let next = awardXp(prev, xpEarned, 5);
        next = recordSessionActivity(next, {
          mode: 'flashcards',
          deckTitle:
            flashReturnScreen === 'home'
              ? strings.homeTitle
              : selectedDeck?.title ?? 'Deck',
          score: rememberedCount,
          accuracy,
          cardsCount: sessionCards.length,
          durationSec,
          xpEarned,
          skipHeatmapIncrement: true,
        });
        return applyBadgeCheck(next, cards);
      });
    },
    [
      sessionCards.length,
      flashReturnScreen,
      selectedDeck?.title,
      strings.homeTitle,
      cards,
      applyBadgeCheck,
    ]
  );

  const handleCompleteMatch = useCallback(
    (result: {
      xpEarned: number;
      gemsEarned: number;
      score: number;
      accuracy: number;
      timeSec: number;
      bestStreak: number;
      pairsMatched: number;
      deckId: string;
    }) => {
      const deckTitle =
        decks.find((d) => d.id === result.deckId)?.title ?? 'Deck';

      setStats((prev) => {
        let next = awardXp(prev, result.xpEarned, result.gemsEarned);
        next = {
          ...next,
          bestMatchCombo: Math.max(next.bestMatchCombo, result.bestStreak),
          totalMatchesCompleted: next.totalMatchesCompleted + 1,
        };
        next = advanceQuestProgress(
          next,
          'match_pairs',
          result.pairsMatched,
          'increment'
        );
        next = advanceQuestProgress(
          next,
          'combo_streak',
          result.bestStreak,
          'max'
        );
        next = recordSessionActivity(next, {
          mode: 'match',
          deckTitle,
          score: result.score,
          accuracy: result.accuracy,
          cardsCount: result.pairsMatched,
          durationSec: result.timeSec,
          xpEarned: result.xpEarned,
        });
        return applyBadgeCheck(next, cards);
      });

      setDecks((prev) =>
        prev.map((d) => {
          if (d.id !== result.deckId) return d;
          const isBetter =
            d.bestMatchScore === undefined || result.score > d.bestMatchScore;
          if (!isBetter) return d;
          return {
            ...d,
            bestMatchScore: result.score,
            bestMatchTimeSec: result.timeSec,
          };
        })
      );
    },
    [decks, cards, applyBadgeCheck]
  );

  const handleUpdateCard = useCallback(
    (
      cardId: string,
      patch: {
        term: string;
        pronunciation?: string;
        translation: string;
        translationRu?: string;
        translationKz?: string;
        matchText?: string;
        context?: string;
        topic?: string;
      }
    ) => {
      setCards((prev) =>
        prev.map((c) => (c.id === cardId ? { ...c, ...patch } : c))
      );
    },
    []
  );

  const handleDeleteCard = useCallback((cardId: string) => {
    setCards((prev) => prev.filter((c) => c.id !== cardId));
  }, []);

  const handleUpdateDeckStyle = useCallback(
    (
      deckId: string,
      patch: {
        color?: string;
        iconName?: string;
        iconImageUrl?: string | null;
        coverPresetId?: string | null;
        coverImageUrl?: string | null;
      }
    ) => {
      setDecks((prev) =>
        prev.map((d) => (d.id === deckId ? { ...d, ...patch } : d))
      );
    },
    []
  );

  const handleClaimQuest = useCallback(
    (questId: string) => {
      setStats((prev) => applyBadgeCheck(claimQuestReward(prev, questId), cards));
    },
    [cards, applyBadgeCheck]
  );

  const handleBuyFreeze = useCallback(() => {
    const res = buyStreakFreeze(stats);
    if (!res.ok) {
      Alert.alert(
        'Need more Gems',
        `${STREAK_FREEZE_COST} Gems required.`
      );
      return;
    }
    setStats(res.stats);
  }, [stats]);

  const handleAuthenticated = useCallback(async (user: AuthUser) => {
    setAuthUser(user);
    setHasExistingAccounts(true);
    const loaded = await loadAppState(user);
    setDecks(loaded.decks);
    setCards(loaded.cards);
    setSources(loaded.sources ?? []);
    setStats({
      ...loaded.stats,
      displayName: user.name,
      email: user.email,
    });
    setSettings(loaded.settings);
    setSelectedDeckId(loaded.decks[0]?.id ?? '');
    setScreen('home');
    setTab('home');
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    setAuthUser(null);
    setScreen('home');
    setTab('home');
  }, []);

  const cycleTheme = useCallback(() => {
    hapticSelection();
    setSettings((prev) => {
      const next: ThemePreference =
        prev.themePreference === 'dark' ? 'light' : 'dark';
      return { ...prev, themePreference: next };
    });
  }, []);

  if (!fontsLoaded || !hydrated) {
    return <View style={[styles.safe, { backgroundColor: theme.background }]} />;
  }

  if (!authUser) {
    return (
      <>
        <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
        <AuthScreen
          hasExistingAccounts={hasExistingAccounts}
          onAuthenticated={handleAuthenticated}
        />
      </>
    );
  }

  const statusBarStyle = theme.mode === 'dark' ? 'light' : 'dark';

  if (screen === 'deck' && selectedDeck) {
    return (
      <>
        <StatusBar style={statusBarStyle} />
        <DeckScreen
          deck={selectedDeck}
          cards={selectedDeckCards}
          sources={selectedDeckSources}
          extractingSourceId={extractingSourceId}
          themePreference={settings.themePreference}
          strings={strings}
          onBack={() => setScreen('home')}
          onImportIntoDeck={() => beginImport('existing')}
          onManual={() => {
            setManualTerm('');
            setManualPronunciation('');
            setManualTranslation('');
            setScreen('manual');
          }}
          onFlashcards={() => startFlashcards(selectedDeck.id)}
          onMatch={() => startMatch(selectedDeck.id)}
          onQuiz={() => startQuiz(selectedDeck.id)}
          onUpdateCard={handleUpdateCard}
          onDeleteCard={handleDeleteCard}
          onUpdateDeckStyle={handleUpdateDeckStyle}
          onExtractMoreFromSource={handleExtractMoreFromSource}
          onDeleteSource={handleDeleteSource}
        />
      </>
    );
  }

  if (screen === 'import') {
    return (
      <>
        <StatusBar style={statusBarStyle} />
        <ImportReportScreen
          decks={decks}
          cards={cards}
          initialDeckId={selectedDeckId}
          initialMode={importInitialMode}
          initialReport={pendingImportReport}
          userEmail={authUser.email}
          userName={authUser.name}
          aiProvider={settings.aiProvider}
          aiProxyUrl={settings.aiProxyUrl}
          geminiApiKey={settings.geminiApiKey}
          openRouterApiKey={settings.openRouterApiKey}
          themePreference={settings.themePreference}
          strings={strings}
          onBack={() => {
            setPendingImportReport(null);
            setScreen('home');
          }}
          onConfirmSave={handleConfirmImport}
        />
      </>
    );
  }

  if (screen === 'manual' && selectedDeck) {
    return (
      <>
        <StatusBar style={statusBarStyle} />
        <ManualCardScreen
          deck={selectedDeck}
          term={manualTerm}
          pronunciation={manualPronunciation}
          translation={manualTranslation}
          themePreference={settings.themePreference}
          strings={strings}
          onBack={() => setScreen('deck')}
          onTerm={setManualTerm}
          onPronunciation={setManualPronunciation}
          onTranslation={setManualTranslation}
          onSave={handleSaveManualCard}
        />
      </>
    );
  }

  if (screen === 'flashcards') {
    return (
      <>
        <StatusBar style={statusBarStyle} />
        <FlashcardsScreen
          cards={sessionCards}
          deckType={selectedDeck?.deckType}
          themePreference={settings.themePreference}
          strings={strings}
          onGrade={handleGradeFlashcard}
          onFinish={handleFlashcardFinish}
          onBack={() => setScreen(flashReturnScreen)}
          onExplainCard={handleExplainCard}
        />
      </>
    );
  }

  if (screen === 'match' && selectedDeck) {
    return (
      <>
        <StatusBar style={statusBarStyle} />
        <MatchScreen
          deck={selectedDeck}
          allDeckCards={selectedDeckCards}
          soundEnabled={settings.soundEnabled}
          themePreference={settings.themePreference}
          strings={strings}
          onToggleSound={() =>
            setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
          }
          onBack={() => setScreen('deck')}
          onCardResult={handleGameCardResult}
          onCompleteMatch={handleCompleteMatch}
        />
      </>
    );
  }

  if (screen === 'quiz') {
    return (
      <>
        <StatusBar style={statusBarStyle} />
        <QuizScreen
          cards={sessionCards}
          distractorPool={cards}
          quizTitle={quizMeta.title}
          quizSubtitle={quizMeta.subtitle}
          themePreference={settings.themePreference}
          strings={strings}
          onCardResult={handleGameCardResult}
          onFinish={handleQuizFinish}
          onBack={() => setScreen(quizMeta.returnScreen)}
        />
      </>
    );
  }

  const avatarLetter = (stats.displayName.trim()[0] || 'E').toUpperCase();
  const navBottomPad = Math.max(spacing.xs, insets.bottom);

  return (
    <View
      style={[
        styles.safe,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <StatusBar style={statusBarStyle} />
      <View style={styles.shell}>
        {/* TOP BAR */}
        <View style={styles.topbar}>
          <View style={styles.grow}>
            <Text style={[styles.kicker, { color: theme.textMuted }]}>
              LVL {levelInfo.level} · {stats.xp} XP
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              style={[styles.heading, { color: theme.text }]}
            >
              {tab === 'home'
                ? strings.homeTitle
                : tab === 'study'
                ? strings.playTitle
                : tab === 'quests'
                ? strings.questsTitle
                : strings.profileTitle}
            </Text>
          </View>

          <View style={styles.topStatsRow}>
            <View
              accessibilityLabel={`${stats.dailyStreak} day streak`}
              style={[
                styles.statChip,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Ionicons name="flame" size={16} color={theme.warningIcon} />
              <Text style={[styles.statChipText, { color: theme.text }]}>
                {stats.dailyStreak}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Toggle dark or light theme"
              style={[
                styles.themeBtn,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              onPress={cycleTheme}
            >
              <Ionicons
                name={theme.mode === 'dark' ? 'sunny-outline' : 'moon-outline'}
                size={18}
                color={theme.accentText}
              />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open profile"
              style={[styles.avatar, { backgroundColor: theme.accentSoft }]}
              onPress={() => {
                hapticSelection();
                setTab('settings');
              }}
            >
              {stats.avatarImageUrl ? (
                <Image
                  source={{ uri: stats.avatarImageUrl }}
                  style={styles.avatarImg}
                />
              ) : (
                <Text style={[styles.avatarText, { color: theme.accentText }]}>
                  {avatarLetter}
                </Text>
              )}
            </Pressable>
          </View>
        </View>

        {tab === 'home' && (
          <ScrollView
            contentContainerStyle={[
              styles.scroll,
              decks.length === 0 && styles.emptyScrollCenter,
              { paddingBottom: 88 + navBottomPad },
            ]}
            keyboardShouldPersistTaps="handled"
          >
            {decks.length === 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={strings.emptyDecksTitle}
                style={[
                  styles.emptyCreateCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
                onPress={() => {
                  hapticSelection();
                  setShowDeckForm(true);
                }}
              >
                <View style={styles.emptyIconWrap}>
                  <Ionicons
                    name="albums-outline"
                    size={54}
                    color={theme.text}
                  />
                  <View
                    style={[
                      styles.emptyPlusBadge,
                      {
                        backgroundColor: theme.accent,
                        borderColor: theme.surface,
                      },
                    ]}
                  >
                    <Ionicons name="add" size={18} color={theme.onAccent} />
                  </View>
                </View>
                <Text style={[styles.emptyCreateTitle, { color: theme.text }]}>
                  {strings.emptyDecksTitle}
                </Text>
                <Text style={[styles.emptyCreateSub, { color: theme.textMuted }]}>
                  {strings.emptyDecksSub}
                </Text>
              </Pressable>
            ) : (
              <>
                {/* MONKEYTYPE ACTIVITY HEATMAP + DAILY REVIEW FOCUS */}
                <View
                  style={[
                    styles.focusCard,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  <View style={styles.focusHeaderRow}>
                    <View style={styles.grow}>
                      <Text style={[styles.focusTitle, { color: theme.text }]}>
                        {strings.cardsDue(dueCards.length)}
                      </Text>
                      <Text style={[styles.focusSub, { color: theme.textMuted }]}>
                        {strings.dailyGoalLine(stats.dailyXp, stats.dailyGoal)}
                      </Text>
                    </View>
                    <Text style={[styles.focusPct, { color: theme.accentText }]}>
                      {dailyGoalPct}%
                    </Text>
                  </View>

                  <View
                    style={[styles.dailyBarTrack, { backgroundColor: theme.surfaceMuted }]}
                  >
                    <View
                      style={[
                        styles.dailyBarFill,
                        { width: `${dailyGoalPct}%`, backgroundColor: theme.accent },
                      ]}
                    />
                  </View>

                  <View style={styles.heatmapWrap}>
                    <ActivityHeatmap
                      activityByDate={stats.activityByDate ?? {}}
                      theme={theme}
                      strings={strings}
                      weeks={12}
                      compact
                      joinedAt={stats.joinedAt}
                    />
                  </View>

                  <Pressable
                    accessibilityRole="button"
                    style={[styles.primaryCta, { backgroundColor: theme.accent }]}
                    onPress={startReviewAllDue}
                  >
                    <Text style={[styles.primaryCtaText, { color: theme.onAccent }]}>
                      {strings.reviewDueBtn(dueCards.length)}
                    </Text>
                    <Ionicons name="arrow-forward" size={20} color={theme.onAccent} />
                  </Pressable>
                </View>

                {/* QUICK ACTIONS: SCAN NOTES + SMART ALL-DECKS QUIZ */}
                <View style={styles.quickGrid}>
                  <Pressable
                    accessibilityRole="button"
                    style={[
                      styles.quickCard,
                      { backgroundColor: theme.surface, borderColor: theme.border },
                    ]}
                    onPress={() => beginImport('new')}
                  >
                    <View
                      style={[
                        styles.quickIconBox,
                        { backgroundColor: theme.accentSoft },
                      ]}
                    >
                      <Ionicons
                        name="scan-outline"
                        size={22}
                        color={theme.accentText}
                      />
                    </View>
                    <Text style={[styles.quickTitle, { color: theme.text }]}>
                      {strings.scanNotesTitle}
                    </Text>
                    <Text style={[styles.quickSub, { color: theme.textMuted }]}>
                      {strings.scanNotesSub}
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    style={[
                      styles.quickCard,
                      { backgroundColor: theme.surface, borderColor: theme.border },
                    ]}
                    onPress={startAllDecksWeakQuiz}
                  >
                    <View
                      style={[
                        styles.quickIconBox,
                        { backgroundColor: theme.secondarySoft },
                      ]}
                    >
                      <Ionicons
                        name="checkbox-outline"
                        size={22}
                        color={theme.secondary}
                      />
                    </View>
                    <Text style={[styles.quickTitle, { color: theme.text }]}>
                      {strings.allDecksQuizTitle}
                    </Text>
                    <Text style={[styles.quickSub, { color: theme.textMuted }]}>
                      {strings.allDecksQuizSub(weakCardsCount)}
                    </Text>
                  </Pressable>
                </View>

                {/* DECKS HEADER WITH TONAL NEW DECK BUTTON */}
                <View style={styles.sectionHead}>
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>
                    {strings.decksSection(decks.length)}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    style={[
                      styles.newDeckPillBtn,
                      {
                        backgroundColor: theme.accentSoft,
                        borderColor: theme.accent,
                      },
                    ]}
                    onPress={() => setShowDeckForm(true)}
                  >
                    <Ionicons name="add" size={18} color={theme.accentText} />
                    <Text style={[styles.newDeckPillText, { color: theme.accentText }]}>
                      {strings.newDeckBtn}
                    </Text>
                  </Pressable>
                </View>

                {decks.length > 3 && (
                  <View
                    style={[
                      styles.searchBox,
                      { backgroundColor: theme.surface, borderColor: theme.border },
                    ]}
                  >
                    <Ionicons
                      name="search-outline"
                      size={18}
                      color={theme.textMuted}
                    />
                    <TextInput
                      value={deckSearch}
                      onChangeText={setDeckSearch}
                      placeholder={strings.searchDecks}
                      placeholderTextColor={theme.textMuted}
                      style={[styles.searchInput, { color: theme.text }]}
                    />
                  </View>
                )}

                {filteredDecks.map((deck) => {
                  const deckCards = cards.filter((c) => c.deckId === deck.id);
                  const deckDue = deckCards.filter((c) => isCardDue(c)).length;
                  const mastery = deckCards.length
                    ? Math.round(
                        deckCards.reduce((s, c) => s + (c.mastery ?? 0), 0) /
                          deckCards.length
                      )
                    : 0;
                  const coverPreset = COVER_PRESETS.find(
                    (p) => p.id === deck.coverPresetId
                  );
                  const hasCustomBg = Boolean(deck.coverImageUrl || coverPreset);
                  const deckIconName = (deck.iconName ||
                    'albums-outline') as keyof typeof Ionicons.glyphMap;

                  return (
                    <Pressable
                      key={deck.id}
                      accessibilityRole="button"
                      onPress={() => openDeck(deck.id)}
                      style={[
                        styles.deckCard,
                        {
                          backgroundColor: coverPreset?.bg ?? theme.surface,
                          borderColor: theme.border,
                          overflow: 'hidden',
                        },
                      ]}
                    >
                      {deck.coverImageUrl ? (
                        <>
                          <Image
                            source={{ uri: deck.coverImageUrl }}
                            style={StyleSheet.absoluteFillObject}
                            resizeMode="cover"
                          />
                          <View style={styles.deckCardScrim} />
                        </>
                      ) : null}
                      <View
                        style={[
                          styles.deckBadge,
                          { backgroundColor: deck.color, overflow: 'hidden' },
                        ]}
                      >
                        {deck.iconImageUrl ? (
                          <Image
                            source={{ uri: deck.iconImageUrl }}
                            style={styles.deckBadgeImg}
                            resizeMode="cover"
                          />
                        ) : (
                          <Ionicons
                            name={deckIconName}
                            size={20}
                            color="#FFFFFF"
                          />
                        )}
                      </View>
                      <View style={styles.grow}>
                        <Text
                          style={[
                            styles.deckName,
                            { color: hasCustomBg ? '#F2F1EC' : theme.text },
                          ]}
                        >
                          {deck.title}
                        </Text>
                        <Text
                          style={[
                            styles.deckMeta,
                            { color: hasCustomBg ? '#D1D0C5' : theme.textMuted },
                          ]}
                        >
                          {deck.language} · {strings.cardsCount(deckCards.length)} ·{' '}
                          {strings.masteredPct(mastery)}
                        </Text>
                        <View style={styles.deckStatusRow}>
                          <Ionicons
                            name={deckDue ? 'time-outline' : 'checkmark-circle-outline'}
                            size={14}
                            color={deckDue ? theme.warning : theme.success}
                          />
                          <Text
                            style={[
                              styles.deckStatusText,
                              { color: deckDue ? theme.warning : theme.success },
                            ]}
                          >
                            {deckDue ? strings.dueNow(deckDue) : strings.caughtUp}
                          </Text>
                        </View>
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={20}
                        color={hasCustomBg ? '#D1D0C5' : theme.textMuted}
                      />
                    </Pressable>
                  );
                })}
              </>
            )}
          </ScrollView>
        )}

        {tab === 'study' && (
          <ScrollView
            contentContainerStyle={[
              styles.scroll,
              decks.length === 0 && styles.emptyScrollCenter,
              { paddingBottom: 88 + navBottomPad },
            ]}
          >
            {decks.length === 0 ? (
              <Pressable
                accessibilityRole="button"
                style={[
                  styles.emptyCreateCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
                onPress={() => {
                  hapticSelection();
                  setShowDeckForm(true);
                }}
              >
                <View style={styles.emptyIconWrap}>
                  <Ionicons
                    name="game-controller-outline"
                    size={50}
                    color={theme.text}
                  />
                </View>
                <Text style={[styles.emptyCreateTitle, { color: theme.text }]}>
                  {strings.emptyPlayTitle}
                </Text>
                <Text style={[styles.emptyCreateSub, { color: theme.accentText }]}>
                  {strings.emptyPlayAction}
                </Text>
              </Pressable>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  style={[
                    styles.allDecksBanner,
                    { backgroundColor: theme.surface, borderColor: theme.accent },
                  ]}
                  onPress={startAllDecksWeakQuiz}
                >
              <View
                style={[styles.quickIconBox, { backgroundColor: theme.accentSoft }]}
              >
                <Ionicons
                  name="checkbox-outline"
                  size={22}
                  color={theme.accentText}
                />
              </View>
              <View style={styles.grow}>
                <Text style={[styles.deckName, { color: theme.text }]}>
                  {strings.quizAllTitle}
                </Text>
                <Text style={[styles.deckMeta, { color: theme.textMuted }]}>
                  {strings.quizAllSub}
                </Text>
              </View>
              <Ionicons
                name="arrow-forward"
                size={20}
                color={theme.accentText}
              />
            </Pressable>

            {decks.map((deck) => {
              const count = cards.filter((c) => c.deckId === deck.id).length;
              const coverPreset = COVER_PRESETS.find(
                (p) => p.id === deck.coverPresetId
              );
              const hasCustomBg = Boolean(deck.coverImageUrl || coverPreset);
              return (
                <View
                  key={deck.id}
                  style={[
                    styles.practiceDeck,
                    {
                      backgroundColor: coverPreset?.bg ?? theme.surface,
                      borderColor: theme.border,
                      overflow: 'hidden',
                    },
                  ]}
                >
                  {deck.coverImageUrl ? (
                    <>
                      <Image
                        source={{ uri: deck.coverImageUrl }}
                        style={StyleSheet.absoluteFillObject}
                        resizeMode="cover"
                      />
                      <View style={styles.deckCardScrim} />
                    </>
                  ) : null}
                  <View style={styles.practiceHead}>
                    <View style={styles.grow}>
                      <Text
                        style={[
                          styles.deckName,
                          { color: hasCustomBg ? '#F2F1EC' : theme.text },
                        ]}
                      >
                        {deck.title}
                      </Text>
                      <Text
                        style={[
                          styles.deckMeta,
                          { color: hasCustomBg ? '#D1D0C5' : theme.textMuted },
                        ]}
                      >
                        {deck.language} · {strings.cardsCount(count)}
                        {deck.bestMatchScore !== undefined
                          ? ` · ${deck.bestMatchScore} pts`
                          : ''}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      style={styles.headerActionBtn}
                      onPress={() => openDeck(deck.id)}
                    >
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={theme.accentText}
                      />
                    </Pressable>
                  </View>

                  <View style={styles.practiceActions}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => startMatch(deck.id)}
                      style={[
                        styles.miniBtn,
                        { backgroundColor: theme.warningSoft },
                      ]}
                    >
                      <Ionicons
                        name="git-compare-outline"
                        size={16}
                        color={theme.warning}
                      />
                      <Text style={[styles.miniText, { color: theme.warning }]}>
                        {strings.matchMode}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => startFlashcards(deck.id)}
                      style={[
                        styles.miniBtn,
                        { backgroundColor: theme.accentSoft },
                      ]}
                    >
                      <Ionicons
                        name="albums-outline"
                        size={16}
                        color={theme.accentText}
                      />
                      <Text style={[styles.miniText, { color: theme.accentText }]}>
                        {strings.navDecks}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => startQuiz(deck.id)}
                      style={[styles.miniBtn, { backgroundColor: theme.accent }]}
                    >
                      <Ionicons
                        name="checkbox-outline"
                        size={16}
                        color={theme.onAccent}
                      />
                      <Text style={[styles.miniText, { color: theme.onAccent }]}>
                        {strings.quizMode}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
              </>
            )}
          </ScrollView>
        )}

        {tab === 'quests' && (
          <QuestsAndLeagueScreen
            stats={stats}
            strings={strings}
            themePreference={settings.themePreference}
            bottomInsetPad={navBottomPad}
            onClaimQuest={handleClaimQuest}
            onBuyFreeze={handleBuyFreeze}
          />
        )}

        {tab === 'settings' && (
          <SettingsScreen
            cards={cards}
            deckCount={decks.length}
            authUser={authUser}
            stats={stats}
            settings={settings}
            strings={strings}
            bottomInsetPad={navBottomPad}
            onUpdateStats={(patch) => setStats((prev) => ({ ...prev, ...patch }))}
            onUpdateSettings={(patch) =>
              setSettings((prev) => ({ ...prev, ...patch }))
            }
            onSignOut={handleSignOut}
            onReset={() =>
              Alert.alert(
                strings.settingsReset,
                'Clear all decks, cards, and progress?',
                [
                  { text: strings.cancel, style: 'cancel' },
                  {
                    text: 'Reset',
                    style: 'destructive',
                    onPress: () => {
                      setDecks([]);
                      setCards([]);
                      setStats({
                        ...defaultStats,
                        displayName: authUser.name,
                        email: authUser.email,
                        joinedAt: getDateKey(),
                      });
                      setSelectedDeckId('');
                    },
                  },
                ]
              )
            }
          />
        )}
      </View>

      {/* CREATE NEW DECK SHEET */}
      {showDeckForm && (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.overlay, { backgroundColor: theme.overlay }]}
        >
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: theme.surface,
                paddingBottom: spacing.md + insets.bottom,
              },
            ]}
          >
            <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
            <Text style={[styles.sheetTitle, { color: theme.text }]}>
              {strings.newDeckSheetTitle}
            </Text>
            <Text style={[styles.sheetHint, { color: theme.textMuted }]}>
              {strings.newDeckSheetHint}
            </Text>
            <TextInput
              autoFocus
              value={newDeckName}
              onChangeText={setNewDeckName}
              placeholder={strings.newDeckPlaceholder}
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: theme.background,
                  borderColor: theme.border,
                  color: theme.text,
                },
              ]}
            />
            <View style={styles.chipRow}>
              {LANGUAGES.map((lang) => (
                <Pressable
                  key={lang}
                  accessibilityRole="button"
                  style={[
                    styles.langChip,
                    {
                      backgroundColor:
                        newDeckLanguage === lang
                          ? theme.accentSoft
                          : theme.background,
                      borderColor:
                        newDeckLanguage === lang ? theme.accent : theme.border,
                    },
                  ]}
                  onPress={() => setNewDeckLanguage(lang)}
                >
                  <Text
                    style={[
                      styles.langChipText,
                      {
                        color:
                          newDeckLanguage === lang
                            ? theme.accentText
                            : theme.textMuted,
                      },
                    ]}
                  >
                    {lang}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.sheetActions}>
              <Pressable
                accessibilityRole="button"
                style={styles.sheetCancelBtn}
                onPress={() => setShowDeckForm(false)}
              >
                <Text style={[styles.cancelText, { color: theme.textMuted }]}>
                  {strings.cancel}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                style={[styles.createBtn, { backgroundColor: theme.accent }]}
                onPress={createDeck}
              >
                <Text style={[styles.createBtnText, { color: theme.onAccent }]}>
                  {strings.createDeck}
                </Text>
              </Pressable>
            </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      )}

      {/* BOTTOM NAV WITH SAFE AREA INSETS */}
      <View
        style={[
          styles.nav,
          {
            backgroundColor: theme.surface,
            borderTopColor: theme.border,
            paddingBottom: navBottomPad,
          },
        ]}
      >
        {(
          [
            { key: 'home', label: strings.navDecks, icon: 'albums-outline' },
            {
              key: 'study',
              label: strings.navPlay,
              icon: 'game-controller-outline',
            },
            {
              key: 'quests',
              label: claimableQuestsCount
                ? `${strings.navQuests} (${claimableQuestsCount})`
                : strings.navQuests,
              icon: 'trophy-outline',
            },
            { key: 'settings', label: strings.navProfile, icon: 'person-outline' },
          ] as const
        ).map((item) => {
          const active = tab === item.key;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={styles.navItem}
              onPress={() => {
                hapticSelection();
                setTab(item.key);
              }}
            >
              <Ionicons
                name={item.icon}
                size={22}
                color={active ? theme.accentText : theme.navInactive}
              />
              <Text
                style={[
                  styles.navLabel,
                  { color: active ? theme.accentText : theme.navInactive },
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  shell: { flex: 1, maxWidth: 720, width: '100%', alignSelf: 'center' },
  grow: { flex: 1 },
  topbar: {
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kicker: { ...typography.caption, letterSpacing: 1 },
  heading: { ...typography.title, marginTop: 2 },
  topStatsRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  statChip: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  statChipText: { ...typography.numeric },
  themeBtn: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarText: { ...typography.heading },
  scroll: { padding: spacing.sm },
  emptyScrollCenter: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  emptyCreateCard: {
    minHeight: 280,
    borderRadius: radii.xl,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    width: '100%',
    maxWidth: 420,
  },
  emptyIconWrap: {
    position: 'relative',
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  emptyPlusBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 26,
    height: 26,
    borderRadius: radii.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCreateTitle: { ...typography.heading, textAlign: 'center' },
  emptyCreateSub: {
    ...typography.caption,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  focusCard: {
    borderRadius: radii.xl,
    padding: spacing.sm,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  focusHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  focusTitle: { ...typography.heading },
  focusSub: { ...typography.caption, marginTop: 4 },
  focusPct: { ...typography.numericLarge },
  dailyBarTrack: {
    height: 8,
    borderRadius: radii.full,
    overflow: 'hidden',
    marginTop: spacing.sm,
  },
  dailyBarFill: { height: '100%', borderRadius: radii.full },
  heatmapWrap: {
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  primaryCta: {
    minHeight: 48,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  primaryCtaText: { ...typography.bodyStrong },
  quickGrid: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  quickCard: {
    flex: 1,
    minHeight: 108,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.sm,
    justifyContent: 'space-between',
  },
  quickIconBox: {
    width: 40,
    height: 40,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  quickTitle: { ...typography.label },
  quickSub: { ...typography.caption, marginTop: 2 },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
    minHeight: 48,
  },
  sectionTitle: { ...typography.heading },
  newDeckPillBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.full,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  newDeckPillText: { ...typography.label },
  headerActionBtn: {
    minHeight: 48,
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBox: {
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  searchInput: { ...typography.body, flex: 1, minHeight: 48 },
  deckCard: {
    borderRadius: radii.lg,
    padding: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs,
    borderWidth: 1,
    minHeight: 72,
  },
  deckBadge: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  deckBadgeImg: {
    width: 48,
    height: 48,
  },
  deckCardScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(18, 19, 22, 0.56)',
  },
  deckName: { ...typography.bodyStrong },
  deckMeta: { ...typography.caption, marginTop: 2 },
  deckStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: spacing.xs,
  },
  deckStatusText: { ...typography.caption },
  allDecksBanner: {
    borderRadius: radii.lg,
    borderWidth: 1.5,
    padding: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  practiceDeck: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.sm,
    marginBottom: spacing.xs,
  },
  practiceHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  practiceActions: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  miniBtn: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    gap: 6,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniText: { ...typography.label },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: spacing.md,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  sheetTitle: { ...typography.title },
  sheetHint: { ...typography.body, marginTop: spacing.xs, marginBottom: spacing.sm },
  input: {
    ...typography.body,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  langChip: {
    minHeight: 48,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.full,
    borderWidth: 1,
    justifyContent: 'center',
  },
  langChipText: { ...typography.label },
  sheetActions: {
    marginTop: spacing.md,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sheetCancelBtn: {
    minHeight: 48,
    paddingHorizontal: spacing.sm,
    justifyContent: 'center',
  },
  cancelText: { ...typography.label },
  createBtn: {
    minHeight: 48,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    justifyContent: 'center',
  },
  createBtnText: { ...typography.label },
  nav: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: spacing.xs,
  },
  navItem: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    minHeight: 48,
  },
  navLabel: { ...typography.caption, marginTop: 2 },
});
