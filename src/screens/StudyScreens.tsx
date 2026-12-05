import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors } from '../theme';
import { Card } from '../types';

export function FlashcardsScreen({
  cards,
  onGrade,
  onFinish,
  onBack,
}: {
  cards: Card[];
  onGrade: (cardId: string, remembered: boolean) => void;
  onFinish: (rememberedCount: number, xpEarned: number) => void;
  onBack: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [rememberedCount, setRememberedCount] = useState(0);
  const [done, setDone] = useState(false);

  const card = cards[index];
  const progressPct = cards.length
    ? Math.round(((done ? cards.length : index) / cards.length) * 100)
    : 0;

  function handleGrade(remembered: boolean) {
    if (!card) return;
    onGrade(card.id, remembered);
    const nextRemembered = rememberedCount + (remembered ? 1 : 0);
    setRememberedCount(nextRemembered);

    if (index === cards.length - 1) {
      const xpEarned = nextRemembered * 10 + 10;
      setDone(true);
      onFinish(nextRemembered, xpEarned);
      return;
    }
    setIndex((i) => i + 1);
    setRevealed(false);
  }

  if (done) {
    const xpEarned = rememberedCount * 10 + 10;
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.summaryCenter}>
          <View style={styles.summaryCard}>
            <View style={styles.iconCircle}>
              <Ionicons name="checkmark-done" size={38} color={colors.green} />
            </View>
            <Text style={styles.summaryTitle}>Review Complete!</Text>
            <Text style={styles.summarySub}>
              You recalled {rememberedCount} of {cards.length} cards.
            </Text>
            <View style={styles.xpBadge}>
              <Ionicons name="flash" size={18} color={colors.purple} />
              <Text style={styles.xpBadgeText}>+{xpEarned} XP</Text>
            </View>
            <Pressable style={styles.doneBtn} onPress={onBack}>
              <Text style={styles.doneBtnText}>Continue</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (!card) return null;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <View style={styles.topBar}>
          <Pressable onPress={onBack}>
            <Text style={styles.back}>‹  Leave</Text>
          </Pressable>
          <Text style={styles.counter}>
            {index + 1} / {cards.length} · Smart Review
          </Text>
        </View>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
        </View>

        <Pressable onPress={() => setRevealed(true)} style={styles.flashCard}>
          <Text style={styles.cardLabel}>TERM</Text>
          <Text style={styles.flashTerm}>{card.term}</Text>
          {card.pronunciation ? (
            <Text style={styles.flashPronunciation}>{card.pronunciation}</Text>
          ) : null}
          {revealed ? (
            <>
              <View style={styles.divider} />
              <Text style={styles.cardLabel}>TRANSLATION</Text>
              <Text style={styles.flashTranslation}>{card.translation}</Text>
            </>
          ) : (
            <Text style={styles.tapHint}>Tap to reveal answer</Text>
          )}
        </Pressable>

        {revealed ? (
          <View style={styles.gradeRow}>
            <Pressable
              style={styles.againButton}
              onPress={() => handleGrade(false)}
            >
              <Text style={styles.gradeTitle}>Again</Text>
              <Text style={styles.gradeSub}>In 10 min</Text>
            </Pressable>
            <Pressable
              style={styles.knowButton}
              onPress={() => handleGrade(true)}
            >
              <Text style={styles.gradeTitle}>Got it</Text>
              <Text style={styles.gradeSub}>
                {card.interval ? `In ${card.interval * 2} days` : 'Tomorrow'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <Text style={styles.centerHint}>Try to recall before flipping.</Text>
        )}
      </View>
    </SafeAreaView>
  );
}

function buildOptions(cards: Card[], index: number): string[] {
  const answer = cards[index]?.translation ?? '';
  const distractors = cards
    .filter((item) => item.translation !== answer)
    .sort(() => Math.random() - 0.5)
    .slice(0, 3)
    .map((item) => item.translation);
  return [answer, ...distractors].sort(() => Math.random() - 0.5);
}

export function QuizScreen({
  cards,
  onCardResult,
  onFinish,
  onBack,
}: {
  cards: Card[];
  onCardResult: (cardId: string, correct: boolean) => void;
  onFinish: (score: number, xpEarned: number) => void;
  onBack: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [feedback, setFeedback] = useState<{
    selected: string;
    correct: string;
  } | null>(null);
  const [done, setDone] = useState(false);

  const options = useMemo(() => buildOptions(cards, index), [cards, index]);
  const card = cards[index];
  const progressPct = cards.length
    ? Math.round(((done ? cards.length : index) / cards.length) * 100)
    : 0;

  function answer(value: string) {
    if (!card || feedback) return;
    const isCorrect = value === card.translation;
    setFeedback({ selected: value, correct: card.translation });
    onCardResult(card.id, isCorrect);
    if (isCorrect) setScore((s) => s + 1);
  }

  function nextQuestion() {
    if (index === cards.length - 1) {
      const xpEarned = score * 12 + 10;
      setDone(true);
      onFinish(score, xpEarned);
      return;
    }
    setIndex((i) => i + 1);
    setFeedback(null);
  }

  if (done) {
    const xpEarned = score * 12 + 10;
    const accuracy = cards.length ? Math.round((score / cards.length) * 100) : 0;
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.summaryCenter}>
          <View style={styles.summaryCard}>
            <View style={styles.iconCircle}>
              <Ionicons name="ribbon" size={38} color={colors.purple} />
            </View>
            <Text style={styles.summaryTitle}>Quiz Complete!</Text>
            <Text style={styles.summarySub}>
              {score} / {cards.length} correct ({accuracy}%)
            </Text>
            <View style={styles.xpBadge}>
              <Ionicons name="flash" size={18} color={colors.purple} />
              <Text style={styles.xpBadgeText}>+{xpEarned} XP</Text>
            </View>
            <Pressable style={styles.doneBtn} onPress={onBack}>
              <Text style={styles.doneBtnText}>Back to Deck</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (!card) return null;
  const answered = Boolean(feedback);
  const isRight = feedback?.selected === feedback?.correct;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.topBar}>
          <Pressable onPress={onBack}>
            <Text style={styles.back}>‹  Quit</Text>
          </Pressable>
          <Text style={styles.counter}>
            {index + 1} / {cards.length} · {score} correct
          </Text>
        </View>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
        </View>

        <Text style={styles.kicker}>QUICK QUIZ</Text>
        <Text style={styles.quizHeading}>Pick the matching translation.</Text>

        <View style={styles.quizPrompt}>
          <Text style={styles.flashTerm}>{card.term}</Text>
        </View>

        {options.map((option) => (
          <Pressable
            key={option}
            disabled={answered}
            onPress={() => answer(option)}
            style={[
              styles.answer,
              answered && option === feedback?.correct && styles.correctAnswer,
              answered &&
                option === feedback?.selected &&
                !isRight &&
                styles.wrongAnswer,
            ]}
          >
            <Text style={styles.answerText}>{option}</Text>
            <Ionicons
              name={
                answered && option === feedback?.correct
                  ? 'checkmark-circle'
                  : answered && option === feedback?.selected
                  ? 'close-circle'
                  : 'chevron-forward'
              }
              size={20}
              color={
                answered && option === feedback?.correct
                  ? colors.green
                  : answered && option === feedback?.selected
                  ? colors.red
                  : '#AAA8B8'
              }
            />
          </Pressable>
        ))}

        {feedback && (
          <View style={styles.feedbackBox}>
            <Ionicons
              name={isRight ? 'checkmark-circle-outline' : 'information-circle-outline'}
              size={22}
              color={isRight ? colors.green : colors.orange}
            />
            <Text style={styles.feedbackText}>
              {isRight
                ? 'Correct! +12 XP'
                : `Correct answer: “${feedback.correct}”`}
            </Text>
            <Pressable style={styles.feedbackButton} onPress={nextQuestion}>
              <Text style={styles.feedbackButtonText}>
                {index === cards.length - 1 ? 'See Results' : 'Continue'}
              </Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  container: { flex: 1, padding: 20, maxWidth: 640, width: '100%', alignSelf: 'center' },
  scroll: { padding: 20, paddingBottom: 40, maxWidth: 640, width: '100%', alignSelf: 'center' },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  back: { color: colors.purple, fontWeight: '800', fontSize: 15 },
  counter: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  progressTrack: { height: 8, borderRadius: 5, backgroundColor: colors.line, overflow: 'hidden', marginBottom: 20 },
  progressFill: { height: '100%', backgroundColor: colors.purple, borderRadius: 5 },
  flashCard: {
    width: '100%',
    minHeight: 290,
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  cardLabel: { color: colors.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  flashTerm: { color: colors.ink, fontSize: 30, fontWeight: '800', textAlign: 'center', marginTop: 10 },
  flashPronunciation: { color: colors.purple, fontSize: 15, fontWeight: '600', textAlign: 'center', marginTop: 6 },
  tapHint: { color: colors.purple, fontWeight: '700', marginTop: 36 },
  divider: { width: 60, height: 2, backgroundColor: colors.line, marginVertical: 22 },
  flashTranslation: { color: colors.purple, fontWeight: '800', fontSize: 24, textAlign: 'center', marginTop: 10 },
  centerHint: { color: colors.muted, textAlign: 'center', marginTop: 22 },
  gradeRow: { flexDirection: 'row', gap: 10, marginTop: 18 },
  againButton: { flex: 1, backgroundColor: colors.orangePale, borderRadius: 15, padding: 15, alignItems: 'center' },
  knowButton: { flex: 1, backgroundColor: colors.greenPale, borderRadius: 15, padding: 15, alignItems: 'center' },
  gradeTitle: { color: colors.ink, fontWeight: '800', fontSize: 15 },
  gradeSub: { color: colors.muted, fontSize: 12, marginTop: 3 },
  kicker: { color: colors.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
  quizHeading: { color: colors.ink, fontSize: 22, fontWeight: '800', marginTop: 4 },
  quizPrompt: {
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 30,
    alignItems: 'center',
    marginVertical: 20,
    borderWidth: 1,
    borderColor: colors.line,
  },
  answer: {
    backgroundColor: colors.white,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  correctAnswer: { borderColor: colors.green, backgroundColor: colors.greenPale },
  wrongAnswer: { borderColor: colors.red, backgroundColor: colors.redPale },
  answerText: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  feedbackBox: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: 15,
    marginTop: 14,
    gap: 10,
  },
  feedbackText: { color: colors.ink, fontWeight: '700', fontSize: 14 },
  feedbackButton: { backgroundColor: colors.purple, borderRadius: 12, padding: 13, alignItems: 'center' },
  feedbackButtonText: { color: colors.white, fontWeight: '800' },
  summaryCenter: { flex: 1, justifyContent: 'center', padding: 24, maxWidth: 460, width: '100%', alignSelf: 'center' },
  summaryCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 26,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.pale,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  summaryTitle: { color: colors.ink, fontSize: 23, fontWeight: '800' },
  summarySub: { color: colors.muted, fontSize: 14, marginTop: 6 },
  xpBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.pale,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    marginTop: 16,
  },
  xpBadgeText: { color: colors.purple, fontWeight: '800', fontSize: 15 },
  doneBtn: {
    width: '100%',
    backgroundColor: colors.purple,
    borderRadius: 14,
    padding: 15,
    alignItems: 'center',
    marginTop: 20,
  },
  doneBtnText: { color: colors.white, fontWeight: '800', fontSize: 15 },
});
