import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';
import { useAppTheme } from '../utils/useAppTheme';
import { Card, Deck } from '../types';
import {
  decodeDeckShareCode,
  encodeDeckShareCode,
  SharedDeckPayload,
} from '../utils/deckShare';

export function ShareDeckModal({
  visible,
  deck,
  cards,
  onClose,
}: {
  visible: boolean;
  deck: Deck | null;
  cards: Card[];
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  if (!deck) return null;
  const shareCode = encodeDeckShareCode(deck, cards);

  async function handleCopy() {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(shareCode);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        return;
      }
      await Share.share({
        message: shareCode,
        title: `Flashcard Deck: ${deck?.title ?? ''}`,
      });
    } catch {
      Alert.alert('Copy manually', 'Select and copy the share code shown below.');
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.rowBetween}>
            <Text style={styles.title}>Share “{deck.title}”</Text>
            <Pressable onPress={onClose}>
              <Ionicons name="close" size={24} color={colors.muted} />
            </Pressable>
          </View>
          <Text style={styles.sub}>
            Send this code to someone in your study group ({cards.length} cards). They can paste it under “Import Share Code”.
          </Text>

          <TextInput
            value={shareCode}
            editable={false}
            multiline
            selectTextOnFocus
            style={styles.codeBox}
          />

          <Pressable style={styles.primaryBtn} onPress={handleCopy}>
            <Ionicons
              name={copied ? 'checkmark-circle' : 'share-outline'}
              size={18}
              color={colors.white}
            />
            <Text style={styles.primaryBtnText}>
              {copied
                ? 'Copied to clipboard!'
                : Platform.OS === 'web'
                ? 'Copy Share Code'
                : 'Share / Copy Code'}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

export function ImportSharedDeckModal({
  visible,
  onClose,
  onImportPayload,
}: {
  visible: boolean;
  onClose: () => void;
  onImportPayload: (payload: SharedDeckPayload) => void;
}) {
  const [rawCode, setRawCode] = useState('');
  const [preview, setPreview] = useState<SharedDeckPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleInspect() {
    try {
      const decoded = decodeDeckShareCode(rawCode);
      setPreview(decoded);
      setError(null);
    } catch (err) {
      setPreview(null);
      setError(err instanceof Error ? err.message : 'Invalid share code.');
    }
  }

  function handleConfirm() {
    if (!preview) return;
    onImportPayload(preview);
    setRawCode('');
    setPreview(null);
    setError(null);
    onClose();
  }

  function handleClose() {
    setRawCode('');
    setPreview(null);
    setError(null);
    onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.rowBetween}>
            <Text style={styles.title}>Import Shared Deck</Text>
            <Pressable onPress={handleClose}>
              <Ionicons name="close" size={24} color={colors.muted} />
            </Pressable>
          </View>
          <Text style={styles.sub}>
            Paste an FC1:... share code from a friend to preview and add their deck.
          </Text>

          <TextInput
            value={rawCode}
            onChangeText={(v) => {
              setRawCode(v);
              setError(null);
            }}
            multiline
            placeholder="Paste FC1:... code here"
            placeholderTextColor={colors.muted}
            style={[styles.codeBox, { minHeight: 90 }]}
          />

          {error && <Text style={styles.errorText}>{error}</Text>}

          {preview ? (
            <View style={styles.previewBox}>
              <Text style={styles.previewTitle}>{preview.title}</Text>
              <Text style={styles.previewMeta}>
                {preview.language} · {preview.cards.length} cards ready
              </Text>
              <ScrollView style={{ maxHeight: 120, marginTop: 8 }}>
                {preview.cards.slice(0, 8).map((c, idx) => (
                  <Text key={idx} style={styles.previewLine}>
                    • {c.term} — {c.translation}
                  </Text>
                ))}
                {preview.cards.length > 8 && (
                  <Text style={styles.previewMeta}>
                    +{preview.cards.length - 8} more cards…
                  </Text>
                )}
              </ScrollView>
              <Pressable style={styles.primaryBtn} onPress={handleConfirm}>
                <Text style={styles.primaryBtnText}>
                  Confirm & Add Deck ({preview.cards.length} cards)
                </Text>
              </Pressable>
            </View>
          ) : (
            <Pressable style={styles.primaryBtn} onPress={handleInspect}>
              <Text style={styles.primaryBtnText}>Preview Shared Deck</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

export function PinLockScreen({
  expectedPin,
  displayName,
  onUnlock,
}: {
  expectedPin: string;
  displayName: string;
  onUnlock: () => void;
}) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [entered, setEntered] = useState('');
  const [error, setError] = useState(false);

  function tryUnlock(code: string) {
    if (code === expectedPin) {
      setError(false);
      setEntered('');
      onUnlock();
    } else {
      setError(true);
    }
  }

  return (
    <View
      style={[
        styles.pinSafe,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      <View
        style={[
          styles.pinCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={styles.pinCircle}>
          <Ionicons name="lock-closed" size={30} color={colors.purple} />
        </View>
        <Text style={styles.pinTitle}>Private Study Space</Text>
        <Text style={styles.pinSub}>
          Welcome back, {displayName || 'friend'}. Enter the group access PIN to continue.
        </Text>
        <TextInput
          value={entered}
          onChangeText={(val) => {
            const digits = val.replace(/[^0-9]/g, '').slice(0, 6);
            setEntered(digits);
            setError(false);
            if (digits === expectedPin) {
              tryUnlock(digits);
            }
          }}
          keyboardType="number-pad"
          secureTextEntry
          autoFocus
          placeholder="Enter PIN"
          placeholderTextColor={colors.muted}
          style={styles.pinInput}
        />
        {error && <Text style={styles.errorText}>Incorrect PIN. Try again.</Text>}
        <Pressable style={styles.primaryBtn} onPress={() => tryUnlock(entered)}>
          <Text style={styles.primaryBtnText}>Unlock</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(20, 18, 40, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    paddingBottom: 32,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 14 },
  codeBox: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 12,
    fontSize: 12,
    color: colors.ink,
    maxHeight: 120,
    marginBottom: 12,
  },
  primaryBtn: {
    backgroundColor: colors.purple,
    borderRadius: 13,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  primaryBtnText: { color: colors.white, fontWeight: '800', fontSize: 14 },
  errorText: { color: colors.red, fontSize: 12, fontWeight: '700', marginBottom: 8 },
  previewBox: {
    backgroundColor: colors.pale,
    borderRadius: 16,
    padding: 14,
    marginTop: 4,
  },
  previewTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  previewMeta: { color: colors.purple, fontSize: 12, fontWeight: '700', marginTop: 2 },
  previewLine: { color: colors.ink, fontSize: 12, marginTop: 3 },
  pinSafe: {
    flex: 1,
    backgroundColor: colors.paper,
    justifyContent: 'center',
    padding: 24,
  },
  pinCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 26,
    borderWidth: 1,
    borderColor: colors.line,
    maxWidth: 400,
    width: '100%',
    alignSelf: 'center',
    alignItems: 'center',
  },
  pinCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.pale,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  pinTitle: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  pinSub: { color: colors.muted, fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 19 },
  pinInput: {
    width: '100%',
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 13,
    padding: 14,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 6,
    textAlign: 'center',
    color: colors.ink,
    marginTop: 18,
    marginBottom: 12,
  },
});
