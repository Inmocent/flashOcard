import { Ionicons } from '@expo/vector-icons';
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors } from '../theme';
import { Card, Deck } from '../types';
import { isCardDue } from '../utils/gamification';

export function DeckScreen({
  deck,
  cards,
  onBack,
  onImportIntoDeck,
  onManual,
  onFlashcards,
  onMatch,
  onQuiz,
  onShare,
  onDeleteCard,
}: {
  deck: Deck;
  cards: Card[];
  onBack: () => void;
  onImportIntoDeck: () => void;
  onManual: () => void;
  onFlashcards: () => void;
  onMatch: () => void;
  onQuiz: () => void;
  onShare: () => void;
  onDeleteCard: (cardId: string) => void;
}) {
  const avgMastery = cards.length
    ? Math.round(cards.reduce((sum, c) => sum + (c.mastery ?? 0), 0) / cards.length)
    : 0;
  const dueCount = cards.filter((c) => isCardDue(c)).length;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.topActions}>
          <Pressable onPress={onBack}>
            <Text style={styles.back}>‹  All decks</Text>
          </Pressable>
          <Pressable style={styles.sharePill} onPress={onShare}>
            <Ionicons name="share-social-outline" size={16} color={colors.purple} />
            <Text style={styles.sharePillText}>Share</Text>
          </Pressable>
        </View>

        <View style={styles.detailTitle}>
          <View style={[styles.deckBadge, { backgroundColor: deck.color }]}>
            <Ionicons name="albums" size={22} color={colors.white} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heading}>{deck.title}</Text>
            <Text style={styles.sub}>
              {deck.language} · {cards.length} cards · {dueCount} due · {avgMastery}% mastery
            </Text>
            {deck.bestMatchScore !== undefined && (
              <Text style={styles.bestLine}>
                🏆 Best Match: {deck.bestMatchScore} pts ({deck.bestMatchTimeSec ?? 0}s)
              </Text>
            )}
          </View>
        </View>

        <Pressable style={styles.bigButton} onPress={onFlashcards}>
          <View>
            <Text style={styles.bigButtonText}>Start Smart Review</Text>
            <Text style={styles.bigButtonSub}>
              {dueCount ? `${dueCount} due cards waiting` : 'Review all cards in this deck'}
            </Text>
          </View>
          <Ionicons name="arrow-forward" size={22} color={colors.white} />
        </Pressable>

        <View style={styles.modeRow}>
          <Pressable style={styles.modeButton} onPress={onMatch}>
            <Ionicons name="flash-outline" size={22} color={colors.orange} />
            <Text style={styles.modeText}>Match Rush</Text>
          </Pressable>
          <Pressable style={styles.modeButton} onPress={onQuiz}>
            <Ionicons name="help-circle-outline" size={22} color={colors.purple} />
            <Text style={styles.modeText}>Quick Quiz</Text>
          </Pressable>
          <Pressable style={styles.modeButton} onPress={onImportIntoDeck}>
            <Ionicons name="camera-outline" size={22} color={colors.green} />
            <Text style={styles.modeText}>Scan / Import</Text>
          </Pressable>
        </View>

        <Pressable style={styles.manualButton} onPress={onManual}>
          <Ionicons name="create-outline" size={18} color={colors.purple} />
          <Text style={styles.manualButtonText}>Add card manually</Text>
        </Pressable>

        <Text style={styles.sectionTitle}>Cards in this deck ({cards.length})</Text>
        {cards.length ? (
          cards.map((card) => {
            const due = isCardDue(card);
            return (
              <View key={card.id} style={styles.card}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.cardTerm}>{card.term}</Text>
                  {card.pronunciation ? (
                    <Text style={styles.cardPronunciation}>{card.pronunciation}</Text>
                  ) : null}
                  <Text style={styles.cardTranslation}>{card.translation}</Text>
                  <View style={styles.masteryRow}>
                    <View style={styles.masteryTrack}>
                      <View
                        style={[
                          styles.masteryFill,
                          { width: `${Math.min(100, card.mastery ?? 0)}%` },
                        ]}
                      />
                    </View>
                    <Text style={styles.masteryText}>{card.mastery ?? 0}%</Text>
                  </View>
                </View>
                <View style={styles.cardRight}>
                  <Text style={due ? styles.cardDue : styles.cardState}>
                    {due ? 'Due' : `${card.interval}d`}
                  </Text>
                  <Pressable onPress={() => onDeleteCard(card.id)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={16} color={colors.muted} />
                  </Pressable>
                </View>
              </View>
            );
          })
        ) : (
          <Text style={styles.sub}>
            No cards yet. Scan a photo or add cards manually to start studying.
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

export function ManualCardScreen({
  deck,
  term,
  translation,
  onBack,
  onTerm,
  onTranslation,
  onSave,
}: {
  deck: Deck;
  term: string;
  translation: string;
  onBack: () => void;
  onTerm: (value: string) => void;
  onTranslation: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable onPress={onBack}>
          <Text style={styles.back}>‹  Back to {deck.title}</Text>
        </Pressable>
        <Text style={styles.heading}>Add vocabulary</Text>
        <Text style={styles.sub}>
          Create a card with a term and its translation or definition.
        </Text>
        <View style={styles.manualForm}>
          <Text style={styles.fieldLabel}>WORD OR TERM</Text>
          <TextInput
            autoFocus
            value={term}
            onChangeText={onTerm}
            placeholder="e.g. Resilience"
            placeholderTextColor={colors.muted}
            style={styles.manualInput}
          />
          <Text style={styles.fieldLabel}>DEFINITION / TRANSLATION</Text>
          <TextInput
            multiline
            value={translation}
            onChangeText={onTranslation}
            placeholder="e.g. Устойчивость"
            placeholderTextColor={colors.muted}
            style={[styles.manualInput, styles.definitionInput]}
          />
        </View>
        <Pressable style={styles.bigButton} onPress={onSave}>
          <Text style={styles.bigButtonText}>Save Card</Text>
          <Ionicons name="checkmark" size={20} color={colors.white} />
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  scroll: { padding: 20, paddingBottom: 60, maxWidth: 720, width: '100%', alignSelf: 'center' },
  topActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  back: { color: colors.purple, fontWeight: '800', fontSize: 15 },
  sharePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.pale,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
  },
  sharePillText: { color: colors.purple, fontWeight: '800', fontSize: 13 },
  detailTitle: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  deckBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  heading: { color: colors.ink, fontSize: 25, fontWeight: '800', letterSpacing: -0.5 },
  sub: { color: colors.muted, fontSize: 13, marginTop: 4 },
  bestLine: { color: colors.orange, fontSize: 12, fontWeight: '800', marginTop: 4 },
  bigButton: {
    backgroundColor: colors.purple,
    borderRadius: 17,
    padding: 17,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bigButtonText: { color: colors.white, fontWeight: '800', fontSize: 16 },
  bigButtonSub: { color: '#DCD8FF', fontSize: 12, marginTop: 2 },
  modeRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  modeButton: {
    flex: 1,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 6,
  },
  modeText: { color: colors.ink, fontWeight: '800', fontSize: 12 },
  manualButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.pale,
    borderRadius: 14,
    padding: 13,
    marginTop: 11,
  },
  manualButtonText: { color: colors.purple, fontWeight: '800', fontSize: 13 },
  sectionTitle: { color: colors.ink, fontWeight: '800', fontSize: 17, marginTop: 22, marginBottom: 12 },
  card: {
    backgroundColor: colors.white,
    borderRadius: 15,
    padding: 15,
    marginBottom: 9,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTerm: { color: colors.ink, fontWeight: '800', fontSize: 15, marginBottom: 2 },
  cardPronunciation: { color: colors.purple, fontSize: 12, fontWeight: '600', marginBottom: 2 },
  cardTranslation: { color: colors.muted, fontSize: 13 },
  masteryRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  masteryTrack: { flex: 1, maxWidth: 120, height: 5, backgroundColor: colors.line, borderRadius: 4, overflow: 'hidden' },
  masteryFill: { height: '100%', backgroundColor: colors.green },
  masteryText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  cardRight: { alignItems: 'flex-end', gap: 10 },
  cardDue: { color: colors.orange, fontSize: 11, fontWeight: '800' },
  cardState: { color: colors.green, fontSize: 11, fontWeight: '800' },
  manualForm: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 16,
    marginTop: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.line,
  },
  fieldLabel: { color: colors.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 8 },
  manualInput: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 13,
    fontSize: 15,
    color: colors.ink,
    marginBottom: 14,
  },
  definitionInput: { minHeight: 100, textAlignVertical: 'top' },
});
