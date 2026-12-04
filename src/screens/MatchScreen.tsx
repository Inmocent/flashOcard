import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors } from '../theme';
import { Card, Deck } from '../types';
import {
  calculateMatchFinishBonus,
  calculateMatchPairPoints,
  getComboMultiplier,
} from '../utils/gamification';
import {
  playMatchErrorSound,
  playMatchSuccessSound,
  playVictorySound,
} from '../utils/sound';

type MatchMode = 'madness' | 'classic';

type Props = {
  deck: Deck;
  allDeckCards: Card[];
  soundEnabled: boolean;
  onToggleSound: () => void;
  onBack: () => void;
  onCardResult: (cardId: string, correct: boolean) => void;
  onCompleteMatch: (result: {
    xpEarned: number;
    gemsEarned: number;
    score: number;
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

function buildWave(cards: Card[]) {
  const picked = shuffleArray(cards).slice(0, Math.min(6, cards.length));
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
  onToggleSound,
  onBack,
  onCardResult,
  onCompleteMatch,
}: Props) {
  const [mode, setMode] = useState<MatchMode>('madness');
  const [roundSeed, setRoundSeed] = useState(0);
  const [wave, setWave] = useState(1);

  const { roundCards, leftIds, rightIds } = useMemo(
    () => buildWave(allDeckCards),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allDeckCards.length, deck.id, roundSeed, wave]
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

  const shakeAnim = useRef(new Animated.Value(0)).current;

  function triggerShake() {
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 8, duration: 50, useNativeDriver: false }),
      Animated.timing(shakeAnim, { toValue: -8, duration: 50, useNativeDriver: false }),
      Animated.timing(shakeAnim, { toValue: 5, duration: 45, useNativeDriver: false }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 45, useNativeDriver: false }),
    ]).start();
  }

  function resetMatch(nextMode: MatchMode = mode) {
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
    mode === 'classic' ? score + bonuses.totalBonus : score + (hearts > 0 ? wave * 20 : 0);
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
      onCompleteMatch({
        xpEarned,
        gemsEarned,
        score: totalScore,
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
          ? `🔥 FEVER ${mult}x! +${pts} pts`
          : nextStreak >= 2
          ? `⚡ ${mult}x Combo · +${pts}`
          : `+${pts} pts`
      );

      if (nextMatched.length === roundCards.length) {
        if (mode === 'madness') {
          // Advance to next wave with time bonus + restore 1 heart!
          setTimeout(() => {
            setWave((w) => w + 1);
            setMatchedIds([]);
            setSelectedLeft(null);
            setSelectedRight(null);
            setTimeLeft((t) => Math.min(90, t + WAVE_TIME_BONUS));
            setHearts((h) => Math.min(MAX_HEARTS, h + 1));
            setCallout(`🎉 Wave ${wave} cleared! +${WAVE_TIME_BONUS}s & +1 ❤️`);
          }, 260);
        } else {
          setFinished(true);
        }
      }
    } else {
      playMatchErrorSound(soundEnabled);
      triggerShake();
      const nextHearts = Math.max(0, hearts - 1);
      setMistakes((m) => m + 1);
      setStreak(0);
      setHearts(nextHearts);
      setScore((s) => Math.max(0, s - 5));
      setCallout('Combo broken! -1 ❤️');
      setWrongPair({
        leftId,
        rightId,
        hint: leftCard
          ? `“${leftCard.term}” = “${leftCard.translation}”`
          : 'Not a match — try again!',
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
    setWrongPair(null);
    setSelectedLeft(cardId);
    if (selectedRight) {
      resolvePair(cardId, selectedRight);
    }
  }

  function handleSelectRight(cardId: string) {
    if (finished || matchedIds.includes(cardId)) return;
    setWrongPair(null);
    setSelectedRight(cardId);
    if (selectedLeft) {
      resolvePair(selectedLeft, cardId);
    }
  }

  const multiplier = getComboMultiplier(streak);
  const inFever = streak >= 4;
  const progressPct = roundCards.length
    ? Math.round((matchedIds.length / roundCards.length) * 100)
    : 0;

  if (finished) {
    const outOfHearts = mode === 'madness' && hearts === 0;
    const won =
      mode === 'classic'
        ? matchedIds.length === roundCards.length
        : !outOfHearts && totalPairsMatched > 0;
    return (
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.summaryScroll}>
          <View style={styles.summaryCard}>
            <View
              style={[
                styles.trophyCircle,
                { backgroundColor: won ? colors.goldPale : colors.orangePale },
              ]}
            >
              <Ionicons
                name={outOfHearts ? 'heart-dislike' : won ? 'trophy' : 'time-outline'}
                size={40}
                color={outOfHearts ? colors.red : won ? colors.gold : colors.orange}
              />
            </View>

            {isNewBest && (
              <View style={styles.bestBadge}>
                <Ionicons name="star" size={14} color="#946800" />
                <Text style={styles.bestBadgeText}>NEW PERSONAL BEST</Text>
              </View>
            )}

            <Text style={styles.summaryTitle}>
              {outOfHearts
                ? 'Out of Hearts!'
                : mode === 'madness'
                ? `Match Madness · Wave ${wave}`
                : won
                ? 'Sprint Complete!'
                : "Time's Up!"}
            </Text>
            <Text style={styles.summarySub}>
              {deck.title} · {totalPairsMatched} pairs matched
            </Text>

            <View style={styles.rewardPillRow}>
              <View style={styles.xpBanner}>
                <Ionicons name="flash" size={20} color={colors.purple} />
                <Text style={styles.xpBannerText}>+{xpEarned} XP</Text>
              </View>
              <View style={[styles.xpBanner, { backgroundColor: colors.goldPale }]}>
                <Ionicons name="diamond" size={18} color="#B87A00" />
                <Text style={[styles.xpBannerText, { color: '#946800' }]}>
                  +{gemsEarned} Gems
                </Text>
              </View>
            </View>

            {feverHit && (
              <Text style={styles.feverNote}>
                🔥 Combo Fever bonus (+25% XP) unlocked this round!
              </Text>
            )}

            <View style={styles.metricsGrid}>
              <View style={styles.metricTile}>
                <Text style={styles.metricValue}>{totalScore}</Text>
                <Text style={styles.metricLabel}>Score</Text>
              </View>
              <View style={styles.metricTile}>
                <Text style={styles.metricValue}>{accuracy}%</Text>
                <Text style={styles.metricLabel}>Accuracy</Text>
              </View>
              <View style={styles.metricTile}>
                <Text style={styles.metricValue}>{bestStreak}x</Text>
                <Text style={styles.metricLabel}>Best Combo</Text>
              </View>
              <View style={styles.metricTile}>
                <Text style={styles.metricValue}>{totalTimePlayed}s</Text>
                <Text style={styles.metricLabel}>Time</Text>
              </View>
            </View>

            <Pressable style={styles.playAgainBtn} onPress={() => resetMatch(mode)}>
              <Ionicons name="refresh" size={18} color={colors.white} />
              <Text style={styles.playAgainText}>Play Again</Text>
            </Pressable>

            <Pressable style={styles.backDeckBtn} onPress={onBack}>
              <Text style={styles.backDeckText}>Back to {deck.title}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.topRow}>
          <Pressable onPress={onBack}>
            <Text style={styles.back}>✕  Quit</Text>
          </Pressable>

          <View style={styles.modeSwitchRow}>
            <Pressable
              style={[styles.modeChip, mode === 'madness' && styles.modeChipActive]}
              onPress={() => resetMatch('madness')}
            >
              <Text
                style={[
                  styles.modeChipText,
                  mode === 'madness' && styles.modeChipTextActive,
                ]}
              >
                Waves
              </Text>
            </Pressable>
            <Pressable
              style={[styles.modeChip, mode === 'classic' && styles.modeChipActive]}
              onPress={() => resetMatch('classic')}
            >
              <Text
                style={[
                  styles.modeChipText,
                  mode === 'classic' && styles.modeChipTextActive,
                ]}
              >
                Sprint
              </Text>
            </Pressable>
          </View>

          <Pressable onPress={onToggleSound} hitSlop={8}>
            <Ionicons
              name={soundEnabled ? 'volume-high-outline' : 'volume-mute-outline'}
              size={22}
              color={colors.muted}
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
                color={idx < hearts ? colors.red : '#CBC8D8'}
              />
            ))}
          </View>

          <View style={styles.hudRight}>
            <View
              style={[
                styles.comboPill,
                inFever
                  ? styles.comboFever
                  : streak >= 2
                  ? styles.comboHot
                  : styles.comboCool,
              ]}
            >
              <Ionicons
                name="flame"
                size={15}
                color={inFever ? colors.white : streak >= 2 ? colors.orange : colors.muted}
              />
              <Text
                style={[
                  styles.comboText,
                  inFever
                    ? { color: colors.white }
                    : streak >= 2 && { color: colors.orange },
                ]}
              >
                {multiplier}x
              </Text>
            </View>
            <View style={[styles.timerPill, timeLeft <= 10 && styles.timerUrgent]}>
              <Ionicons
                name="time-outline"
                size={15}
                color={timeLeft <= 10 ? colors.red : colors.ink}
              />
              <Text
                style={[styles.timerText, timeLeft <= 10 && { color: colors.red }]}
              >
                {timeLeft}s
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.progressTrack}>
          <View
            style={[
              styles.progressFill,
              {
                width: `${progressPct}%`,
                backgroundColor: inFever ? colors.orange : colors.green,
              },
            ]}
          />
        </View>

        <View style={styles.scoreSubRow}>
          <Text style={styles.kicker}>
            {mode === 'madness' ? `WAVE ${wave}` : 'CLASSIC SPRINT'} · {deck.title.toUpperCase()}
          </Text>
          <Text style={styles.scoreInline}>{score} pts</Text>
        </View>

        <View style={styles.headingRow}>
          <Text style={styles.heading}>
            {inFever ? '🔥 Combo Fever!' : 'Match the pairs.'}
          </Text>
          {callout && (
            <View style={styles.calloutBadge}>
              <Text style={styles.calloutText}>{callout}</Text>
            </View>
          )}
        </View>

        <Animated.View
          style={[styles.columns, { transform: [{ translateX: shakeAnim }] }]}
        >
          <View style={styles.column}>
            {leftIds.map((cardId) => {
              const card = roundCards.find((c) => c.id === cardId);
              if (!card) return null;
              const isMatched = matchedIds.includes(cardId);
              const isSelected = selectedLeft === cardId;
              const isWrong = wrongPair?.leftId === cardId;
              return (
                <Pressable
                  key={`L-${wave}-${cardId}`}
                  disabled={isMatched}
                  onPress={() => handleSelectLeft(cardId)}
                  style={[
                    styles.tile,
                    isSelected && styles.tileSelected,
                    isWrong && styles.tileWrong,
                    isMatched && styles.tileMatched,
                  ]}
                >
                  <Text style={[styles.tileText, isMatched && styles.tileTextMatched]}>
                    {card.term}
                  </Text>
                  {isMatched && (
                    <Ionicons
                      name="checkmark-circle"
                      size={16}
                      color={colors.green}
                      style={styles.tileCheck}
                    />
                  )}
                </Pressable>
              );
            })}
          </View>

          <View style={styles.column}>
            {rightIds.map((cardId) => {
              const card = roundCards.find((c) => c.id === cardId);
              if (!card) return null;
              const isMatched = matchedIds.includes(cardId);
              const isSelected = selectedRight === cardId;
              const isWrong = wrongPair?.rightId === cardId;
              return (
                <Pressable
                  key={`R-${wave}-${cardId}`}
                  disabled={isMatched}
                  onPress={() => handleSelectRight(cardId)}
                  style={[
                    styles.tile,
                    isSelected && styles.tileSelected,
                    isWrong && styles.tileWrong,
                    isMatched && styles.tileMatched,
                  ]}
                >
                  <Text style={[styles.tileText, isMatched && styles.tileTextMatched]}>
                    {card.translation}
                  </Text>
                  {isMatched && (
                    <Ionicons
                      name="checkmark-circle"
                      size={16}
                      color={colors.green}
                      style={styles.tileCheck}
                    />
                  )}
                </Pressable>
              );
            })}
          </View>
        </Animated.View>

        {wrongPair && (
          <View style={styles.hintBanner}>
            <Ionicons name="bulb-outline" size={18} color={colors.orange} />
            <Text style={styles.hintText}>{wrongPair.hint}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  scroll: { padding: 20, paddingBottom: 40, maxWidth: 720, width: '100%', alignSelf: 'center' },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  back: { color: colors.muted, fontWeight: '800', fontSize: 15 },
  modeSwitchRow: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 3,
    borderWidth: 1,
    borderColor: colors.line,
  },
  modeChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 13 },
  modeChipActive: { backgroundColor: colors.purple },
  modeChipText: { color: colors.muted, fontWeight: '800', fontSize: 12 },
  modeChipTextActive: { color: colors.white },
  hudBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  heartsRow: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  hudRight: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  comboPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
  },
  comboFever: { backgroundColor: colors.orange },
  comboHot: { backgroundColor: colors.orangePale },
  comboCool: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  comboText: { fontWeight: '800', fontSize: 13, color: colors.muted },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
  },
  timerUrgent: { backgroundColor: colors.redPale, borderColor: colors.red },
  timerText: { fontWeight: '800', fontSize: 13, color: colors.ink },
  progressTrack: {
    height: 9,
    borderRadius: 6,
    backgroundColor: colors.line,
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressFill: { height: '100%', borderRadius: 6 },
  scoreSubRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  kicker: { color: colors.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  scoreInline: { color: colors.purple, fontSize: 13, fontWeight: '800' },
  headingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 14,
    gap: 8,
  },
  heading: { color: colors.ink, fontSize: 21, fontWeight: '800' },
  calloutBadge: {
    backgroundColor: colors.pale,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  calloutText: { color: colors.purple, fontWeight: '800', fontSize: 12 },
  columns: { flexDirection: 'row', gap: 10 },
  column: { flex: 1 },
  tile: {
    backgroundColor: colors.white,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: colors.line,
    padding: 14,
    minHeight: 62,
    justifyContent: 'center',
    marginBottom: 10,
  },
  tileSelected: { borderColor: colors.purple, backgroundColor: colors.pale },
  tileWrong: { borderColor: colors.red, backgroundColor: colors.redPale },
  tileMatched: { borderColor: colors.green, backgroundColor: colors.greenPale, opacity: 0.5 },
  tileText: { color: colors.ink, fontWeight: '700', fontSize: 14, paddingRight: 18 },
  tileTextMatched: { color: colors.green },
  tileCheck: { position: 'absolute', right: 10, top: 10 },
  hintBanner: {
    backgroundColor: colors.orangePale,
    borderRadius: 14,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  hintText: { color: colors.ink, fontWeight: '700', fontSize: 13, flex: 1 },
  summaryScroll: {
    padding: 20,
    justifyContent: 'center',
    flexGrow: 1,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  summaryCard: {
    backgroundColor: colors.white,
    borderRadius: 26,
    padding: 24,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
  },
  trophyCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  bestBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.goldPale,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    marginBottom: 10,
  },
  bestBadgeText: { color: '#946800', fontWeight: '800', fontSize: 11, letterSpacing: 0.8 },
  summaryTitle: { color: colors.ink, fontSize: 24, fontWeight: '800', textAlign: 'center' },
  summarySub: { color: colors.muted, fontSize: 13, marginTop: 4, textAlign: 'center' },
  rewardPillRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  xpBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.pale,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 16,
  },
  xpBannerText: { color: colors.purple, fontWeight: '800', fontSize: 15 },
  feverNote: {
    color: colors.orange,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 10,
    textAlign: 'center',
  },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16, width: '100%' },
  metricTile: {
    width: '48%',
    backgroundColor: colors.paper,
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
  },
  metricValue: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  metricLabel: { color: colors.muted, fontSize: 11, fontWeight: '700', marginTop: 2 },
  playAgainBtn: {
    width: '100%',
    backgroundColor: colors.purple,
    borderRadius: 15,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
  },
  playAgainText: { color: colors.white, fontWeight: '800', fontSize: 15 },
  backDeckBtn: { paddingVertical: 13, marginTop: 4 },
  backDeckText: { color: colors.purple, fontWeight: '800', fontSize: 14 },
});
