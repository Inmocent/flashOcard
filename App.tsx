import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  ImportSharedDeckModal,
  PinLockScreen,
  ShareDeckModal,
} from './src/components/GroupModals';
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
  defaultSettings,
  defaultStats,
  loadAppState,
  saveAppState,
  starterCards,
  starterDecks,
} from './src/storage';
import { colors, deckColors, LANGUAGES } from './src/theme';
import {
  AiProvider,
  AppSettings,
  AuthUser,
  Card,
  Deck,
  GroupPeer,
  Language,
  ProfileStats,
  Screen,
  Tab,
} from './src/types';
import {
  loadActiveUser,
  loadStoredUsers,
  signOutUser,
} from './src/utils/auth';
import {
  materializeSharedDeck,
  SharedDeckPayload,
} from './src/utils/deckShare';
import {
  advanceQuestProgress,
  awardXp,
  boostCardFromGame,
  buyStreakFreeze,
  calculateLevel,
  claimQuestReward,
  evaluateUnlockedBadges,
  getLeagueInfo,
  isCardDue,
  makeId,
  scheduleCard,
  STREAK_FREEZE_COST,
} from './src/utils/gamification';

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [hasExistingAccounts, setHasExistingAccounts] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [screen, setScreen] = useState<Screen>('home');

  const [decks, setDecks] = useState<Deck[]>(starterDecks);
  const [cards, setCards] = useState<Card[]>(starterCards);
  const [stats, setStats] = useState<ProfileStats>(defaultStats);
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);

  const [selectedDeckId, setSelectedDeckId] = useState<string>('medical');
  const [importInitialMode, setImportInitialMode] = useState<'new' | 'existing'>('new');

  const [showDeckForm, setShowDeckForm] = useState(false);
  const [newDeckName, setNewDeckName] = useState('');
  const [newDeckLanguage, setNewDeckLanguage] = useState<Language>('Russian');

  const [shareDeckId, setShareDeckId] = useState<string | null>(null);
  const [importShareOpen, setImportShareOpen] = useState(false);

  const [manualTerm, setManualTerm] = useState('');
  const [manualTranslation, setManualTranslation] = useState('');

  const [sessionCards, setSessionCards] = useState<Card[]>([]);

  const hydrateForUser = useCallback(async (user: AuthUser | null) => {
    const loaded = await loadAppState(user);
    setDecks(loaded.decks);
    setCards(loaded.cards);
    setStats(loaded.stats);
    setSettings(loaded.settings);
    setSelectedDeckId(loaded.decks[0]?.id ?? 'medical');
    setUnlocked(!loaded.stats.invitePin);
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
    saveAppState({ decks, cards, stats, settings }, authUser);
  }, [hydrated, authUser, decks, cards, stats, settings]);

  const applyBadgeCheck = useCallback(
    (nextStats: ProfileStats, currentCards: Card[]): ProfileStats => {
      const { newlyUnlocked, nextBadges } = evaluateUnlockedBadges(
        nextStats,
        currentCards
      );
      if (newlyUnlocked.length > 0) {
        const names = newlyUnlocked.map((b) => `🏅 ${b.title}`).join(', ');
        setTimeout(() => {
          Alert.alert('Badge Unlocked!', `You earned: ${names}`);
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
  const dueCards = useMemo(() => cards.filter((c) => isCardDue(c)), [cards]);
  const weakCards = useMemo(
    () => cards.filter((c) => (c.mastery ?? 0) < 50 || (c.lapses ?? 0) > 0),
    [cards]
  );
  const levelInfo = useMemo(() => calculateLevel(stats.xp), [stats.xp]);
  const league = useMemo(() => getLeagueInfo(stats.weeklyXp), [stats.weeklyXp]);
  const dailyGoalPct = Math.min(
    100,
    Math.round((stats.dailyXp / Math.max(1, stats.dailyGoal)) * 100)
  );
  const claimableQuestsCount = useMemo(
    () => stats.dailyQuests.filter((q) => !q.claimed && q.progress >= q.target).length,
    [stats.dailyQuests]
  );

  const shareTargetDeck = decks.find((d) => d.id === shareDeckId) ?? null;
  const shareTargetCards = useMemo(
    () => (shareDeckId ? cards.filter((c) => c.deckId === shareDeckId) : []),
    [cards, shareDeckId]
  );

  const openDeck = useCallback((deckId: string) => {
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
    setImportInitialMode(mode);
    setScreen('import');
  }, []);

  const handleConfirmImport = useCallback(
    (params: {
      mode: 'new' | 'existing';
      existingDeckId: string;
      newDeckTitle: string;
      newDeckLanguage: Language;
      newDeckColor: string;
      cardsToAdd: Array<{
        term: string;
        pronunciation?: string;
        translation: string;
      }>;
    }) => {
      let targetId = params.existingDeckId;
      let createdNew = false;

      if (params.mode === 'new') {
        targetId = makeId();
        const newDeck: Deck = {
          id: targetId,
          title: params.newDeckTitle,
          language: params.newDeckLanguage,
          color: params.newDeckColor,
          createdAt: 'today',
        };
        setDecks((prev) => [newDeck, ...prev]);
        createdNew = true;
      }

      const newCards: Card[] = params.cardsToAdd.map((item) => ({
        id: makeId(),
        deckId: targetId,
        term: item.term,
        pronunciation: item.pronunciation,
        translation: item.translation,
        dueAt: 0,
        interval: 0,
        streak: 0,
        mastery: 0,
        lapses: 0,
      }));

      const nextCards = [...cards, ...newCards];
      setCards(nextCards);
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

      Alert.alert(
        createdNew ? 'New deck created (+15 XP, +10 💎)' : 'Cards added (+15 XP, +10 💎)',
        `${newCards.length} card${newCards.length === 1 ? '' : 's'} saved and ready to study.`
      );
    },
    [cards, applyBadgeCheck]
  );

  const handleSaveManualCard = useCallback(() => {
    if (!manualTerm.trim() || !manualTranslation.trim()) {
      Alert.alert('Complete both sides', 'Enter both the term and its translation.');
      return;
    }
    const newCard: Card = {
      id: makeId(),
      deckId: selectedDeckId,
      term: manualTerm.trim(),
      translation: manualTranslation.trim(),
      dueAt: 0,
      interval: 0,
      streak: 0,
      mastery: 0,
      lapses: 0,
    };
    setCards((prev) => [...prev, newCard]);
    setManualTerm('');
    setManualTranslation('');
    setScreen('deck');
  }, [manualTerm, manualTranslation, selectedDeckId]);

  const startFlashcards = useCallback(
    (deckId = selectedDeckId) => {
      const deckItems = cards.filter((c) => c.deckId === deckId);
      if (!deckItems.length) {
        Alert.alert('No cards yet', 'Add cards to this deck before reviewing.');
        return;
      }
      const due = deckItems.filter((c) => isCardDue(c));
      setSelectedDeckId(deckId);
      setSessionCards(due.length ? due : deckItems);
      setScreen('flashcards');
    },
    [cards, selectedDeckId]
  );

  const startWeakCardsDrill = useCallback(() => {
    if (!weakCards.length) {
      Alert.alert('No weak cards!', 'All your cards are above 50% mastery.');
      return;
    }
    setSessionCards([...weakCards].slice(0, 12));
    setScreen('quiz');
  }, [weakCards]);

  const startMatch = useCallback(
    (deckId = selectedDeckId) => {
      const deckItems = cards.filter((c) => c.deckId === deckId);
      if (deckItems.length < 2) {
        Alert.alert('Need more cards', 'Match Rush requires at least 2 cards in the deck.');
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
        Alert.alert('No cards yet', 'Add cards to this deck before starting a quiz.');
        return;
      }
      setSelectedDeckId(deckId);
      setSessionCards([...deckItems].sort(() => Math.random() - 0.5));
      setScreen('quiz');
    },
    [cards, selectedDeckId]
  );

  const handleGradeFlashcard = useCallback((cardId: string, remembered: boolean) => {
    setCards((prev) =>
      prev.map((c) => (c.id === cardId ? scheduleCard(c, remembered) : c))
    );
    setStats((prev) => advanceQuestProgress(prev, 'review_cards', 1, 'increment'));
  }, []);

  const handleGameCardResult = useCallback((cardId: string, correct: boolean) => {
    setCards((prev) =>
      prev.map((c) => (c.id === cardId ? boostCardFromGame(c, correct) : c))
    );
  }, []);

  const handleQuizFinish = useCallback(
    (_score: number, xpEarned: number) => {
      setStats((prev) => {
        const progressed = advanceQuestProgress(
          awardXp(prev, xpEarned, 5),
          'review_cards',
          sessionCards.length,
          'increment'
        );
        return applyBadgeCheck(progressed, cards);
      });
    },
    [sessionCards.length, cards, applyBadgeCheck]
  );

  const handleFlashcardFinish = useCallback(
    (_count: number, xpEarned: number) => {
      setStats((prev) => applyBadgeCheck(awardXp(prev, xpEarned, 5), cards));
    },
    [cards, applyBadgeCheck]
  );

  const handleCompleteMatch = useCallback(
    (result: {
      xpEarned: number;
      gemsEarned: number;
      score: number;
      timeSec: number;
      bestStreak: number;
      pairsMatched: number;
      deckId: string;
    }) => {
      setStats((prev) => {
        let next = awardXp(prev, result.xpEarned, result.gemsEarned);
        next = {
          ...next,
          bestMatchCombo: Math.max(next.bestMatchCombo, result.bestStreak),
          totalMatchesCompleted: next.totalMatchesCompleted + 1,
        };
        next = advanceQuestProgress(next, 'match_pairs', result.pairsMatched, 'increment');
        next = advanceQuestProgress(next, 'combo_streak', result.bestStreak, 'max');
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
    [cards, applyBadgeCheck]
  );

  const handleDeleteCard = useCallback((cardId: string) => {
    setCards((prev) => prev.filter((c) => c.id !== cardId));
  }, []);

  const handleImportSharedPayload = useCallback(
    (payload: SharedDeckPayload) => {
      const { deck, cards: importedCards } = materializeSharedDeck(
        payload,
        decks.length
      );
      setDecks((prev) => [deck, ...prev]);
      setCards((prev) => [...prev, ...importedCards]);
      setSelectedDeckId(deck.id);
      setScreen('deck');
      Alert.alert(
        'Deck imported',
        `Added “${deck.title}” with ${importedCards.length} cards.`
      );
    },
    [decks.length]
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
        `A Streak Freeze costs ${STREAK_FREEZE_COST} Gems. Complete Daily Quests or Match rounds to earn more!`
      );
      return;
    }
    setStats(res.stats);
    Alert.alert('Streak Freeze Equipped ❄️', 'Your daily streak is protected if you miss a day.');
  }, [stats]);

  const handleAddPeer = useCallback((peer: GroupPeer) => {
    setStats((prev) => ({
      ...prev,
      groupPeers: [
        ...prev.groupPeers.filter((p) => p.id !== peer.id),
        peer,
      ],
    }));
  }, []);

  const handleRemovePeer = useCallback((peerId: string) => {
    setStats((prev) => ({
      ...prev,
      groupPeers: prev.groupPeers.filter((p) => p.id !== peerId),
    }));
  }, []);

  const handleAuthenticated = useCallback(
    async (params: {
      user: AuthUser;
      aiProvider: AiProvider;
      aiProxyUrl: string;
      geminiApiKey: string;
      openRouterApiKey: string;
    }) => {
      setAuthUser(params.user);
      setHasExistingAccounts(true);
      const loaded = await loadAppState(params.user);
      const nextSettings: AppSettings = {
        ...loaded.settings,
        aiProvider: params.aiProvider,
        aiProxyUrl: params.aiProxyUrl || loaded.settings.aiProxyUrl,
        geminiApiKey: params.geminiApiKey || loaded.settings.geminiApiKey,
        openRouterApiKey:
          params.openRouterApiKey || loaded.settings.openRouterApiKey,
      };
      setDecks(loaded.decks);
      setCards(loaded.cards);
      setStats({
        ...loaded.stats,
        displayName: params.user.name,
        email: params.user.email,
      });
      setSettings(nextSettings);
      setSelectedDeckId(loaded.decks[0]?.id ?? 'medical');
      setUnlocked(!loaded.stats.invitePin);
      setScreen('home');
      setTab('home');
    },
    []
  );

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    setAuthUser(null);
    setScreen('home');
    setTab('home');
  }, []);

  if (!hydrated) {
    return <SafeAreaView style={styles.safe} />;
  }

  if (!authUser) {
    return (
      <AuthScreen
        hasExistingAccounts={hasExistingAccounts}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  if (hydrated && stats.invitePin && !unlocked) {
    return (
      <PinLockScreen
        expectedPin={stats.invitePin}
        displayName={stats.displayName}
        onUnlock={() => setUnlocked(true)}
      />
    );
  }

  if (screen === 'deck' && selectedDeck) {
    return (
      <>
        <DeckScreen
          deck={selectedDeck}
          cards={selectedDeckCards}
          onBack={() => setScreen('home')}
          onImportIntoDeck={() => beginImport('existing')}
          onManual={() => {
            setManualTerm('');
            setManualTranslation('');
            setScreen('manual');
          }}
          onFlashcards={() => startFlashcards(selectedDeck.id)}
          onMatch={() => startMatch(selectedDeck.id)}
          onQuiz={() => startQuiz(selectedDeck.id)}
          onShare={() => setShareDeckId(selectedDeck.id)}
          onDeleteCard={handleDeleteCard}
        />
        <ShareDeckModal
          visible={Boolean(shareDeckId)}
          deck={shareTargetDeck}
          cards={shareTargetCards}
          onClose={() => setShareDeckId(null)}
        />
      </>
    );
  }

  if (screen === 'import') {
    return (
      <ImportReportScreen
        decks={decks}
        cards={cards}
        initialDeckId={selectedDeckId}
        initialMode={importInitialMode}
        userEmail={authUser?.email}
        userName={authUser?.name}
        aiProvider={settings.aiProvider}
        aiProxyUrl={settings.aiProxyUrl}
        geminiApiKey={settings.geminiApiKey}
        openRouterApiKey={settings.openRouterApiKey}
        onSaveAiConfig={(patch) =>
          setSettings((prev) => ({ ...prev, ...patch }))
        }
        onBack={() => setScreen('home')}
        onConfirmSave={handleConfirmImport}
      />
    );
  }

  if (screen === 'manual' && selectedDeck) {
    return (
      <ManualCardScreen
        deck={selectedDeck}
        term={manualTerm}
        translation={manualTranslation}
        onBack={() => setScreen('deck')}
        onTerm={setManualTerm}
        onTranslation={setManualTranslation}
        onSave={handleSaveManualCard}
      />
    );
  }

  if (screen === 'flashcards') {
    return (
      <FlashcardsScreen
        cards={sessionCards}
        onGrade={handleGradeFlashcard}
        onFinish={handleFlashcardFinish}
        onBack={() => setScreen('deck')}
      />
    );
  }

  if (screen === 'match' && selectedDeck) {
    return (
      <MatchScreen
        deck={selectedDeck}
        allDeckCards={selectedDeckCards}
        soundEnabled={settings.soundEnabled}
        onToggleSound={() =>
          setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
        }
        onBack={() => setScreen('deck')}
        onCardResult={handleGameCardResult}
        onCompleteMatch={handleCompleteMatch}
      />
    );
  }

  if (screen === 'quiz') {
    return (
      <QuizScreen
        cards={sessionCards}
        onCardResult={handleGameCardResult}
        onFinish={handleQuizFinish}
        onBack={() => setScreen('home')}
      />
    );
  }

  const avatarLetter = (stats.displayName.trim()[0] || 'E').toUpperCase();

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <View style={styles.shell}>
        {/* TOP BAR */}
        <View style={styles.topbar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>PRIVATE STUDY SPACE</Text>
            <Text style={styles.heading}>
              {tab === 'home'
                ? 'Learn & match.'
                : tab === 'study'
                ? 'Game modes.'
                : tab === 'quests'
                ? 'Quests & League.'
                : 'Settings.'}
            </Text>
          </View>
          <View style={styles.topStatsRow}>
            <View style={styles.streakPill}>
              <Ionicons name="flame" size={15} color={colors.orange} />
              <Text style={styles.streakText}>{stats.dailyStreak}</Text>
            </View>
            <View style={styles.gemsPill}>
              <Ionicons name="diamond" size={13} color="#B87A00" />
              <Text style={styles.gemsText}>{stats.gems}</Text>
            </View>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{avatarLetter}</Text>
            </View>
          </View>
        </View>

        {tab === 'home' && (
          <ScrollView contentContainerStyle={styles.scroll}>
            {/* DAILY GOAL + LEVEL + LEAGUE PROGRESS */}
            <View style={styles.heroCard}>
              <View style={styles.heroTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroKicker}>
                    LVL {levelInfo.level} · {league.name.toUpperCase()} LEAGUE
                  </Text>
                  <Text style={styles.heroTitle}>{dueCards.length} cards due</Text>
                  <Text style={styles.heroSub}>
                    {stats.dailyXp} / {stats.dailyGoal} XP today · {stats.xp} total XP
                  </Text>
                </View>
                <View style={styles.goalRing}>
                  <Text style={styles.goalRingText}>{dailyGoalPct}%</Text>
                </View>
              </View>
              <View style={styles.dailyBarTrack}>
                <View style={[styles.dailyBarFill, { width: `${dailyGoalPct}%` }]} />
              </View>
            </View>

            {/* SCAN PHOTO -> NEW DECK */}
            <Pressable
              style={styles.scanBanner}
              onPress={() => beginImport('new')}
            >
              <View style={styles.scanBadge}>
                <Ionicons name="camera" size={22} color={colors.purple} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.scanTitle}>Scan photo into a new deck</Text>
                <Text style={styles.scanSub}>
                  AI extracts cards & sends you a report of what will be added and what was skipped before saving.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.purple} />
            </Pressable>

            {/* WEAKEST CARDS DRILL */}
            {weakCards.length > 0 && (
              <Pressable style={styles.weakBanner} onPress={startWeakCardsDrill}>
                <Ionicons name="fitness-outline" size={20} color={colors.orange} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.weakTitle}>
                    Target Practice · {weakCards.length} weak card{weakCards.length === 1 ? '' : 's'}
                  </Text>
                  <Text style={styles.weakSub}>
                    Drill the terms you missed most to boost mastery & earn XP.
                  </Text>
                </View>
                <Text style={styles.weakCta}>Drill →</Text>
              </Pressable>
            )}

            {/* DECKS HEADER */}
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Your decks ({decks.length})</Text>
              <View style={styles.headActions}>
                <Pressable onPress={() => setImportShareOpen(true)}>
                  <Text style={styles.actionSecondary}>Import code</Text>
                </Pressable>
                <Pressable onPress={() => setShowDeckForm(true)}>
                  <Text style={styles.action}>＋ New deck</Text>
                </Pressable>
              </View>
            </View>

            {decks.map((deck) => {
              const deckCards = cards.filter((c) => c.deckId === deck.id);
              const deckDue = deckCards.filter((c) => isCardDue(c)).length;
              const mastery = deckCards.length
                ? Math.round(
                    deckCards.reduce((s, c) => s + (c.mastery ?? 0), 0) /
                      deckCards.length
                  )
                : 0;

              return (
                <Pressable
                  key={deck.id}
                  onPress={() => openDeck(deck.id)}
                  style={styles.deckCard}
                >
                  <View style={[styles.deckBadge, { backgroundColor: deck.color }]}>
                    <Ionicons name="albums-outline" size={21} color={colors.white} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.deckName}>{deck.title}</Text>
                    <Text style={styles.deckMeta}>
                      {deck.language} · {deckCards.length} cards · {mastery}% mastered
                    </Text>
                    <Text style={deckDue ? styles.dueText : styles.caughtUpText}>
                      {deckDue ? `${deckDue} due now` : 'All caught up'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={colors.muted} />
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {tab === 'study' && (
          <ScrollView contentContainerStyle={styles.scroll}>
            <View style={styles.studyHero}>
              <View style={styles.studyIconBox}>
                <Ionicons name="game-controller-outline" size={30} color={colors.purple} />
              </View>
              <Text style={styles.studyTitle}>Play & Master</Text>
              <Text style={styles.studySub}>
                Build Combo Fever in Match Madness Waves, race Sprint mode, or schedule cards with Smart Review.
              </Text>
            </View>

            {decks.map((deck) => {
              const count = cards.filter((c) => c.deckId === deck.id).length;
              return (
                <View key={deck.id} style={styles.practiceDeck}>
                  <View style={styles.practiceHead}>
                    <View>
                      <Text style={styles.deckName}>{deck.title}</Text>
                      <Text style={styles.deckMeta}>
                        {deck.language} · {count} cards
                        {deck.bestMatchScore !== undefined
                          ? ` · 🏆 ${deck.bestMatchScore} pts`
                          : ''}
                      </Text>
                    </View>
                    <Pressable onPress={() => openDeck(deck.id)}>
                      <Text style={styles.action}>Open</Text>
                    </Pressable>
                  </View>

                  <View style={styles.practiceActions}>
                    <Pressable
                      onPress={() => startMatch(deck.id)}
                      style={[styles.miniBtn, styles.miniBtnHot]}
                    >
                      <Ionicons name="flame" size={14} color={colors.orange} />
                      <Text style={[styles.miniText, { color: colors.orange }]}>
                        Match Rush
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => startFlashcards(deck.id)}
                      style={styles.miniBtn}
                    >
                      <Text style={styles.miniText}>Review</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => startQuiz(deck.id)}
                      style={[styles.miniBtn, styles.miniBtnDark]}
                    >
                      <Text style={[styles.miniText, { color: colors.white }]}>Quiz</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )}

        {tab === 'quests' && (
          <QuestsAndLeagueScreen
            stats={stats}
            onClaimQuest={handleClaimQuest}
            onBuyFreeze={handleBuyFreeze}
            onAddPeer={handleAddPeer}
            onRemovePeer={handleRemovePeer}
          />
        )}

        {tab === 'settings' && (
          <SettingsScreen
            cardCount={cards.length}
            deckCount={decks.length}
            authUser={authUser}
            stats={stats}
            settings={settings}
            onUpdateStats={(patch) => setStats((prev) => ({ ...prev, ...patch }))}
            onUpdateSettings={(patch) =>
              setSettings((prev) => ({ ...prev, ...patch }))
            }
            onSignOut={handleSignOut}
            onReset={() =>
              Alert.alert(
                'Reset local data?',
                'This resets decks, cards, XP, and quests back to starter defaults.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Reset',
                    style: 'destructive',
                    onPress: () => {
                      setDecks(starterDecks);
                      setCards(starterCards);
                      setStats(defaultStats);
                      setSelectedDeckId(starterDecks[0].id);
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
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Create a new deck</Text>
            <Text style={styles.sheetHint}>
              Pick a title and language for this collection.
            </Text>
            <TextInput
              autoFocus
              value={newDeckName}
              onChangeText={setNewDeckName}
              placeholder="e.g. Pharmacology"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
            <View style={styles.chipRow}>
              {LANGUAGES.map((lang) => (
                <Pressable
                  key={lang}
                  style={[
                    styles.langChip,
                    newDeckLanguage === lang && styles.langChipActive,
                  ]}
                  onPress={() => setNewDeckLanguage(lang)}
                >
                  <Text
                    style={[
                      styles.langChipText,
                      newDeckLanguage === lang && styles.langChipTextActive,
                    ]}
                  >
                    {lang}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.sheetActions}>
              <Pressable onPress={() => setShowDeckForm(false)}>
                <Text style={styles.cancel}>Cancel</Text>
              </Pressable>
              <Pressable onPress={createDeck} style={styles.createBtn}>
                <Text style={styles.createBtnText}>Create deck</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      <ImportSharedDeckModal
        visible={importShareOpen}
        onClose={() => setImportShareOpen(false)}
        onImportPayload={handleImportSharedPayload}
      />

      {/* BOTTOM NAV */}
      <View style={styles.nav}>
        {(
          [
            { key: 'home', label: 'Decks', icon: 'albums-outline' },
            { key: 'study', label: 'Play', icon: 'game-controller-outline' },
            {
              key: 'quests',
              label: claimableQuestsCount ? `Quests (${claimableQuestsCount})` : 'Quests',
              icon: 'trophy-outline',
            },
            { key: 'settings', label: 'Settings', icon: 'settings-outline' },
          ] as const
        ).map((item) => (
          <Pressable
            key={item.key}
            style={styles.navItem}
            onPress={() => setTab(item.key)}
          >
            <Ionicons
              name={item.icon}
              size={22}
              color={tab === item.key ? colors.purple : '#A4A1B5'}
            />
            <Text
              style={[
                styles.navLabel,
                tab === item.key && { color: colors.purple },
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  shell: { flex: 1, maxWidth: 720, width: '100%', alignSelf: 'center' },
  topbar: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kicker: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginBottom: 4,
  },
  heading: { color: colors.ink, fontSize: 25, fontWeight: '800', letterSpacing: -0.6 },
  topStatsRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.orangePale,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 16,
  },
  streakText: { color: colors.orange, fontWeight: '800', fontSize: 13 },
  gemsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.goldPale,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 16,
  },
  gemsText: { color: '#946800', fontWeight: '800', fontSize: 12 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.purple,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.white, fontWeight: '800', fontSize: 15 },
  scroll: { padding: 20, paddingBottom: 105 },
  heroCard: {
    backgroundColor: colors.purple,
    borderRadius: 24,
    padding: 20,
    marginBottom: 14,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroKicker: { color: '#DBD7FF', fontSize: 10, fontWeight: '800', letterSpacing: 1.3 },
  heroTitle: { color: colors.white, fontSize: 27, fontWeight: '800', marginTop: 6 },
  heroSub: { color: '#E3DFFF', fontSize: 12, marginTop: 4 },
  goalRing: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 5,
    borderColor: 'rgba(255,255,255,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalRingText: { color: colors.white, fontWeight: '800', fontSize: 15 },
  dailyBarTrack: {
    height: 7,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
    marginTop: 14,
  },
  dailyBarFill: { height: '100%', backgroundColor: colors.gold, borderRadius: 5 },
  scanBanner: {
    backgroundColor: colors.pale,
    borderRadius: 18,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#DBD5FF',
    marginBottom: 12,
  },
  scanBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanTitle: { color: colors.ink, fontWeight: '800', fontSize: 15 },
  scanSub: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 2 },
  weakBanner: {
    backgroundColor: colors.orangePale,
    borderRadius: 16,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 18,
  },
  weakTitle: { color: colors.ink, fontWeight: '800', fontSize: 13 },
  weakSub: { color: colors.muted, fontSize: 11, marginTop: 2 },
  weakCta: { color: colors.orange, fontWeight: '800', fontSize: 13 },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: { color: colors.ink, fontSize: 18, fontWeight: '800' },
  headActions: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  action: { color: colors.purple, fontWeight: '800', fontSize: 14 },
  actionSecondary: { color: colors.muted, fontWeight: '700', fontSize: 13 },
  deckCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.line,
  },
  deckBadge: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 13,
  },
  deckName: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  deckMeta: { color: colors.muted, fontSize: 12, marginTop: 3 },
  dueText: { color: colors.orange, fontSize: 12, fontWeight: '800', marginTop: 6 },
  caughtUpText: { color: colors.green, fontSize: 12, fontWeight: '800', marginTop: 6 },
  studyHero: { alignItems: 'center', paddingVertical: 16, paddingHorizontal: 14 },
  studyIconBox: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: colors.pale,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  studyTitle: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  studySub: { color: colors.muted, textAlign: 'center', lineHeight: 19, marginTop: 6, fontSize: 13 },
  practiceDeck: {
    backgroundColor: colors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 11,
  },
  practiceHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  practiceActions: { flexDirection: 'row', gap: 8, marginTop: 14 },
  miniBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 5,
    backgroundColor: colors.pale,
    borderRadius: 11,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniBtnHot: { backgroundColor: colors.orangePale },
  miniBtnDark: { backgroundColor: colors.ink },
  miniText: { color: colors.purple, fontWeight: '800', fontSize: 12 },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(26,24,48,0.42)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 24,
    paddingBottom: 34,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  sheetTitle: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  sheetHint: { color: colors.muted, marginTop: 6, marginBottom: 14, fontSize: 13 },
  input: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    color: colors.ink,
    borderRadius: 13,
    padding: 14,
    fontSize: 15,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  langChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
  },
  langChipActive: { backgroundColor: colors.pale, borderColor: colors.purple },
  langChipText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  langChipTextActive: { color: colors.purple },
  sheetActions: {
    marginTop: 20,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 22,
  },
  cancel: { color: colors.muted, fontWeight: '700' },
  createBtn: {
    backgroundColor: colors.purple,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 13,
  },
  createBtnText: { color: colors.white, fontWeight: '800' },
  nav: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 76,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 10,
  },
  navItem: { alignItems: 'center', flex: 1 },
  navLabel: { color: '#A4A1B5', fontSize: 11, fontWeight: '700', marginTop: 3 },
});
