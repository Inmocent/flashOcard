import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import {
  Alert,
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
import { COVER_PRESETS, radii, spacing, typography } from '../theme';
import { Strings } from '../utils/i18n';
import { useAppTheme } from '../utils/useAppTheme';

type Props = {
  visible: boolean;
  strings: Strings;
  currentCoverPresetId?: string;
  currentCoverUrl?: string | null;
  currentAvatarUrl?: string | null;
  onClose: () => void;
  onApply: (patch: {
    coverPresetId?: string;
    coverImageUrl?: string | null;
    avatarImageUrl?: string | null;
  }) => void;
};

export function NotionCoverPickerModal({
  visible,
  strings,
  currentCoverPresetId = 'amber',
  currentCoverUrl,
  currentAvatarUrl,
  onClose,
  onApply,
}: Props) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [target, setTarget] = useState<'cover' | 'avatar'>('cover');
  const [tab, setTab] = useState<'gallery' | 'url' | 'device'>('gallery');
  const [urlInput, setUrlInput] = useState(
    (target === 'cover' ? currentCoverUrl : currentAvatarUrl) ?? ''
  );

  async function pickFromDevice() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission needed', 'Allow photo access to upload an image.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      const uri = result.assets[0].uri;
      if (target === 'cover') {
        onApply({ coverImageUrl: uri });
      } else {
        onApply({ avatarImageUrl: uri });
      }
      onClose();
    }
  }

  function applyUrl() {
    const trimmed = urlInput.trim();
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      Alert.alert('Invalid link', 'Enter an image URL starting with https:// or http://');
      return;
    }
    if (target === 'cover') {
      onApply({ coverImageUrl: trimmed });
    } else {
      onApply({ avatarImageUrl: trimmed });
    }
    onClose();
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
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
          <View style={styles.headerRow}>
            <Text style={[styles.title, { color: theme.text }]}>
              {strings.notionCoverTitle}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              style={styles.closeBtn}
              onPress={onClose}
            >
              <Ionicons name="close" size={22} color={theme.textMuted} />
            </Pressable>
          </View>

          {/* TARGET: COVER vs AVATAR */}
          <View style={styles.targetRow}>
            {(['cover', 'avatar'] as const).map((item) => {
              const active = target === item;
              return (
                <Pressable
                  key={item}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.targetChip,
                    {
                      backgroundColor: active
                        ? theme.accentSoft
                        : theme.surfaceMuted,
                      borderColor: active ? theme.accent : theme.border,
                    },
                  ]}
                  onPress={() => {
                    setTarget(item);
                    setUrlInput(
                      (item === 'cover' ? currentCoverUrl : currentAvatarUrl) ?? ''
                    );
                  }}
                >
                  <Ionicons
                    name={item === 'cover' ? 'image-outline' : 'person-circle-outline'}
                    size={16}
                    color={active ? theme.accentText : theme.textMuted}
                  />
                  <Text
                    style={[
                      styles.targetText,
                      { color: active ? theme.accentText : theme.textMuted },
                    ]}
                  >
                    {item === 'cover' ? 'Cover' : 'Avatar'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* NOTION 3-TAB BAR: GALLERY | LINK | UPLOAD */}
          <View
            style={[
              styles.tabsBar,
              { borderBottomColor: theme.border },
            ]}
          >
            {(
              [
                { key: 'gallery', label: strings.notionTabPresets },
                { key: 'url', label: strings.notionTabUrl },
                { key: 'device', label: strings.notionTabDevice },
              ] as const
            ).map((t) => {
              const active = tab === t.key;
              return (
                <Pressable
                  key={t.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.tabItem,
                    active && { borderBottomColor: theme.accent, borderBottomWidth: 2 },
                  ]}
                  onPress={() => setTab(t.key)}
                >
                  <Text
                    style={[
                      styles.tabLabel,
                      { color: active ? theme.accentText : theme.textMuted },
                    ]}
                  >
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {tab === 'gallery' && (
            <ScrollView contentContainerStyle={styles.galleryGrid}>
              {COVER_PRESETS.map((preset) => {
                const selected =
                  target === 'cover' &&
                  !currentCoverUrl &&
                  currentCoverPresetId === preset.id;
                return (
                  <Pressable
                    key={preset.id}
                    accessibilityRole="button"
                    style={[
                      styles.presetTile,
                      {
                        backgroundColor: preset.bg,
                        borderColor: selected ? theme.accent : theme.border,
                        borderWidth: selected ? 2 : 1,
                      },
                    ]}
                    onPress={() => {
                      if (target === 'cover') {
                        onApply({ coverPresetId: preset.id, coverImageUrl: null });
                      } else {
                        onApply({ avatarImageUrl: null });
                      }
                      onClose();
                    }}
                  >
                    <View
                      style={[
                        styles.presetDot,
                        { backgroundColor: preset.accent },
                      ]}
                    />
                    <Text style={styles.presetLabel}>{preset.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {tab === 'url' && (
            <View style={styles.tabBody}>
              <TextInput
                value={urlInput}
                onChangeText={setUrlInput}
                placeholder="https://images.unsplash.com/..."
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.background,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
              <Pressable
                accessibilityRole="button"
                style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
                onPress={applyUrl}
              >
                <Text style={[styles.primaryBtnText, { color: theme.onAccent }]}>
                  Apply link
                </Text>
              </Pressable>
            </View>
          )}

          {tab === 'device' && (
            <View style={styles.tabBody}>
              <Pressable
                accessibilityRole="button"
                style={[
                  styles.uploadBox,
                  {
                    backgroundColor: theme.background,
                    borderColor: theme.border,
                  },
                ]}
                onPress={pickFromDevice}
              >
                <Ionicons
                  name="cloud-upload-outline"
                  size={28}
                  color={theme.accentText}
                />
                <Text style={[styles.uploadTitle, { color: theme.text }]}>
                  Choose from device
                </Text>
              </Pressable>
              {((target === 'cover' && currentCoverUrl) ||
                (target === 'avatar' && currentAvatarUrl)) && (
                <Pressable
                  accessibilityRole="button"
                  style={[
                    styles.removeBtn,
                    { backgroundColor: theme.surfaceMuted },
                  ]}
                  onPress={() => {
                    onApply(
                      target === 'cover'
                        ? { coverImageUrl: null }
                        : { avatarImageUrl: null }
                    );
                    onClose();
                  }}
                >
                  <Text style={[styles.removeText, { color: theme.text }]}>
                    Reset to default
                  </Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: spacing.md,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  title: { ...typography.heading },
  closeBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  targetRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  targetChip: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  targetText: { ...typography.label },
  tabsBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    marginBottom: spacing.sm,
  },
  tabItem: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: { ...typography.label },
  galleryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  presetTile: {
    width: '48%',
    minHeight: 72,
    borderRadius: radii.md,
    padding: spacing.sm,
    justifyContent: 'space-between',
  },
  presetDot: {
    width: 16,
    height: 16,
    borderRadius: radii.full,
  },
  presetLabel: {
    ...typography.label,
    color: '#F2F1EC',
  },
  tabBody: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  input: {
    ...typography.body,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { ...typography.bodyStrong },
  uploadBox: {
    minHeight: 112,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  uploadTitle: { ...typography.label },
  removeBtn: {
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: { ...typography.label },
});
