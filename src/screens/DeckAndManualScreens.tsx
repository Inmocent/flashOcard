import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DeckStylePatch,
  DeckStylePickerModal,
} from '../components/DeckStylePickerModal';
import { COVER_PRESETS, radii, spacing, typography } from '../theme';
import { Card, Deck, ThemePreference } from '../types';
import { isCardDue } from '../utils/gamification';
import { hapticSelection } from '../utils/haptics';
import { Strings } from '../utils/i18n';
import { speakTerm } from '../utils/speech';
import { useAppTheme } from '../utils/useAppTheme';

export function DeckScreen({
  deck,
  cards,
  themePreference,
  strings,
  onBack,
  onImportIntoDeck,
  onManual,
  onFlashcards,
  onMatch,
  onQuiz,
  onUpdateCard,
  onDeleteCard,
  onUpdateDeckStyle,
}: {
  deck: Deck;
  cards: Card[];
  themePreference: ThemePreference;
  strings: Strings;
  onBack: () => void;
  onImportIntoDeck: () => void;
  onManual: () => void;
  onFlashcards: () => void;
  onMatch: () => void;
  onQuiz: () => void;
  onUpdateCard: (
    cardId: string,
    patch: { term: string; pronunciation?: string; translation: string }
  ) => void;
  onDeleteCard: (cardId: string) => void;
  onUpdateDeckStyle?: (deckId: string, patch: DeckStylePatch) => void;
}) {
  const theme = useAppTheme(themePreference);
  const insets = useSafeAreaInsets();
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [editTerm, setEditTerm] = useState('');
  const [editPronunciation, setEditPronunciation] = useState('');
  const [editTranslation, setEditTranslation] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [stylePickerOpen, setStylePickerOpen] = useState(false);

  const coverPreset = COVER_PRESETS.find((p) => p.id === deck.coverPresetId);
  const hasCustomBanner = Boolean(deck.coverImageUrl || coverPreset);
  const deckIconName = (deck.iconName || 'albums-outline') as keyof typeof Ionicons.glyphMap;

  const avgMastery = cards.length
    ? Math.round(cards.reduce((sum, c) => sum + (c.mastery ?? 0), 0) / cards.length)
    : 0;
  const dueCount = cards.filter((c) => isCardDue(c)).length;

  const filteredCards = filterCards(cards, searchQuery);

  function openEdit(card: Card) {
    hapticSelection();
    setEditingCard(card);
    setEditTerm(card.term);
    setEditPronunciation(card.pronunciation ?? '');
    setEditTranslation(card.translation);
  }

  function saveEdit() {
    if (!editingCard || !editTerm.trim() || !editTranslation.trim()) return;
    onUpdateCard(editingCard.id, {
      term: editTerm.trim(),
      pronunciation: editPronunciation.trim() || undefined,
      translation: editTranslation.trim(),
    });
    setEditingCard(null);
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
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topActions}>
          <Pressable
            accessibilityRole="button"
            style={styles.backBtn}
            onPress={onBack}
          >
            <Ionicons name="chevron-back" size={20} color={theme.accentText} />
            <Text style={[styles.back, { color: theme.accentText }]}>
              {strings.allDecksBack}
            </Text>
          </Pressable>
          {onUpdateDeckStyle && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={strings.customizeDeckTitle}
              style={[
                styles.customizeBtn,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              onPress={() => setStylePickerOpen(true)}
            >
              <Ionicons
                name="color-palette-outline"
                size={18}
                color={theme.accentText}
              />
            </Pressable>
          )}
        </View>

        <View
          style={[
            styles.detailTitle,
            hasCustomBanner && [
              styles.detailBanner,
              {
                backgroundColor: coverPreset?.bg ?? theme.surface,
                borderColor: theme.border,
              },
            ],
          ]}
        >
          {deck.coverImageUrl ? (
            <>
              <Image
                source={{ uri: deck.coverImageUrl }}
                style={StyleSheet.absoluteFillObject}
                resizeMode="cover"
              />
              <View style={styles.bannerScrim} />
            </>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={strings.customizeDeckTitle}
            onPress={() => onUpdateDeckStyle && setStylePickerOpen(true)}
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
              <Ionicons name={deckIconName} size={24} color="#FFFFFF" />
            )}
          </Pressable>
          <View style={styles.grow}>
            <Text
              style={[
                styles.heading,
                { color: hasCustomBanner ? '#F2F1EC' : theme.text },
              ]}
            >
              {deck.title}
            </Text>
            <Text
              style={[
                styles.sub,
                { color: hasCustomBanner ? '#D1D0C5' : theme.textMuted },
              ]}
            >
              {deck.language} · {strings.cardsCount(cards.length)} ·{' '}
              {strings.masteredPct(avgMastery)}
            </Text>
            {deck.bestMatchScore !== undefined && (
              <View style={styles.bestRow}>
                <Ionicons
                  name="trophy-outline"
                  size={14}
                  color={hasCustomBanner ? theme.accent : theme.accentText}
                />
                <Text
                  style={[
                    styles.bestLine,
                    { color: hasCustomBanner ? theme.accent : theme.accentText },
                  ]}
                >
                  {deck.bestMatchScore} pts ({deck.bestMatchTimeSec ?? 0}s)
                </Text>
              </View>
            )}
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          style={[styles.bigButton, { backgroundColor: theme.accent }]}
          onPress={onFlashcards}
        >
          <View>
            <Text style={[styles.bigButtonText, { color: theme.onAccent }]}>
              {strings.startReview}
            </Text>
            <Text style={[styles.bigButtonSub, { color: theme.onAccent }]}>
              {strings.dueWaiting(dueCount)}
            </Text>
          </View>
          <Ionicons name="arrow-forward" size={22} color={theme.onAccent} />
        </Pressable>

        {/* INTERACTIVE MODE BUTTONS */}
        <View style={styles.modeRow}>
          <Pressable
            accessibilityRole="button"
            style={[
              styles.modeButton,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
            onPress={onMatch}
          >
            <View
              style={[styles.modeIconWrap, { backgroundColor: theme.warningSoft }]}
            >
              <Ionicons name="git-compare-outline" size={20} color={theme.warning} />
            </View>
            <Text style={[styles.modeText, { color: theme.text }]}>
              {strings.matchMode}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[
              styles.modeButton,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
            onPress={onQuiz}
          >
            <View
              style={[styles.modeIconWrap, { backgroundColor: theme.accentSoft }]}
            >
              <Ionicons name="checkbox-outline" size={20} color={theme.accentText} />
            </View>
            <Text style={[styles.modeText, { color: theme.text }]}>
              {strings.quizMode}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            style={[
              styles.modeButton,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
            onPress={onImportIntoDeck}
          >
            <View
              style={[styles.modeIconWrap, { backgroundColor: theme.successSoft }]}
            >
              <Ionicons name="scan-outline" size={20} color={theme.success} />
            </View>
            <Text style={[styles.modeText, { color: theme.text }]}>
              {strings.scanMode}
            </Text>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          style={[
            styles.manualButton,
            { backgroundColor: theme.accentSoft, borderColor: theme.accent },
          ]}
          onPress={onManual}
        >
          <Ionicons name="add-circle-outline" size={20} color={theme.accentText} />
          <Text style={[styles.manualButtonText, { color: theme.accentText }]}>
            {strings.addManualBtn}
          </Text>
        </Pressable>

        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {strings.cardsCount(cards.length)}
          </Text>
        </View>

        {cards.length > 4 && (
          <View
            style={[
              styles.searchBox,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Ionicons name="search-outline" size={18} color={theme.textMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={strings.searchCards}
              placeholderTextColor={theme.textMuted}
              style={[styles.searchInput, { color: theme.text }]}
            />
          </View>
        )}

        {filteredCards.length ? (
          filteredCards.map((card) => {
            const due = isCardDue(card);
            return (
              <View
                key={card.id}
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${card.term}`}
                  style={styles.cardMainPress}
                  onPress={() => openEdit(card)}
                >
                  <Text style={[styles.cardTerm, { color: theme.text }]}>
                    {card.term}
                  </Text>
                  {card.pronunciation ? (
                    <Text
                      style={[
                        styles.cardPronunciation,
                        { color: theme.accentText },
                      ]}
                    >
                      {card.pronunciation}
                    </Text>
                  ) : null}
                  <Text style={[styles.cardTranslation, { color: theme.textMuted }]}>
                    {card.translation}
                  </Text>
                  <View style={styles.masteryRow}>
                    <View
                      style={[
                        styles.masteryTrack,
                        { backgroundColor: theme.surfaceMuted },
                      ]}
                    >
                      <View
                        style={[
                          styles.masteryFill,
                          {
                            width: `${Math.min(100, card.mastery ?? 0)}%`,
                            backgroundColor: theme.success,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.masteryText, { color: theme.textMuted }]}>
                      {card.mastery ?? 0}%
                    </Text>
                    <Text
                      style={[
                        styles.dueBadgeText,
                        { color: due ? theme.warning : theme.success },
                      ]}
                    >
                      {due ? strings.dueNow(1).replace('1 ', '') : `${card.interval}d`}
                    </Text>
                  </View>
                </Pressable>

                <View style={styles.cardActionsCol}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Pronounce ${card.term}`}
                    style={styles.iconHit}
                    onPress={() => {
                      hapticSelection();
                      speakTerm(card.term, 'English');
                    }}
                  >
                    <Ionicons
                      name="volume-medium-outline"
                      size={20}
                      color={theme.accentText}
                    />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${card.term}`}
                    style={styles.iconHit}
                    onPress={() => onDeleteCard(card.id)}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={18}
                      color={theme.textMuted}
                    />
                  </Pressable>
                </View>
              </View>
            );
          })
        ) : (
          <Text style={[styles.sub, { color: theme.textMuted }]}>
            {cards.length ? strings.noCardsMatch : strings.noCardsYet}
          </Text>
        )}
      </ScrollView>

      <Modal
        visible={Boolean(editingCard)}
        transparent
        animationType="slide"
        onRequestClose={() => setEditingCard(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}
        >
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.surface,
                paddingBottom: spacing.md + insets.bottom,
              },
            ]}
          >
            <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>
                Edit card
              </Text>
              <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                TERM
              </Text>
              <TextInput
                value={editTerm}
                onChangeText={setEditTerm}
                placeholder="Term"
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.manualInput,
                  {
                    backgroundColor: theme.background,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
              <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                PRONUNCIATION
              </Text>
              <TextInput
                value={editPronunciation}
                onChangeText={setEditPronunciation}
                placeholder="[IPA]"
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.manualInput,
                  {
                    backgroundColor: theme.background,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
              <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
                TRANSLATION
              </Text>
              <TextInput
                value={editTranslation}
                onChangeText={setEditTranslation}
                placeholder="Translation"
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.manualInput,
                  {
                    backgroundColor: theme.background,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
              <View style={styles.modalActions}>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.modalCancel, { backgroundColor: theme.surfaceMuted }]}
                  onPress={() => setEditingCard(null)}
                >
                  <Text style={[styles.modalCancelText, { color: theme.text }]}>
                    {strings.cancel}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={[styles.modalSave, { backgroundColor: theme.accent }]}
                  onPress={saveEdit}
                >
                  <Text style={[styles.modalSaveText, { color: theme.onAccent }]}>
                    Save
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {onUpdateDeckStyle && (
        <DeckStylePickerModal
          visible={stylePickerOpen}
          deck={deck}
          themePreference={themePreference}
          strings={strings}
          onClose={() => setStylePickerOpen(false)}
          onApply={(patch) => onUpdateDeckStyle(deck.id, patch)}
        />
      )}
    </View>
  );
}

function filterCards(cards: Card[], query: string): Card[] {
  const q = query.trim().toLowerCase();
  if (!q) return cards;
  return cards.filter(
    (c) =>
      c.term.toLowerCase().includes(q) ||
      c.translation.toLowerCase().includes(q) ||
      (c.pronunciation ?? '').toLowerCase().includes(q)
  );
}

export function ManualCardScreen({
  deck,
  term,
  pronunciation,
  translation,
  themePreference,
  strings,
  onBack,
  onTerm,
  onPronunciation,
  onTranslation,
  onSave,
}: {
  deck: Deck;
  term: string;
  pronunciation: string;
  translation: string;
  themePreference: ThemePreference;
  strings: Strings;
  onBack: () => void;
  onTerm: (value: string) => void;
  onPronunciation: (value: string) => void;
  onTranslation: (value: string) => void;
  onSave: () => void;
}) {
  const theme = useAppTheme(themePreference);
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);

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
      <KeyboardAvoidingView
        style={styles.grow}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
        >
          <Pressable
            accessibilityRole="button"
            style={styles.backBtn}
            onPress={onBack}
          >
            <Ionicons name="chevron-back" size={20} color={theme.accentText} />
            <Text style={[styles.back, { color: theme.accentText }]}>
              {deck.title}
            </Text>
          </Pressable>
          <Text style={[styles.heading, { color: theme.text }]}>
            {strings.addManualBtn}
          </Text>
          <View
            style={[
              styles.manualForm,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
              TERM
            </Text>
            <TextInput
              autoFocus
              value={term}
              onChangeText={onTerm}
              placeholder="Resilience"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.manualInput,
                {
                  backgroundColor: theme.background,
                  borderColor: theme.border,
                  color: theme.text,
                },
              ]}
            />
            <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
              PRONUNCIATION (OPTIONAL)
            </Text>
            <TextInput
              value={pronunciation}
              onChangeText={onPronunciation}
              onFocus={() => {
                setTimeout(() => {
                  scrollRef.current?.scrollTo({ y: 120, animated: true });
                }, 150);
              }}
              placeholder="[rɪˈzɪlɪəns]"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.manualInput,
                {
                  backgroundColor: theme.background,
                  borderColor: theme.border,
                  color: theme.text,
                },
              ]}
            />
            <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
              TRANSLATION
            </Text>
            <TextInput
              multiline
              value={translation}
              onChangeText={onTranslation}
              onFocus={() => {
                setTimeout(() => {
                  scrollRef.current?.scrollToEnd({ animated: true });
                }, 150);
              }}
              placeholder="Төзімділік"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.manualInput,
                styles.definitionInput,
                {
                  backgroundColor: theme.background,
                  borderColor: theme.border,
                  color: theme.text,
                },
              ]}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            style={[styles.bigButton, { backgroundColor: theme.accent }]}
            onPress={onSave}
          >
            <Text style={[styles.bigButtonText, { color: theme.onAccent }]}>
              Save
            </Text>
            <Ionicons name="checkmark" size={20} color={theme.onAccent} />
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  grow: { flex: 1 },
  scroll: {
    padding: spacing.sm,
    paddingBottom: spacing.xxl,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  topActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
    marginBottom: spacing.xs,
  },
  backBtn: {
    minHeight: 48,
    minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  back: { ...typography.label },
  customizeBtn: {
    minHeight: 44,
    minWidth: 44,
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  detailBanner: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.sm,
    overflow: 'hidden',
  },
  bannerScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(18, 19, 22, 0.54)',
  },
  deckBadge: {
    width: 48,
    height: 48,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  deckBadgeImg: {
    width: 48,
    height: 48,
  },
  heading: { ...typography.title },
  sub: { ...typography.caption, marginTop: 4 },
  bestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  bestLine: { ...typography.numeric },
  bigButton: {
    minHeight: 56,
    borderRadius: radii.lg,
    padding: spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bigButtonText: { ...typography.bodyStrong },
  bigButtonSub: { ...typography.caption, opacity: 0.9, marginTop: 2 },
  modeRow: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs },
  modeButton: {
    flex: 1,
    minHeight: 72,
    borderWidth: 1,
    borderRadius: radii.lg,
    paddingVertical: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  modeIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeText: { ...typography.caption },
  manualButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    marginTop: spacing.xs,
  },
  manualButtonText: { ...typography.label },
  sectionHeaderRow: {
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  sectionTitle: { ...typography.heading },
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
  card: {
    borderRadius: radii.lg,
    padding: spacing.sm,
    marginBottom: spacing.xs,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardMainPress: { flex: 1, paddingRight: spacing.xs },
  cardTerm: { ...typography.bodyStrong },
  cardPronunciation: { ...typography.caption, marginTop: 2 },
  cardTranslation: { ...typography.label, marginTop: 4 },
  masteryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  masteryTrack: {
    flex: 1,
    maxWidth: 120,
    height: 6,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  masteryFill: { height: '100%' },
  masteryText: { ...typography.numeric },
  dueBadgeText: { ...typography.caption },
  cardActionsCol: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  iconHit: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manualForm: {
    borderRadius: radii.lg,
    padding: spacing.sm,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
    borderWidth: 1,
  },
  fieldLabel: {
    ...typography.caption,
    letterSpacing: 1,
    marginBottom: spacing.xs,
  },
  manualInput: {
    ...typography.body,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginBottom: spacing.sm,
  },
  definitionInput: { minHeight: 96, textAlignVertical: 'top' },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: spacing.md,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  modalTitle: { ...typography.title, marginBottom: spacing.sm },
  modalActions: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs },
  modalCancel: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: { ...typography.label },
  modalSave: {
    flex: 1.4,
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveText: { ...typography.label },
});
