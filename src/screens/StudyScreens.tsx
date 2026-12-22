import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CardExplanationResult } from '../services/scanner';
import { radii, spacing, typography } from '../theme';
import { Card, DeckType, DefinitionLang, ThemePreference } from '../types';
import {
  buildSmartQuizOptions,
  RecallGrade,
} from '../utils/gamification';
import {
  hapticLight,
  hapticSelection,
  hapticSuccess,
  hapticWarning,
} from '../utils/haptics';
import { Strings } from '../utils/i18n';
import {
  buildHintFromContext,
  nextDefinitionLang,
  resolveCardDefinition,
} from '../utils/reportParser';
import { speakTerm, stopSpeaking } from '../utils/speech';
import { useAppTheme } from '../utils/useAppTheme';

const SWIPE_THRESHOLD = 96;

export function FlashcardsScreen({
  cards,
  deckType = 'vocab',
  themePreference,
  strings,
  onGrade,
  onFinish,
  onBack,
  onExplainCard,
}: {
  cards: Card[];
  deckType?: DeckType;
  themePreference: ThemePreference;
  strings: Strings;
  onGrade: (cardId: string, grade: RecallGrade) => void;
  onFinish: (rememberedCount: number, xpEarned: number, durationSec: number) => void;
  onBack: () => void;
  onExplainCard?: (card: Card) => Promise<CardExplanationResult>;
}) {
  const theme = useAppTheme(themePreference);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [reversed, setReversed] = useState(false);
  const [defLang, setDefLang] = useState<DefinitionLang>('en');
  const [hintVisible, setHintVisible] = useState(false);
  const [contextExpanded, setContextExpanded] = useState(false);
  const [explainOpen, setExplainOpen] = useState(false);
  const [explainLoading, setExplainLoading] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);
  const [explainResult, setExplainResult] = useState<CardExplanationResult | null>(
    null
  );
  const [gradesById, setGradesById] = useState<Record<string, 'know' | 'dont_know'>>({});
  const [done, setDone] = useState(false);
  const [startedAt] = useState(() => Date.now());
  const [elapsedSec, setElapsedSec] = useState(0);

  const rememberedCount = useMemo(
    () => Object.values(gradesById).filter((g) => g === 'know').length,
    [gradesById]
  );

  const flipProgress = useSharedValue(0);
  const dragX = useSharedValue(0);
  const progressBar = useSharedValue(0);

  const card = cards[index];
  const progressRatio = cards.length
    ? (done ? cards.length : index) / cards.length
    : 0;

  useEffect(() => {
    progressBar.value = reducedMotion
      ? progressRatio
      : withTiming(progressRatio, { duration: 280 });
  }, [progressRatio, progressBar, reducedMotion]);

  useEffect(() => () => stopSpeaking(), []);

  function flipCard(nextRevealed?: boolean) {
    const target = nextRevealed ?? !revealed;
    setRevealed(target);
    hapticLight();
    flipProgress.value = reducedMotion
      ? target
        ? 180
        : 0
      : withTiming(target ? 180 : 0, {
          duration: 480,
          easing: Easing.inOut(Easing.cubic),
        });
  }

  function finishSession(finalGrades: Record<string, 'know' | 'dont_know'>) {
    const known = Object.values(finalGrades).filter((g) => g === 'know').length;
    const xpEarned = known * 10 + 10;
    const dur = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    setElapsedSec(dur);
    setDone(true);
    onFinish(known, xpEarned, dur);
  }

  function goToIndex(nextIndex: number) {
    setIndex(nextIndex);
    setRevealed(false);
    setHintVisible(false);
    setContextExpanded(false);
    setExplainResult(null);
    setExplainError(null);
    flipProgress.value = 0;
    dragX.value = 0;
  }

  async function handleExplainCurrentCard() {
    if (!card || !onExplainCard) return;
    hapticSelection();
    setExplainOpen(true);
    setExplainLoading(true);
    setExplainError(null);
    setExplainResult(null);
    try {
      const res = await onExplainCard(card);
      setExplainResult(res);
    } catch (err) {
      setExplainError(
        err instanceof Error ? err.message : 'Could not load explanation.'
      );
    } finally {
      setExplainLoading(false);
    }
  }

  function stepNext() {
    if (done) return;
    if (index >= cards.length - 1) {
      finishSession(gradesById);
      return;
    }
    goToIndex(index + 1);
  }

  function stepPrevious() {
    if (done || index <= 0) {
      dragX.value = reducedMotion ? 0 : withSpring(0);
      return;
    }
    goToIndex(index - 1);
  }

  function commitGrade(grade: RecallGrade) {
    if (!card || done) return;
    if (grade === 'again') hapticWarning();
    else hapticSuccess();

    onGrade(card.id, grade);
    const nextGrades: Record<string, 'know' | 'dont_know'> = {
      ...gradesById,
      [card.id]: grade === 'again' ? 'dont_know' : 'know',
    };
    setGradesById(nextGrades);

    if (index === cards.length - 1) {
      finishSession(nextGrades);
      return;
    }

    goToIndex(index + 1);
  }

  const nextRef = useRef(stepNext);
  nextRef.current = stepNext;
  const prevRef = useRef(stepPrevious);
  prevRef.current = stepPrevious;
  const indexRef = useRef(index);
  indexRef.current = index;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gs) =>
          Math.abs(gs.dx) > 14 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.4,
        onPanResponderMove: (_evt, gs) => {
          dragX.value = gs.dx;
        },
        onPanResponderRelease: (_evt, gs) => {
          // Swipe RIGHT -> Next card
          if (gs.dx > SWIPE_THRESHOLD) {
            dragX.value = reducedMotion
              ? 0
              : withTiming(340, { duration: 150 });
            setTimeout(() => nextRef.current(), 120);
          } else if (gs.dx < -SWIPE_THRESHOLD) {
            // Swipe LEFT -> Previous card
            if (indexRef.current <= 0) {
              dragX.value = reducedMotion ? 0 : withSpring(0);
            } else {
              dragX.value = reducedMotion
                ? 0
                : withTiming(-340, { duration: 150 });
              setTimeout(() => prevRef.current(), 120);
            }
          } else {
            dragX.value = reducedMotion ? 0 : withSpring(0);
          }
        },
        onPanResponderTerminate: () => {
          dragX.value = reducedMotion ? 0 : withSpring(0);
        },
      }),
    [dragX, reducedMotion]
  );

  const frontStyle = useAnimatedStyle(() => {
    const rotateY = interpolate(flipProgress.value, [0, 180], [0, 180]);
    const scale = interpolate(flipProgress.value, [0, 90, 180], [1, 0.96, 1]);
    const tilt = interpolate(
      dragX.value,
      [-200, 0, 200],
      [-7, 0, 7],
      Extrapolation.CLAMP
    );
    return {
      transform: [
        { perspective: 1200 },
        { translateX: dragX.value },
        { rotateZ: `${tilt}deg` },
        { scale },
        { rotateY: `${rotateY}deg` },
      ],
      opacity: flipProgress.value < 90 ? 1 : 0,
      zIndex: flipProgress.value < 90 ? 2 : 1,
    };
  });

  const backStyle = useAnimatedStyle(() => {
    const rotateY = interpolate(flipProgress.value, [0, 180], [180, 360]);
    const scale = interpolate(flipProgress.value, [0, 90, 180], [1, 0.96, 1]);
    const tilt = interpolate(
      dragX.value,
      [-200, 0, 200],
      [-7, 0, 7],
      Extrapolation.CLAMP
    );
    return {
      transform: [
        { perspective: 1200 },
        { translateX: dragX.value },
        { rotateZ: `${tilt}deg` },
        { scale },
        { rotateY: `${rotateY}deg` },
      ],
      opacity: flipProgress.value >= 90 ? 1 : 0,
      zIndex: flipProgress.value >= 90 ? 2 : 1,
    };
  });

  const progressFillStyle = useAnimatedStyle(() => ({
    width: `${Math.round(progressBar.value * 100)}%`,
  }));

  if (done) {
    const xpEarned = rememberedCount * 10 + 10;
    const accuracy = cards.length
      ? Math.round((rememberedCount / cards.length) * 100)
      : 100;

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
        <View style={styles.summaryCenter}>
          <View
            style={[
              styles.summaryCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View
              style={[styles.iconCircle, { backgroundColor: theme.successSoft }]}
            >
              <Ionicons name="checkmark-done" size={32} color={theme.success} />
            </View>
            <Text style={[styles.summaryTitle, { color: theme.text }]}>
              {strings.reviewDone}
            </Text>
            <Text style={[styles.summarySub, { color: theme.textMuted }]}>
              {rememberedCount} / {cards.length}
            </Text>

            <View style={styles.summaryMetricsRow}>
              <View
                style={[
                  styles.summaryMetricBox,
                  { backgroundColor: theme.surfaceMuted },
                ]}
              >
                <Text style={[styles.summaryMetricNum, { color: theme.accentText }]}>
                  +{xpEarned}
                </Text>
                <Text style={[styles.summaryMetricLabel, { color: theme.textMuted }]}>
                  XP earned
                </Text>
              </View>
              <View
                style={[
                  styles.summaryMetricBox,
                  { backgroundColor: theme.surfaceMuted },
                ]}
              >
                <Text style={[styles.summaryMetricNum, { color: theme.success }]}>
                  {accuracy}%
                </Text>
                <Text style={[styles.summaryMetricLabel, { color: theme.textMuted }]}>
                  Accuracy
                </Text>
              </View>
              <View
                style={[
                  styles.summaryMetricBox,
                  { backgroundColor: theme.surfaceMuted },
                ]}
              >
                <Text style={[styles.summaryMetricNum, { color: theme.text }]}>
                  {elapsedSec}s
                </Text>
                <Text style={[styles.summaryMetricLabel, { color: theme.textMuted }]}>
                  Time
                </Text>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              style={[styles.doneBtn, { backgroundColor: theme.accent }]}
              onPress={onBack}
            >
              <Text style={[styles.doneBtnText, { color: theme.onAccent }]}>
                {strings.backToDeck}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  if (!card) return null;

  const isTerminology =
    deckType === 'terminology' ||
    Boolean(card.translationRu || card.translationKz || card.context || card.topic);
  const resolvedDef = resolveCardDefinition(card, defLang);
  const hintText = isTerminology
    ? buildHintFromContext(card.term, card.context, card.matchText)
    : null;

  const frontText = !isTerminology && reversed ? card.translation : card.term;
  const backText = isTerminology
    ? resolvedDef.text
    : reversed
    ? card.term
    : card.translation;
  const frontLabel = !isTerminology && reversed ? 'TRANSLATION' : 'TERM';
  const backLabel = isTerminology
    ? `DEFINITION · ${resolvedDef.activeLang.toUpperCase()}`
    : reversed
    ? 'TERM'
    : 'TRANSLATION';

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
      <View style={styles.container}>
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Leave flashcard session"
            style={styles.topBtn}
            onPress={onBack}
          >
            <Ionicons name="chevron-back" size={20} color={theme.accentText} />
            <Text style={[styles.backText, { color: theme.accentText }]}>
              {strings.flashLeave}
            </Text>
          </Pressable>

          <Text style={[styles.counter, { color: theme.textMuted }]}>
            {index + 1} / {cards.length}
          </Text>

          {isTerminology ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Switch definition language"
              style={[
                styles.dirBtn,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
              onPress={() => {
                hapticSelection();
                setDefLang((cur) => nextDefinitionLang(cur, card));
              }}
            >
              <Ionicons
                name="language-outline"
                size={16}
                color={theme.accentText}
              />
              <Text style={[styles.dirBtnText, { color: theme.accentText }]}>
                {resolvedDef.activeLang === 'en'
                  ? strings.defLangEn
                  : resolvedDef.activeLang === 'ru'
                  ? strings.defLangRu
                  : strings.defLangKz}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Switch study direction"
              style={[
                styles.dirBtn,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
              onPress={() => {
                hapticSelection();
                setReversed((r) => !r);
                flipCard(false);
              }}
            >
              <Ionicons name="swap-horizontal" size={16} color={theme.accentText} />
              <Text style={[styles.dirBtnText, { color: theme.accentText }]}>
                {reversed ? strings.flashBackToFront : strings.flashFrontToBack}
              </Text>
            </Pressable>
          )}
        </View>

        <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
          <Animated.View
            style={[
              styles.progressFill,
              { backgroundColor: theme.accent },
              progressFillStyle,
            ]}
          />
        </View>

        <View style={styles.deckStage} {...panResponder.panHandlers}>
          {/* FRONT FACE */}
          <Animated.View
            style={[
              styles.flashCard,
              styles.cardFaceAbsolute,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
              frontStyle,
            ]}
            pointerEvents={revealed ? 'none' : 'auto'}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Flashcard front: ${frontText}. Tap to flip`}
              style={styles.cardInnerTap}
              onPress={() => flipCard(true)}
            >
              <View style={styles.cardTopRow}>
                <View style={styles.cardLabelRow}>
                  <Text style={[styles.cardLabel, { color: theme.textMuted }]}>
                    {frontLabel}
                  </Text>
                  {isTerminology && card.topic ? (
                    <View
                      style={[
                        styles.topicPill,
                        {
                          backgroundColor: theme.surfaceMuted,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.topicPillText,
                          { color: theme.accentText },
                        ]}
                      >
                        {card.topic}
                      </Text>
                    </View>
                  ) : null}
                </View>
                {(!reversed || isTerminology) && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Pronounce term"
                    style={[
                      styles.speakBtn,
                      { backgroundColor: theme.accentSoft },
                    ]}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      hapticSelection();
                      speakTerm(card.term, 'English');
                    }}
                  >
                    <Ionicons
                      name="volume-high"
                      size={20}
                      color={theme.accentText}
                    />
                  </Pressable>
                )}
              </View>

              <View style={styles.cardBodyCenter}>
                <Text style={[styles.flashTerm, { color: theme.text }]}>
                  {frontText}
                </Text>
                {!reversed && card.pronunciation ? (
                  <Text
                    style={[styles.flashPronunciation, { color: theme.accentText }]}
                  >
                    {card.pronunciation}
                  </Text>
                ) : null}

                {isTerminology && hintText ? (
                  <Pressable
                    accessibilityRole="button"
                    style={[
                      styles.hintPill,
                      {
                        backgroundColor: theme.surfaceMuted,
                        borderColor: theme.border,
                      },
                    ]}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      hapticSelection();
                      setHintVisible((v) => !v);
                    }}
                  >
                    <Ionicons
                      name="bulb-outline"
                      size={14}
                      color={theme.accentText}
                    />
                    <Text
                      style={[
                        styles.hintPillText,
                        { color: hintVisible ? theme.text : theme.accentText },
                      ]}
                    >
                      {hintVisible ? hintText : strings.showHintBtn}
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <Text style={[styles.tapHint, { color: theme.accentText }]}>
                {strings.tapToFlip}
              </Text>
            </Pressable>
          </Animated.View>

          {/* BACK FACE */}
          <Animated.View
            style={[
              styles.flashCard,
              styles.cardFaceAbsolute,
              {
                backgroundColor: theme.surface,
                borderColor: theme.accent,
              },
              backStyle,
            ]}
            pointerEvents={revealed ? 'auto' : 'none'}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Flashcard back: ${backText}. Tap to flip`}
              style={styles.cardInnerTap}
              onPress={() => flipCard(false)}
            >
              <View style={styles.cardTopRow}>
                <Text style={[styles.cardLabel, { color: theme.textMuted }]}>
                  {backLabel}
                </Text>
                <View style={styles.backHeaderActions}>
                  {onExplainCard && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Explain with source"
                      style={[
                        styles.explainPillBtn,
                        {
                          backgroundColor: theme.surfaceMuted,
                          borderColor: theme.border,
                        },
                      ]}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        handleExplainCurrentCard();
                      }}
                    >
                      <Ionicons
                        name="sparkles-outline"
                        size={14}
                        color={theme.accentText}
                      />
                      <Text
                        style={[
                          styles.explainPillText,
                          { color: theme.accentText },
                        ]}
                      >
                        {strings.explainCardBtn}
                      </Text>
                    </Pressable>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Pronounce English word"
                    style={[styles.speakBtn, { backgroundColor: theme.accentSoft }]}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      hapticSelection();
                      speakTerm(card.term, 'English');
                    }}
                  >
                    <Ionicons
                      name="volume-high"
                      size={20}
                      color={theme.accentText}
                    />
                  </Pressable>
                </View>
              </View>

              {isTerminology ? (
                <ScrollView
                  style={styles.termBackScroll}
                  contentContainerStyle={styles.termBackScrollContent}
                  showsVerticalScrollIndicator={false}
                >
                  {card.matchText ? (
                    <Text
                      style={[styles.coreMeaningText, { color: theme.accentText }]}
                    >
                      {card.matchText}
                    </Text>
                  ) : null}
                  <Text style={[styles.termDefinitionText, { color: theme.text }]}>
                    {backText}
                  </Text>

                  {card.context ? (
                    <Pressable
                      accessibilityRole="button"
                      style={[
                        styles.contextBox,
                        {
                          backgroundColor: theme.background,
                          borderColor: theme.border,
                        },
                      ]}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        hapticSelection();
                        setContextExpanded((v) => !v);
                      }}
                    >
                      <View style={styles.contextHeaderRow}>
                        <Text
                          style={[
                            styles.contextHeaderLabel,
                            { color: theme.textMuted },
                          ]}
                        >
                          {strings.inContextLabel}
                        </Text>
                        <Ionicons
                          name={contextExpanded ? 'chevron-up' : 'chevron-down'}
                          size={16}
                          color={theme.textMuted}
                        />
                      </View>
                      {contextExpanded ? (
                        <Text
                          style={[styles.contextBodyText, { color: theme.text }]}
                        >
                          {card.context}
                        </Text>
                      ) : (
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.contextBodyText,
                            { color: theme.textMuted },
                          ]}
                        >
                          {card.context}
                        </Text>
                      )}
                    </Pressable>
                  ) : null}

                  {card.sourceTitle ? (
                    <View style={styles.sourceCitationRow}>
                      <Ionicons
                        name="library-outline"
                        size={13}
                        color={theme.textMuted}
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.sourceCitationText,
                          { color: theme.textMuted },
                        ]}
                      >
                        {card.sourceTitle}
                      </Text>
                    </View>
                  ) : null}
                </ScrollView>
              ) : (
                <View style={styles.cardBodyCenter}>
                  <Text style={[styles.flashTranslation, { color: theme.text }]}>
                    {backText}
                  </Text>
                  <View
                    style={[styles.divider, { backgroundColor: theme.border }]}
                  />
                  <Text style={[styles.cardContextTerm, { color: theme.textMuted }]}>
                    {frontText}
                  </Text>
                </View>
              )}

              <Text style={[styles.tapHint, { color: theme.textMuted }]}>
                {strings.swipeHint}
              </Text>
            </Pressable>
          </Animated.View>
        </View>

        {/* EXPLAIN WITH SOURCE MODAL */}
        <Modal
          visible={explainOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setExplainOpen(false)}
        >
          <View
            style={[styles.explainBackdrop, { backgroundColor: theme.overlay }]}
          >
            <View
              style={[
                styles.explainModalCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.cardTopRow}>
                <View style={styles.cardLabelRow}>
                  <Ionicons
                    name="sparkles"
                    size={18}
                    color={theme.accentText}
                  />
                  <Text style={[styles.explainTitle, { color: theme.text }]}>
                    {card.term}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close explanation"
                  onPress={() => setExplainOpen(false)}
                  style={styles.explainCloseHit}
                >
                  <Ionicons name="close" size={22} color={theme.textMuted} />
                </Pressable>
              </View>

              {explainLoading ? (
                <View style={styles.explainLoadingWrap}>
                  <ActivityIndicator size="small" color={theme.accent} />
                  <Text style={[styles.explainBody, { color: theme.textMuted }]}>
                    {strings.explainLoading}
                  </Text>
                </View>
              ) : explainError ? (
                <Text style={[styles.explainBody, { color: theme.danger }]}>
                  {explainError}
                </Text>
              ) : explainResult ? (
                <ScrollView style={styles.explainScroll}>
                  <Text style={[styles.explainBody, { color: theme.text }]}>
                    {explainResult.explanation}
                  </Text>
                  {explainResult.example ? (
                    <View
                      style={[
                        styles.contextBox,
                        {
                          backgroundColor: theme.background,
                          borderColor: theme.border,
                          marginTop: spacing.sm,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.contextHeaderLabel,
                          { color: theme.accentText },
                        ]}
                      >
                        {strings.inContextLabel}
                      </Text>
                      <Text style={[styles.contextBodyText, { color: theme.text }]}>
                        {explainResult.example}
                      </Text>
                    </View>
                  ) : null}
                  {explainResult.sourceQuote ? (
                    <Text
                      style={[
                        styles.sourceCitationText,
                        { color: theme.textMuted, marginTop: spacing.sm },
                      ]}
                    >
                      “{explainResult.sourceQuote}”
                    </Text>
                  ) : null}
                </ScrollView>
              ) : null}
            </View>
          </View>
        </Modal>

        <View style={styles.gradeRow}>
          <Pressable
            accessibilityRole="button"
            style={[
              styles.gradeBtn,
              {
                backgroundColor: theme.dangerSoft,
                borderColor: theme.danger,
                borderWidth: gradesById[card.id] === 'dont_know' ? 2.5 : 1.5,
              },
            ]}
            onPress={() => commitGrade('again')}
          >
            <Ionicons name="close-circle-outline" size={20} color={theme.danger} />
            <Text style={[styles.gradeTitle, { color: theme.danger }]}>
              {strings.dontKnow}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            style={[
              styles.gradeBtn,
              {
                backgroundColor: theme.successSoft,
                borderColor: theme.success,
                borderWidth: gradesById[card.id] === 'know' ? 2.5 : 1.5,
              },
            ]}
            onPress={() => commitGrade('good')}
          >
            <Ionicons
              name="checkmark-circle-outline"
              size={20}
              color={theme.success}
            />
            <Text style={[styles.gradeTitle, { color: theme.success }]}>
              {strings.know}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function buildOptions(
  sessionCards: Card[],
  poolCards: Card[],
  index: number
): string[] {
  const current = sessionCards[index];
  if (!current) return [];
  const combinedPool = poolCards.length ? poolCards : sessionCards;
  return buildSmartQuizOptions(current, combinedPool);
}

export function QuizScreen({
  cards,
  distractorPool,
  quizTitle = 'Quick Quiz',
  quizSubtitle,
  themePreference,
  strings,
  onCardResult,
  onFinish,
  onBack,
}: {
  cards: Card[];
  distractorPool?: Card[];
  quizTitle?: string;
  quizSubtitle?: string;
  themePreference: ThemePreference;
  strings: Strings;
  onCardResult: (cardId: string, correct: boolean) => void;
  onFinish: (score: number, xpEarned: number, durationSec: number) => void;
  onBack: () => void;
}) {
  const theme = useAppTheme(themePreference);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [feedback, setFeedback] = useState<{
    selected: string;
    correct: string;
  } | null>(null);
  const [done, setDone] = useState(false);
  const [startedAt] = useState(() => Date.now());
  const [elapsedSec, setElapsedSec] = useState(0);
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressBar = useSharedValue(0);

  const options = useMemo(
    () => buildOptions(cards, distractorPool ?? cards, index),
    [cards, distractorPool, index]
  );
  const card = cards[index];
  const progressRatio = cards.length
    ? (done ? cards.length : index) / cards.length
    : 0;

  useEffect(() => {
    progressBar.value = reducedMotion
      ? progressRatio
      : withTiming(progressRatio, { duration: 250 });
  }, [progressRatio, progressBar, reducedMotion]);

  useEffect(
    () => () => {
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
      stopSpeaking();
    },
    []
  );

  const progressFillStyle = useAnimatedStyle(() => ({
    width: `${Math.round(progressBar.value * 100)}%`,
  }));

  function advanceFromQuestion(wasCorrect: boolean) {
    const nextScore = score + (wasCorrect ? 1 : 0);
    if (index === cards.length - 1) {
      const xpEarned = nextScore * 12 + 10;
      const dur = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      setElapsedSec(dur);
      setDone(true);
      onFinish(nextScore, xpEarned, dur);
      return;
    }
    setIndex((i) => i + 1);
    setFeedback(null);
  }

  function answer(value: string) {
    if (!card || feedback) return;
    const isCorrect = value === card.translation;
    setFeedback({ selected: value, correct: card.translation });
    onCardResult(card.id, isCorrect);

    if (isCorrect) {
      hapticSuccess();
      setScore((s) => s + 1);
      // Auto-advance smoothly after 650ms on correct answers.
      advanceTimerRef.current = setTimeout(() => {
        advanceFromQuestion(true);
      }, 650);
    } else {
      hapticWarning();
    }
  }

  if (done) {
    const xpEarned = score * 12 + 10;
    const accuracy = cards.length ? Math.round((score / cards.length) * 100) : 0;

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
        <View style={styles.summaryCenter}>
          <View
            style={[
              styles.summaryCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View
              style={[styles.iconCircle, { backgroundColor: theme.accentSoft }]}
            >
              <Ionicons name="ribbon" size={32} color={theme.accentText} />
            </View>
            <Text style={[styles.summaryTitle, { color: theme.text }]}>
              {quizTitle} complete
            </Text>
            <Text style={[styles.summarySub, { color: theme.textMuted }]}>
              {score} of {cards.length} correct
            </Text>

            <View style={styles.summaryMetricsRow}>
              <View
                style={[
                  styles.summaryMetricBox,
                  { backgroundColor: theme.surfaceMuted },
                ]}
              >
                <Text style={[styles.summaryMetricNum, { color: theme.accentText }]}>
                  +{xpEarned}
                </Text>
                <Text style={[styles.summaryMetricLabel, { color: theme.textMuted }]}>
                  XP earned
                </Text>
              </View>
              <View
                style={[
                  styles.summaryMetricBox,
                  { backgroundColor: theme.surfaceMuted },
                ]}
              >
                <Text style={[styles.summaryMetricNum, { color: theme.success }]}>
                  {accuracy}%
                </Text>
                <Text style={[styles.summaryMetricLabel, { color: theme.textMuted }]}>
                  Accuracy
                </Text>
              </View>
              <View
                style={[
                  styles.summaryMetricBox,
                  { backgroundColor: theme.surfaceMuted },
                ]}
              >
                <Text style={[styles.summaryMetricNum, { color: theme.text }]}>
                  {elapsedSec}s
                </Text>
                <Text style={[styles.summaryMetricLabel, { color: theme.textMuted }]}>
                  Time
                </Text>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              style={[styles.doneBtn, { backgroundColor: theme.accent }]}
              onPress={onBack}
            >
              <Text style={[styles.doneBtnText, { color: theme.onAccent }]}>
                {strings.backToDeck}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  if (!card) return null;
  const answered = Boolean(feedback);
  const isRight = feedback?.selected === feedback?.correct;
  const lapses = card.lapses ?? 0;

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
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            style={styles.topBtn}
            onPress={onBack}
          >
            <Ionicons name="chevron-back" size={20} color={theme.accentText} />
            <Text style={[styles.backText, { color: theme.accentText }]}>
              {strings.quizQuit}
            </Text>
          </Pressable>
          <Text style={[styles.counter, { color: theme.textMuted }]}>
            {index + 1} / {cards.length} · {score} pts
          </Text>
        </View>

        <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
          <Animated.View
            style={[
              styles.progressFill,
              { backgroundColor: theme.accent },
              progressFillStyle,
            ]}
          />
        </View>

        <Text style={[styles.kicker, { color: theme.textMuted }]}>
          {quizTitle.toUpperCase()}
        </Text>
        <Text style={[styles.quizHeading, { color: theme.text }]}>
          {quizSubtitle || 'Pick the matching translation.'}
        </Text>

        <View
          style={[
            styles.quizPrompt,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <View style={styles.quizPromptHeader}>
            {lapses > 0 ? (
              <View
                style={[styles.lapseBadge, { backgroundColor: theme.warningSoft }]}
              >
                <Ionicons name="alert-circle" size={14} color={theme.warning} />
                <Text style={[styles.lapseText, { color: theme.warning }]}>
                  Missed {lapses}x
                </Text>
              </View>
            ) : (
              <View />
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Pronounce term"
              style={[styles.speakBtn, { backgroundColor: theme.accentSoft }]}
              onPress={() => {
                hapticSelection();
                speakTerm(card.term, 'English');
              }}
            >
              <Ionicons name="volume-high" size={20} color={theme.accentText} />
            </Pressable>
          </View>

          <Text style={[styles.flashTerm, { color: theme.text }]}>
            {card.term}
          </Text>
          {card.pronunciation ? (
            <Text
              style={[styles.flashPronunciation, { color: theme.accentText }]}
            >
              {card.pronunciation}
            </Text>
          ) : null}
        </View>

        {options.map((option) => {
          const isCorrectChoice = answered && option === feedback?.correct;
          const isWrongChoice =
            answered && option === feedback?.selected && !isRight;

          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              disabled={answered}
              onPress={() => answer(option)}
              style={[
                styles.answer,
                {
                  backgroundColor: isCorrectChoice
                    ? theme.successSoft
                    : isWrongChoice
                    ? theme.dangerSoft
                    : theme.surface,
                  borderColor: isCorrectChoice
                    ? theme.success
                    : isWrongChoice
                    ? theme.danger
                    : theme.border,
                },
              ]}
            >
              <Text style={[styles.answerText, { color: theme.text }]}>
                {option}
              </Text>
              {(isCorrectChoice || isWrongChoice) && (
                <Ionicons
                  name={isCorrectChoice ? 'checkmark-circle' : 'close-circle'}
                  size={20}
                  color={isCorrectChoice ? theme.success : theme.danger}
                />
              )}
            </Pressable>
          );
        })}

        {feedback && !isRight && (
          <View
            style={[
              styles.feedbackBox,
              { backgroundColor: theme.surface, borderColor: theme.danger },
            ]}
          >
            <View style={styles.feedbackRow}>
              <Ionicons
                name="information-circle-outline"
                size={20}
                color={theme.danger}
              />
              <Text style={[styles.feedbackText, { color: theme.text }]}>
                Correct answer: “{feedback.correct}”
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              style={[styles.feedbackButton, { backgroundColor: theme.accent }]}
              onPress={() => advanceFromQuestion(false)}
            >
              <Text style={[styles.feedbackButtonText, { color: theme.onAccent }]}>
                {index === cards.length - 1 ? strings.quizResults : strings.quizContinue}
              </Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: {
    flex: 1,
    padding: spacing.sm,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  scroll: {
    padding: spacing.sm,
    paddingBottom: spacing.xxl,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
    marginBottom: spacing.xs,
  },
  topBtn: {
    minHeight: 48,
    minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  backText: { ...typography.label },
  counter: { ...typography.numeric },
  dirBtn: {
    minHeight: 48,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  dirBtnText: { ...typography.caption },
  progressTrack: {
    height: 8,
    borderRadius: radii.full,
    overflow: 'hidden',
    marginBottom: spacing.md,
  },
  progressFill: { height: '100%', borderRadius: radii.full },
  deckStage: {
    flex: 1,
    minHeight: 340,
    position: 'relative',
    marginBottom: spacing.sm,
  },
  cardFaceAbsolute: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backfaceVisibility: 'hidden',
  },
  flashCard: {
    borderRadius: radii.xl,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cardInnerTap: {
    flex: 1,
    padding: spacing.md,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTopRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
  },
  cardLabel: { ...typography.caption, letterSpacing: 1.2 },
  speakBtn: {
    width: 48,
    height: 48,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBodyCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: 320,
    width: '100%',
    paddingVertical: spacing.sm,
  },
  flashTerm: {
    ...typography.display,
    textAlign: 'center',
  },
  flashPronunciation: {
    ...typography.bodyStrong,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  flashTranslation: {
    ...typography.title,
    textAlign: 'center',
  },
  divider: {
    width: 64,
    height: 2,
    marginVertical: spacing.sm,
  },
  cardContextTerm: {
    ...typography.body,
    textAlign: 'center',
  },
  tapHint: {
    ...typography.caption,
    textAlign: 'center',
  },
  gradeRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  gradeBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  gradeTitle: { ...typography.bodyStrong },
  gradeSub: { ...typography.caption },
  gradeCenter: { alignItems: 'center' },
  kicker: { ...typography.caption, letterSpacing: 1.2 },
  quizHeading: { ...typography.title, marginTop: 4 },
  quizPrompt: {
    borderRadius: radii.xl,
    padding: spacing.md,
    alignItems: 'center',
    marginVertical: spacing.sm,
    borderWidth: 1,
  },
  quizPromptHeader: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  lapseBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
    borderRadius: radii.sm,
  },
  lapseText: { ...typography.caption },
  answer: {
    minHeight: 56,
    borderRadius: radii.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginBottom: spacing.xs,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.xs,
  },
  answerText: { ...typography.bodyStrong, textAlign: 'center' },
  feedbackBox: {
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.sm,
    marginTop: spacing.xs,
    gap: spacing.sm,
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  feedbackText: { ...typography.bodyStrong, flex: 1 },
  feedbackButton: {
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedbackButtonText: { ...typography.label },
  summaryCenter: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.md,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  summaryCard: {
    borderRadius: radii.xl,
    padding: spacing.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  summaryTitle: { ...typography.title, textAlign: 'center' },
  summarySub: { ...typography.body, marginTop: spacing.xs, textAlign: 'center' },
  summaryMetricsRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    width: '100%',
    marginTop: spacing.md,
  },
  summaryMetricBox: {
    flex: 1,
    borderRadius: radii.md,
    padding: spacing.sm,
    alignItems: 'center',
  },
  summaryMetricNum: { ...typography.numericLarge },
  summaryMetricLabel: { ...typography.caption, marginTop: 4 },
  doneBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.md,
  },
  doneBtnText: { ...typography.bodyStrong },
  cardLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 1,
  },
  topicPill: {
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
  },
  topicPillText: { ...typography.caption },
  hintPill: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    maxWidth: 320,
  },
  hintPillText: { ...typography.caption, flexShrink: 1 },
  backHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  explainPillBtn: {
    minHeight: 36,
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  explainPillText: { ...typography.caption },
  termBackScroll: {
    flex: 1,
    width: '100%',
    marginVertical: spacing.xs,
  },
  termBackScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  coreMeaningText: {
    ...typography.heading,
    textAlign: 'left',
  },
  termDefinitionText: {
    ...typography.body,
    textAlign: 'left',
  },
  contextBox: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.sm,
    gap: 6,
  },
  contextHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  contextHeaderLabel: {
    ...typography.caption,
    letterSpacing: 0.8,
  },
  contextBodyText: {
    ...typography.caption,
    lineHeight: 20,
  },
  sourceCitationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  sourceCitationText: {
    ...typography.caption,
    flex: 1,
  },
  explainBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.md,
  },
  explainModalCard: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.md,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
    maxHeight: '75%',
  },
  explainTitle: { ...typography.heading, flexShrink: 1 },
  explainCloseHit: {
    minWidth: 40,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  explainLoadingWrap: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
    gap: spacing.sm,
  },
  explainScroll: { marginTop: spacing.sm },
  explainBody: { ...typography.body },
});
