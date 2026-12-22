import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radii, spacing, typography } from '../theme';
import { Card, Deck, ThemePreference } from '../types';
import {
  calculateMatchFinishBonus,
  calculateMatchPairPoints,
  compactMatchText,
  getComboMultiplier,
} from '../utils/gamification';
import {
  hapticSelection,
  hapticSuccess,
  hapticWarning,
} from '../utils/haptics';
import { Strings } from '../utils/i18n';
import {
  playMatchErrorSound,
  playMatchSuccessSound,
  playVictorySound,
} from '../utils/sound';
import { useAppTheme } from '../utils/useAppTheme';

type MatchMode = 'madness' | 'classic';

type Props = {
  deck: Deck;
  allDeckCards: Card[];
  soundEnabled: boolean;
  themePreference: ThemePreference;
  strings: Strings;
  onToggleSound: () => void;
  onBack: () => void;
  onCardResult: (cardId: string, correct: boolean) => void;
  onCompleteMatch: (result: {
    xpEarned: number;
    gemsEarned: number;
    score: number;
    accuracy: number;
    timeSec: number;
    bestStreak: number;
    pairsMatched: number;
    deckId: string;
    mode: MatchMode;
  }) => void;
};

const START_SECONDS = 60;
const MAX_HEARTS = 5;
const WAVE_TIME_BONUS = 10;

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildWave(cards: Card[], maxPairs: number) {
  const picked = shuffleArray(cards).slice(0, Math.min(maxPairs, cards.length));
  return {
    roundCards: picked,
    leftIds: shuffleArray(picked.map((c) => c.id)),
    rightIds: shuffleArray(picked.map((c) => c.id)),
  };
}

export function MatchScreen({
  deck,
  allDeckCards,
  soundEnabled,
  themePreference,
  strings,
  onToggleSound,
  onBack,
  onCardResult,
  onCompleteMatch,
}: Props) {
  const theme = useAppTheme(themePreference);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const [mode, setMode] = useState<MatchMode>('madness');
  const [roundSeed, setRoundSeed] = useState(0);
  const [wave, setWave] = useState(1);

  const hasLongDefs = useMemo(
    () =>
      allDeckCards.some(
        (c) => compactMatchText(c, 52).length > 26 || c.translation.length > 36
      ),
    [allDeckCards]
  );
  const maxPairsPerWave = hasLongDefs ? 4 : 5;

  const { roundCards, leftIds, rightIds } = useMemo(
    () => buildWave(allDeckCards, maxPairsPerWave),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allDeckCards.length, deck.id, roundSeed, wave, maxPairsPerWave]
  );

  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [selectedRight, setSelectedRight] = useState<string | null>(null);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [wrongPair, setWrongPair] = useState<{
    leftId: string;
    rightId: string;
    hint: string;
  } | null>(null);
  const [callout, setCallout] = useState<string | null>(null);

  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [hearts, setHearts] = useState(MAX_HEARTS);
  const [mistakes, setMistakes] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [totalPairsMatched, setTotalPairsMatched] = useState(0);
  const [timeLeft, setTimeLeft] = useState(START_SECONDS);
  const [totalTimePlayed, setTotalTimePlayed] = useState(0);
  const [feverHit, setFeverHit] = useState(false);
  const [finished, setFinished] = useState(false);
  const [reportedFinish, setReportedFinish] = useState(false);

  const shakeX = useSharedValue(0);
  const progressBar = useSharedValue(0);

  const progressRatio = roundCards.length
    ? matchedIds.length / roundCards.length
    : 0;

  useEffect(() => {
    progressBar.value = reducedMotion
      ? progressRatio
      : withTiming(progressRatio, { duration: 220 });
  }, [progressRatio, progressBar, reducedMotion]);

  function triggerShake() {
    if (reducedMotion) return;
    shakeX.value = withSequence(
      withTiming(8, { duration: 45 }),
      withTiming(-8, { duration: 45 }),
      withTiming(5, { duration: 40 }),
      withTiming(0, { duration: 40 })
    );
  }

  const columnsStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const progressFillStyle = useAnimatedStyle(() => ({
    width: `${Math.round(progressBar.value * 100)}%`,
  }));

  function resetMatch(nextMode: MatchMode = mode) {
    hapticSelection();
    setMode(nextMode);
    setWave(1);
    setSelectedLeft(null);
    setSelectedRight(null);
    setMatchedIds([]);
    setWrongPair(null);
    setCallout(null);
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setHearts(MAX_HEARTS);
    setMistakes(0);
    setAttempts(0);
    setTotalPairsMatched(0);
    setTimeLeft(START_SECONDS);
    setTotalTimePlayed(0);
    setFeverHit(false);
    setFinished(false);
    setReportedFinish(false);
    setRoundSeed((s) => s + 1);
  }

  useEffect(() => {
    if (finished) return;
    const timer = setInterval(() => {
      setTotalTimePlayed((t) => t + 1);
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setFinished(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [finished]);

  const bonuses = useMemo(
    () =>
      calculateMatchFinishBonus({
        matchedCount: matchedIds.length,
        totalCount: roundCards.length,
        mistakes,
        timeLeft,
      }),
    [matchedIds.length, roundCards.length, mistakes, timeLeft]
  );

  const totalScore =
    mode === 'classic'
      ? score + bonuses.totalBonus
      : score + (hearts > 0 ? wave * 20 : 0);
  const accuracy =
    attempts > 0 ? Math.round(((attempts - mistakes) / attempts) * 100) : 100;
  const baseXp = Math.max(
    12,
    Math.round(totalScore * 0.35) + totalPairsMatched * 2
  );
  const xpEarned = feverHit ? Math.round(baseXp * 1.25) : baseXp;
  const gemsEarned = Math.max(
    5,
    wave * 5 + (mistakes === 0 && totalPairsMatched >= roundCards.length ? 10 : 0)
  );
  const isNewBest =
    totalPairsMatched > 0 &&
    (deck.bestMatchScore === undefined || totalScore > deck.bestMatchScore);

  useEffect(() => {
    if (finished && !reportedFinish) {
      setReportedFinish(true);
      playVictorySound(soundEnabled);
      hapticSuccess();
      onCompleteMatch({
        xpEarned,
        gemsEarned,
        score: totalScore,
        accuracy,
        timeSec: totalTimePlayed,
        bestStreak,
        pairsMatched: totalPairsMatched,
        deckId: deck.id,
        mode,
      });
    }
  }, [
    finished,
    reportedFinish,
    soundEnabled,
    xpEarned,
    gemsEarned,
    totalScore,
    accuracy,
    totalTimePlayed,
    bestStreak,
    totalPairsMatched,
    deck.id,
    mode,
    onCompleteMatch,
  ]);

  function resolvePair(leftId: string, rightId: string) {
    if (finished) return;
    setAttempts((a) => a + 1);
    const leftCard = roundCards.find((c) => c.id === leftId);

    if (leftId === rightId) {
      const nextStreak = streak + 1;
      const pts = calculateMatchPairPoints(nextStreak);
      const nextMatched = [...matchedIds, leftId];
      const nextTotalPairs = totalPairsMatched + 1;

      playMatchSuccessSound(nextStreak, soundEnabled);
      hapticSuccess();
      setWrongPair(null);
      setMatchedIds(nextMatched);
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      if (nextStreak >= 4) setFeverHit(true);
      setScore((s) => s + pts);
      setTotalPairsMatched(nextTotalPairs);
      setSelectedLeft(null);
      setSelectedRight(null);
      onCardResult(leftId, true);

      const mult = getComboMultiplier(nextStreak);
      setCallout(
        nextStreak >= 4
          ? `Fever ${mult}x · +${pts}`
          : nextStreak >= 2
          ? `${mult}x combo · +${pts}`
          : `+${pts} pts`
      );

      if (nextMatched.length === roundCards.length) {
        if (mode === 'madness') {
          setTimeout(() => {
            setWave((w) => w + 1);
            setMatchedIds([]);
            setSelectedLeft(null);
            setSelectedRight(null);
            setTimeLeft((t) => Math.min(90, t + WAVE_TIME_BONUS));
            setHearts((h) => Math.min(MAX_HEARTS, h + 1));
            setCallout(`Wave ${wave} cleared · +${WAVE_TIME_BONUS}s`);
          }, 260);
        } else {
          setFinished(true);
        }
      }
    } else {
      playMatchErrorSound(soundEnabled);
      hapticWarning();
      triggerShake();
      const nextHearts = Math.max(0, hearts - 1);
      setMistakes((m) => m + 1);
      setStreak(0);
      setHearts(nextHearts);
      setScore((s) => Math.max(0, s - 5));
      setCallout('Combo reset · -1 heart');
      setWrongPair({
        leftId,
        rightId,
        hint: leftCard
          ? `“${leftCard.term}” = “${leftCard.translation}”`
          : 'Not a match — try again.',
      });
      setSelectedLeft(null);
      setSelectedRight(null);
      onCardResult(leftId, false);

      if (mode === 'madness' && nextHearts === 0) {
        setFinished(true);
      }
    }
  }

  function handleSelectLeft(cardId: string) {
    if (finished || matchedIds.includes(cardId)) return;
    hapticSelection();
    setWrongPair(null);
    setSelectedLeft(cardId);
    if (selectedRight) {
      resolvePair(cardId, selectedRight);
    }
  }

  function handleSelectRight(cardId: string) {
    if (finished || matchedIds.includes(cardId)) return;
    hapticSelection();
    setWrongPair(null);
    setSelectedRight(cardId);
    if (selectedLeft) {
      resolvePair(selectedLeft, cardId);
    }
  }

  const multiplier = getComboMultiplier(streak);
  const inFever = streak >= 4;

  if (finished) {
    const outOfHearts = mode === 'madness' && hearts === 0;
    const won =
      mode === 'classic'
        ? matchedIds.length === roundCards.length
        : !outOfHearts && totalPairsMatched > 0;

    return (
      <View
        style={[
          styles.safe,
          {
            backgroundColor: theme.background,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          },
        ]}
      >
        <ScrollView contentContainerStyle={styles.summaryScroll}>
          <View
            style={[
              styles.summaryCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View
              style={[
                styles.trophyCircle,
                { backgroundColor: won ? theme.goldSoft : theme.warningSoft },
              ]}
            >
              <Ionicons
                name={outOfHearts ? 'heart-dislike' : won ? 'trophy' : 'time-outline'}
                size={36}
                color={outOfHearts ? theme.danger : won ? theme.goldIcon : theme.warningIcon}
              />
            </View>

            {isNewBest && (
              <View style={[styles.bestBadge, { backgroundColor: theme.goldSoft }]}>
                <Ionicons name="star" size={16} color={theme.gold} />
                <Text style={[styles.bestBadgeText, { color: theme.gold }]}>
                  NEW PERSONAL BEST
                </Text>
              </View>
            )}

            <Text style={[styles.summaryTitle, { color: theme.text }]}>
              {outOfHearts
                ? 'Out of hearts'
                : mode === 'madness'
                ? `Match Rush · Wave ${wave}`
                : won
                ? 'Sprint complete'
                : 'Time up'}
            </Text>
            <Text style={[styles.summarySub, { color: theme.textMuted }]}>
              {deck.title} · {totalPairsMatched} pairs matched
            </Text>

            <View style={styles.rewardPillRow}>
              <View style={[styles.xpBanner, { backgroundColor: theme.accentSoft }]}>
                <Ionicons name="flash" size={18} color={theme.accentText} />
                <Text style={[styles.xpBannerText, { color: theme.accentText }]}>
                  +{xpEarned} XP
                </Text>
              </View>
              <View style={[styles.xpBanner, { backgroundColor: theme.goldSoft }]}>
                <Ionicons name="diamond" size={16} color={theme.gold} />
                <Text style={[styles.xpBannerText, { color: theme.gold }]}>
                  +{gemsEarned} Gems
                </Text>
              </View>
            </View>

            {feverHit && (
              <Text style={[styles.feverNote, { color: theme.warning }]}>
                Combo Fever unlocked (+25% bonus XP)
              </Text>
            )}

            <View style={styles.metricsGrid}>
              <View
                style={[styles.metricTile, { backgroundColor: theme.surfaceMuted }]}
              >
                <Text style={[styles.metricValue, { color: theme.text }]}>
                  {totalScore}
                </Text>
                <Text style={[styles.metricLabel, { color: theme.textMuted }]}>
                  Score
                </Text>
              </View>
              <View
                style={[styles.metricTile, { backgroundColor: theme.surfaceMuted }]}
              >
                <Text style={[styles.metricValue, { color: theme.success }]}>
                  {accuracy}%
                </Text>
                <Text style={[styles.metricLabel, { color: theme.textMuted }]}>
                  Accuracy
                </Text>
              </View>
              <View
                style={[styles.metricTile, { backgroundColor: theme.surfaceMuted }]}
              >
                <Text style={[styles.metricValue, { color: theme.warning }]}>
                  {bestStreak}x
                </Text>
                <Text style={[styles.metricLabel, { color: theme.textMuted }]}>
                  Best combo
                </Text>
              </View>
              <View
                style={[styles.metricTile, { backgroundColor: theme.surfaceMuted }]}
              >
                <Text style={[styles.metricValue, { color: theme.text }]}>
                  {totalTimePlayed}s
                </Text>
                <Text style={[styles.metricLabel, { color: theme.textMuted }]}>
                  Time
                </Text>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              style={[styles.playAgainBtn, { backgroundColor: theme.accent }]}
              onPress={() => resetMatch(mode)}
            >
              <Ionicons name="refresh" size={18} color={theme.onAccent} />
              <Text style={[styles.playAgainText, { color: theme.onAccent }]}>
                {strings.matchPlayAgain}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              style={styles.backDeckBtn}
              onPress={onBack}
            >
              <Text style={[styles.backDeckText, { color: theme.accentText }]}>
                Back to {deck.title}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.safe,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      <View style={styles.boardViewport}>
        <View style={styles.topRow}>
          <Pressable
            accessibilityRole="button"
            style={styles.quitBtn}
            onPress={onBack}
          >
            <Ionicons name="close" size={20} color={theme.textMuted} />
            <Text style={[styles.back, { color: theme.textMuted }]}>{strings.matchQuit}</Text>
          </Pressable>

          <View
            style={[
              styles.modeSwitchRow,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === 'madness' }}
              style={[
                styles.modeChip,
                mode === 'madness' && { backgroundColor: theme.accent },
              ]}
              onPress={() => resetMatch('madness')}
            >
              <Text
                style={[
                  styles.modeChipText,
                  { color: mode === 'madness' ? theme.onAccent : theme.textMuted },
                ]}
              >
                {strings.matchWaves}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === 'classic' }}
              style={[
                styles.modeChip,
                mode === 'classic' && { backgroundColor: theme.accent },
              ]}
              onPress={() => resetMatch('classic')}
            >
              <Text
                style={[
                  styles.modeChipText,
                  { color: mode === 'classic' ? theme.onAccent : theme.textMuted },
                ]}
              >
                {strings.matchSprint}
              </Text>
            </Pressable>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            style={styles.soundBtn}
            onPress={() => {
              hapticSelection();
              onToggleSound();
            }}
          >
            <Ionicons
              name={soundEnabled ? 'volume-high-outline' : 'volume-mute-outline'}
              size={22}
              color={theme.textMuted}
            />
          </Pressable>
        </View>

        <View style={styles.hudBar}>
          <View style={styles.heartsRow}>
            {Array.from({ length: MAX_HEARTS }).map((_, idx) => (
              <Ionicons
                key={idx}
                name={idx < hearts ? 'heart' : 'heart-outline'}
                size={16}
                color={idx < hearts ? theme.danger : theme.border}
              />
            ))}
          </View>

          <View style={styles.hudRight}>
            <View
              style={[
                styles.comboPill,
                {
                  backgroundColor: inFever
                    ? theme.warningIcon
                    : streak >= 2
                    ? theme.warningSoft
                    : theme.surface,
                  borderColor: theme.border,
                  borderWidth: streak >= 2 ? 0 : 1,
                },
              ]}
            >
              <Ionicons
                name="flame"
                size={16}
                color={
                  inFever
                    ? theme.onAccent
                    : streak >= 2
                    ? theme.warning
                    : theme.textMuted
                }
              />
              <Text
                style={[
                  styles.comboText,
                  {
                    color: inFever
                      ? theme.onAccent
                      : streak >= 2
                      ? theme.warning
                      : theme.textMuted,
                  },
                ]}
              >
                {multiplier}x
              </Text>
            </View>
            <View
              style={[
                styles.timerPill,
                {
                  backgroundColor: timeLeft <= 10 ? theme.dangerSoft : theme.surface,
                  borderColor: timeLeft <= 10 ? theme.danger : theme.border,
                },
              ]}
            >
              <Ionicons
                name="time-outline"
                size={16}
                color={timeLeft <= 10 ? theme.danger : theme.text}
              />
              <Text
                style={[
                  styles.timerText,
                  { color: timeLeft <= 10 ? theme.danger : theme.text },
                ]}
              >
                {timeLeft}s
              </Text>
            </View>
          </View>
        </View>

        <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
          <Animated.View
            style={[
              styles.progressFill,
              { backgroundColor: inFever ? theme.warningIcon : theme.accent },
              progressFillStyle,
            ]}
          />
        </View>

        <View style={styles.scoreSubRow}>
          <Text style={[styles.kicker, { color: theme.textMuted }]}>
            {mode === 'madness' ? `WAVE ${wave}` : 'SPRINT'} · {deck.title.toUpperCase()}
          </Text>
          <Text style={[styles.scoreInline, { color: theme.accentText }]}>
            {score} pts
          </Text>
        </View>

        <View style={styles.headingRow}>
          <Text style={[styles.heading, { color: theme.text }]}>
            {inFever ? strings.matchFever : strings.matchTitle}
          </Text>
          {callout && (
            <View
              style={[styles.calloutBadge, { backgroundColor: theme.accentSoft }]}
            >
              <Text style={[styles.calloutText, { color: theme.accentText }]}>
                {callout}
              </Text>
            </View>
          )}
        </View>

        <Animated.View style={[styles.columns, columnsStyle]}>
          <View style={hasLongDefs ? styles.columnLeftCompact : styles.column}>
            {leftIds.map((cardId) => {
              const card = roundCards.find((c) => c.id === cardId);
              if (!card) return null;
              const isMatched = matchedIds.includes(cardId);
              const isSelected = selectedLeft === cardId;
              const isWrong = wrongPair?.leftId === cardId;
              return (
                <Pressable
                  key={`L-${wave}-${cardId}`}
                  accessibilityRole="button"
                  disabled={isMatched}
                  onPress={() => handleSelectLeft(cardId)}
                  style={[
                    styles.tile,
                    {
                      backgroundColor: isMatched
                        ? theme.successSoft
                        : isWrong
                        ? theme.dangerSoft
                        : isSelected
                        ? theme.accentSoft
                        : theme.surface,
                      borderColor: isMatched
                        ? theme.success
                        : isWrong
                        ? theme.danger
                        : isSelected
                        ? theme.accent
                        : theme.border,
                      opacity: isMatched ? 0.55 : 1,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={3}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                    style={[
                      styles.tileText,
                      { color: isMatched ? theme.success : theme.text },
                    ]}
                  >
                    {card.term}
                  </Text>
                  {isMatched && (
                    <Ionicons
                      name="checkmark-circle"
                      size={16}
                      color={theme.success}
                      style={styles.tileCheck}
                    />
                  )}
                </Pressable>
              );
            })}
          </View>

          <View style={hasLongDefs ? styles.columnRightWide : styles.column}>
            {rightIds.map((cardId) => {
              const card = roundCards.find((c) => c.id === cardId);
              if (!card) return null;
              const isMatched = matchedIds.includes(cardId);
              const isSelected = selectedRight === cardId;
              const isWrong = wrongPair?.rightId === cardId;
              const displayDef = compactMatchText(card, 56);
              return (
                <Pressable
                  key={`R-${wave}-${cardId}`}
                  accessibilityRole="button"
                  disabled={isMatched}
                  onPress={() => handleSelectRight(cardId)}
                  style={[
                    styles.tile,
                    {
                      backgroundColor: isMatched
                        ? theme.successSoft
                        : isWrong
                        ? theme.dangerSoft
                        : isSelected
                        ? theme.accentSoft
                        : theme.surface,
                      borderColor: isMatched
                        ? theme.success
                        : isWrong
                        ? theme.danger
                        : isSelected
                        ? theme.accent
                        : theme.border,
                      opacity: isMatched ? 0.55 : 1,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={3}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                    style={[
                      hasLongDefs ? styles.tileDefText : styles.tileText,
                      { color: isMatched ? theme.success : theme.text },
                    ]}
                  >
                    {displayDef}
                  </Text>
                  {isMatched && (
                    <Ionicons
                      name="checkmark-circle"
                      size={16}
                      color={theme.success}
                      style={styles.tileCheck}
                    />
                  )}
                </Pressable>
              );
            })}
          </View>
        </Animated.View>

        {wrongPair && (
          <View
            style={[
              styles.hintBanner,
              { backgroundColor: theme.warningSoft, borderColor: theme.warning },
            ]}
          >
            <Ionicons name="bulb-outline" size={18} color={theme.warning} />
            <Text
              numberOfLines={2}
              style={[styles.hintText, { color: theme.text }]}
            >
              {wrongPair.hint}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  boardViewport: {
    flex: 1,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
    marginBottom: spacing.xs,
  },
  quitBtn: {
    minHeight: 48,
    minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  back: { ...typography.label },
  modeSwitchRow: {
    flexDirection: 'row',
    borderRadius: radii.md,
    padding: 4,
    borderWidth: 1,
  },
  modeChip: {
    minHeight: 40,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.sm,
    justifyContent: 'center',
  },
  modeChipText: { ...typography.caption },
  soundBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  heartsRow: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  hudRight: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center' },
  comboPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.xs,
    minHeight: 32,
    borderRadius: radii.full,
  },
  comboText: { ...typography.numeric },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.xs,
    minHeight: 32,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  timerText: { ...typography.numeric },
  progressTrack: {
    height: 8,
    borderRadius: radii.full,
    overflow: 'hidden',
    marginBottom: spacing.sm,
  },
  progressFill: { height: '100%', borderRadius: radii.full },
  scoreSubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kicker: { ...typography.caption, letterSpacing: 1 },
  scoreInline: { ...typography.numeric },
  headingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: spacing.sm,
    gap: spacing.xs,
  },
  heading: { ...typography.heading },
  calloutBadge: {
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
    borderRadius: radii.sm,
  },
  calloutText: { ...typography.caption },
  columns: { flex: 1, flexDirection: 'row', gap: spacing.xs },
  column: { flex: 1, gap: spacing.xs },
  columnLeftCompact: { flex: 0.42, gap: spacing.xs },
  columnRightWide: { flex: 0.58, gap: spacing.xs },
  tile: {
    flex: 1,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    minHeight: 56,
    justifyContent: 'center',
  },
  tileText: { ...typography.label, paddingRight: spacing.sm },
  tileDefText: { ...typography.caption, lineHeight: 18, paddingRight: spacing.sm },
  tileCheck: { position: 'absolute', right: 8, top: 8 },
  hintBanner: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  hintText: { ...typography.caption, flex: 1 },
  summaryScroll: {
    padding: spacing.md,
    justifyContent: 'center',
    flexGrow: 1,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  summaryCard: {
    borderRadius: radii.xl,
    padding: spacing.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  trophyCircle: {
    width: 72,
    height: 72,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  bestBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.full,
    marginBottom: spacing.xs,
  },
  bestBadgeText: { ...typography.caption, letterSpacing: 0.8 },
  summaryTitle: { ...typography.title, textAlign: 'center' },
  summarySub: { ...typography.body, marginTop: 4, textAlign: 'center' },
  rewardPillRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  xpBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
  },
  xpBannerText: { ...typography.numeric },
  feverNote: { ...typography.caption, marginTop: spacing.xs, textAlign: 'center' },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.md,
    width: '100%',
  },
  metricTile: {
    width: '48%',
    borderRadius: radii.md,
    padding: spacing.sm,
    alignItems: 'center',
  },
  metricValue: { ...typography.numericLarge },
  metricLabel: { ...typography.caption, marginTop: 4 },
  playAgainBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: radii.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  playAgainText: { ...typography.bodyStrong },
  backDeckBtn: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    marginTop: spacing.xs,
  },
  backDeckText: { ...typography.label },
});
