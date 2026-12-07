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
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { NotionCoverPickerModal } from '../components/NotionCoverPickerModal';
import {
  COVER_PRESETS,
  radii,
  spacing,
  typography,
} from '../theme';
import {
  AppSettings,
  AuthUser,
  Card,
  ProfileStats,
  ThemePreference,
} from '../types';
import {
  calculateLevel,
  formatStudyDuration,
} from '../utils/gamification';
import { hapticSelection } from '../utils/haptics';
import { getLocale, Strings } from '../utils/i18n';
import { useAppTheme } from '../utils/useAppTheme';

type Props = {
  cards: Card[];
  deckCount: number;
  authUser: AuthUser | null;
  stats: ProfileStats;
  settings: AppSettings;
  strings: Strings;
  bottomInsetPad: number;
  onUpdateStats: (patch: Partial<ProfileStats>) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSignOut: () => void;
  onReset: () => void;
};

export function SettingsScreen({
  cards,
  deckCount,
  authUser,
  stats,
  settings,
  strings,
  bottomInsetPad,
  onUpdateStats,
  onUpdateSettings,
  onSignOut,
  onReset,
}: Props) {
  const theme = useAppTheme(settings.themePreference);
  const insets = useSafeAreaInsets();
  const locale = getLocale(settings.appLanguage);
  const scrollRef = useRef<ScrollView>(null);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const levelInfo = calculateLevel(stats.xp);
  const masteredCount = cards.filter((c) => (c.mastery ?? 0) >= 80).length;
  const preset =
    COVER_PRESETS.find((p) => p.id === stats.coverPresetId) ?? COVER_PRESETS[0];
  const avatarLetter = (stats.displayName.trim()[0] || 'E').toUpperCase();

  return (
    <KeyboardAvoidingView
      style={styles.grow}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'android' ? 40 : 0}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: 112 + bottomInsetPad },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
      {/* MONKEYTYPE + NOTION PROFILE CARD */}
      <View
        style={[
          styles.profileCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        {/* Notion-style Cover Banner */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Customize cover and avatar"
          style={[styles.coverBanner, { backgroundColor: preset.bg }]}
          onPress={() => {
            hapticSelection();
            setCoverPickerOpen(true);
          }}
        >
          {stats.coverImageUrl ? (
            <Image
              source={{ uri: stats.coverImageUrl }}
              style={styles.coverImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.coverAccentStripe}>
              <View
                style={[styles.coverGlowDot, { backgroundColor: preset.accent }]}
              />
            </View>
          )}
          <View style={styles.coverEditPill}>
            <Ionicons name="image-outline" size={14} color="#F2F1EC" />
            <Text style={styles.coverEditText}>{strings.settingsCustomizeCover}</Text>
          </View>
        </Pressable>

        {/* Identity & 3 Monkeytype Monospace Stat Columns */}
        <View style={styles.profileBody}>
          <View style={styles.identityRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
              style={[
                styles.avatarCircle,
                {
                  backgroundColor: theme.accentSoft,
                  borderColor: theme.surface,
                },
              ]}
              onPress={() => {
                hapticSelection();
                setCoverPickerOpen(true);
              }}
            >
              {stats.avatarImageUrl ? (
                <Image
                  source={{ uri: stats.avatarImageUrl }}
                  style={styles.avatarImg}
                />
              ) : (
                <Text style={[styles.avatarLetter, { color: theme.accentText }]}>
                  {avatarLetter}
                </Text>
              )}
            </Pressable>

            <View style={styles.identityText}>
              <Text style={[styles.displayName, { color: theme.text }]}>
                {stats.displayName || 'Learner'}
              </Text>
              <Text style={[styles.joinedMeta, { color: theme.textMuted }]}>
                {authUser?.email ? `${authUser.email} · ` : ''}
                {strings.profileDeckSummary(deckCount, cards.length)}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="About app"
              style={[styles.infoIconBtn, { backgroundColor: theme.surfaceMuted }]}
              onPress={() => setAboutOpen(true)}
            >
              <Ionicons
                name="information-circle-outline"
                size={20}
                color={theme.textMuted}
              />
            </Pressable>
          </View>

          {/* Level Bar (Monkeytype style) */}
          <View style={styles.levelRow}>
            <Text style={[styles.levelNum, { color: theme.text }]}>
              LVL {levelInfo.level}
            </Text>
            <View
              style={[styles.levelTrack, { backgroundColor: theme.surfaceMuted }]}
            >
              <View
                style={[
                  styles.levelFill,
                  {
                    width: `${levelInfo.progressPct}%`,
                    backgroundColor: theme.accent,
                  },
                ]}
              />
            </View>
            <Text style={[styles.levelXp, { color: theme.textMuted }]}>
              {levelInfo.inLevelXp}/{levelInfo.levelSpan}
            </Text>
          </View>

          {/* Monkeytype 3-Column Monospace Summary */}
          <View
            style={[
              styles.monkeyStatsRow,
              { borderTopColor: theme.border },
            ]}
          >
            <View style={styles.monkeyStatCol}>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={[styles.monkeyLabel, { color: theme.textMuted }]}
              >
                {strings.profileCardsStudied}
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={[styles.monkeyValue, { color: theme.text }]}
              >
                {stats.totalCardsStudied ?? 0}
              </Text>
            </View>
            <View style={styles.monkeyStatCol}>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={[styles.monkeyLabel, { color: theme.textMuted }]}
              >
                {strings.profileSessionsCompleted}
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={[styles.monkeyValue, { color: theme.text }]}
              >
                {stats.totalSessionsCompleted ?? 0}
              </Text>
            </View>
            <View style={styles.monkeyStatCol}>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                style={[styles.monkeyLabel, { color: theme.textMuted }]}
              >
                {strings.profileStudyTime}
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                style={[styles.monkeyValue, { color: theme.accentText }]}
              >
                {formatStudyDuration(stats.totalStudySeconds ?? 0, locale)}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* MONKEYTYPE PERSONAL BESTS STRIP */}
      <View style={styles.bestsRow}>
        <View
          style={[
            styles.bestTile,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            style={[styles.bestLabel, { color: theme.textMuted }]}
          >
            {strings.profileBestMatch}
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            style={[styles.bestVal, { color: theme.accentText }]}
          >
            {stats.bestMatchCombo ? `${stats.bestMatchCombo}x` : '—'}
          </Text>
        </View>
        <View
          style={[
            styles.bestTile,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            style={[styles.bestLabel, { color: theme.textMuted }]}
          >
            {strings.profileBestQuiz}
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            style={[styles.bestVal, { color: theme.success }]}
          >
            {stats.bestQuizAccuracy ? `${stats.bestQuizAccuracy}%` : '—'}
          </Text>
        </View>
        <View
          style={[
            styles.bestTile,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            style={[styles.bestLabel, { color: theme.textMuted }]}
          >
            {strings.profileMastered}
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
            style={[styles.bestVal, { color: theme.text }]}
          >
            {masteredCount}
          </Text>
        </View>
      </View>

      {/* FULL 12-WEEK ACTIVITY HEATMAP */}
      <View
        style={[
          styles.sectionCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <ActivityHeatmap
          activityByDate={stats.activityByDate ?? {}}
          theme={theme}
          strings={strings}
          weeks={12}
          joinedAt={stats.joinedAt}
        />
      </View>

      {/* RECENT SESSIONS TABLE (MONKEYTYPE STYLE) */}
      <View
        style={[
          styles.sectionCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.cardHeaderTitle, { color: theme.text }]}>
          {strings.profileRecentHistory}
        </Text>
        {(stats.recentSessions ?? []).length === 0 ? (
          <Text style={[styles.emptyHistory, { color: theme.textMuted }]}>
            {strings.profileNoSessions}
          </Text>
        ) : (
          (stats.recentSessions ?? []).slice(0, 6).map((row) => (
            <View
              key={row.id}
              style={[
                styles.historyRow,
                { backgroundColor: theme.surfaceMuted },
              ]}
            >
              <View style={styles.grow}>
                <Text
                  numberOfLines={1}
                  style={[styles.historyDeck, { color: theme.text }]}
                >
                  {row.mode.toUpperCase()} · {row.deckTitle}
                </Text>
                <Text style={[styles.historyMeta, { color: theme.textMuted }]}>
                  {strings.profileSessionMeta(
                    row.cardsCount,
                    formatStudyDuration(row.durationSec, locale)
                  )}
                </Text>
              </View>
              <Text style={[styles.historyScore, { color: theme.accentText }]}>
                {row.accuracy}% · +{row.xpEarned} XP
              </Text>
            </View>
          ))
        )}
      </View>

      {/* PERSONAL SETTINGS */}
      <View
        style={[
          styles.sectionCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.fieldLabel, { color: theme.textMuted }]}>
          {strings.settingsEditName}
        </Text>
        <TextInput
          value={stats.displayName}
          onChangeText={(val) => onUpdateStats({ displayName: val })}
          onFocus={() => {
            setTimeout(() => {
              scrollRef.current?.scrollTo({ y: 420, animated: true });
            }, 180);
          }}
          placeholder="Name"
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

        {/* THEME SWITCHER: AUTO / DARK / LIGHT */}
        <Text
          style={[
            styles.fieldLabel,
            { color: theme.textMuted, marginTop: spacing.sm },
          ]}
        >
          {strings.settingsTheme}
        </Text>
        <View style={styles.chipRow}>
          {(
            [
              { key: 'auto', label: strings.themeAuto, icon: 'contrast-outline' },
              { key: 'dark', label: strings.themeDark, icon: 'moon-outline' },
              { key: 'light', label: strings.themeLight, icon: 'sunny-outline' },
            ] as const
          ).map((item) => {
            const active = settings.themePreference === item.key;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                style={[
                  styles.optionChip,
                  {
                    backgroundColor: active ? theme.accent : theme.surfaceMuted,
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}
                onPress={() => {
                  hapticSelection();
                  onUpdateSettings({
                    themePreference: item.key as ThemePreference,
                  });
                }}
              >
                <Ionicons
                  name={item.icon}
                  size={16}
                  color={active ? theme.onAccent : theme.textMuted}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[
                    styles.optionChipText,
                    { color: active ? theme.onAccent : theme.text },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* LANGUAGE SWITCHER: ENGLISH / РУССКИЙ */}
        <Text
          style={[
            styles.fieldLabel,
            { color: theme.textMuted, marginTop: spacing.sm },
          ]}
        >
          {strings.settingsLanguage}
        </Text>
        <View style={styles.chipRow}>
          {(['English', 'Русский'] as const).map((lang) => {
            const active = settings.appLanguage === lang;
            return (
              <Pressable
                key={lang}
                accessibilityRole="button"
                style={[
                  styles.optionChip,
                  {
                    backgroundColor: active ? theme.accent : theme.surfaceMuted,
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}
                onPress={() => {
                  hapticSelection();
                  onUpdateSettings({ appLanguage: lang });
                }}
              >
                <Text
                  style={[
                    styles.optionChipText,
                    { color: active ? theme.onAccent : theme.text },
                  ]}
                >
                  {lang}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* DAILY XP GOAL */}
        <Text
          style={[
            styles.fieldLabel,
            { color: theme.textMuted, marginTop: spacing.sm },
          ]}
        >
          {strings.settingsDailyGoal}
        </Text>
        <View style={styles.chipRow}>
          {[30, 50, 100].map((goal) => {
            const active = stats.dailyGoal === goal;
            return (
              <Pressable
                key={goal}
                accessibilityRole="button"
                style={[
                  styles.optionChip,
                  {
                    backgroundColor: active ? theme.accent : theme.surfaceMuted,
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}
                onPress={() => {
                  hapticSelection();
                  onUpdateStats({ dailyGoal: goal });
                }}
              >
                <Text
                  style={[
                    styles.optionChipText,
                    { color: active ? theme.onAccent : theme.text },
                  ]}
                >
                  {goal} XP
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <Pressable
          accessibilityRole="button"
          style={styles.settingRow}
          onPress={() => {
            hapticSelection();
            onUpdateSettings({ soundEnabled: !settings.soundEnabled });
          }}
        >
          <Text style={[styles.settingRowTitle, { color: theme.text }]}>
            {strings.settingsSound}
          </Text>
          <Ionicons
            name={settings.soundEnabled ? 'volume-high-outline' : 'volume-mute-outline'}
            size={20}
            color={theme.accentText}
          />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          style={styles.settingRow}
          onPress={() => setAboutOpen(true)}
        >
          <Text style={[styles.settingRowTitle, { color: theme.text }]}>
            {strings.settingsAbout}
          </Text>
          <Ionicons
            name="information-circle-outline"
            size={20}
            color={theme.textMuted}
          />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          style={styles.settingRow}
          onPress={onSignOut}
        >
          <Text style={[styles.settingRowTitle, { color: theme.text }]}>
            {strings.settingsSignOut}
          </Text>
          <Ionicons name="log-out-outline" size={20} color={theme.textMuted} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          style={styles.settingRow}
          onPress={onReset}
        >
          <Text style={[styles.settingRowTitle, { color: theme.danger }]}>
            {strings.settingsReset}
          </Text>
          <Ionicons name="trash-outline" size={20} color={theme.danger} />
        </Pressable>
      </View>

      <NotionCoverPickerModal
        visible={coverPickerOpen}
        strings={strings}
        currentCoverPresetId={stats.coverPresetId}
        currentCoverUrl={stats.coverImageUrl}
        currentAvatarUrl={stats.avatarImageUrl}
        onClose={() => setCoverPickerOpen(false)}
        onApply={(patch) => onUpdateStats(patch)}
      />

      <Modal
        visible={aboutOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAboutOpen(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}>
          <View
            style={[
              styles.aboutCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
                marginBottom: insets.bottom,
              },
            ]}
          >
            <View
              style={[styles.aboutIcon, { backgroundColor: theme.accentSoft }]}
            >
              <Ionicons name="sparkles-outline" size={26} color={theme.accentText} />
            </View>
            <Text style={[styles.aboutTitle, { color: theme.text }]}>
              {strings.aboutScanTitle}
            </Text>
            <Text style={[styles.aboutBody, { color: theme.textMuted }]}>
              {strings.aboutScanBody}
            </Text>
            <Pressable
              accessibilityRole="button"
              style={[styles.aboutCloseBtn, { backgroundColor: theme.accent }]}
              onPress={() => setAboutOpen(false)}
            >
              <Text style={[styles.aboutCloseText, { color: theme.onAccent }]}>
                OK
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: spacing.sm },
  grow: { flex: 1 },
  profileCard: {
    borderRadius: radii.xl,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: spacing.xs,
  },
  coverBanner: {
    height: 96,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    padding: spacing.xs,
    position: 'relative',
  },
  coverImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  coverAccentStripe: {
    position: 'absolute',
    top: 16,
    left: 16,
  },
  coverGlowDot: {
    width: 24,
    height: 24,
    borderRadius: radii.full,
    opacity: 0.85,
  },
  coverEditPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  coverEditText: {
    ...typography.caption,
    color: '#F2F1EC',
  },
  profileBody: { padding: spacing.sm },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: -32,
  },
  avatarCircle: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarLetter: { ...typography.title },
  identityText: { flex: 1, paddingTop: 24 },
  displayName: { ...typography.heading },
  joinedMeta: { ...typography.caption, marginTop: 2 },
  infoIconBtn: {
    width: 48,
    height: 48,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  levelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  levelNum: { ...typography.numeric },
  levelTrack: {
    flex: 1,
    height: 6,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  levelFill: { height: '100%', borderRadius: radii.full },
  levelXp: { ...typography.numeric },
  monkeyStatsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  monkeyStatCol: { flex: 1 },
  monkeyLabel: { ...typography.caption },
  monkeyValue: { ...typography.numericLarge, marginTop: 2 },
  bestsRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  bestTile: {
    flex: 1,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.sm,
  },
  bestLabel: { ...typography.caption },
  bestVal: { ...typography.numericLarge, marginTop: 2 },
  sectionCard: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.sm,
    marginBottom: spacing.xs,
  },
  cardHeaderTitle: { ...typography.label, marginBottom: spacing.xs },
  emptyHistory: { ...typography.caption },
  historyRow: {
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
    gap: spacing.xs,
  },
  historyDeck: { ...typography.label },
  historyMeta: { ...typography.caption },
  historyScore: { ...typography.numeric },
  fieldLabel: { ...typography.caption, marginBottom: spacing.xs },
  input: {
    ...typography.body,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
  },
  chipRow: { flexDirection: 'row', gap: spacing.xs },
  optionChip: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  optionChipText: { ...typography.label, flexShrink: 1 },
  divider: { height: 1, marginVertical: spacing.sm },
  settingRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  settingRowTitle: { ...typography.bodyStrong },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.md,
  },
  aboutCard: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.md,
    maxWidth: 400,
    width: '100%',
    alignSelf: 'center',
    alignItems: 'center',
  },
  aboutIcon: {
    width: 56,
    height: 56,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  aboutTitle: { ...typography.heading, marginBottom: spacing.xs },
  aboutBody: {
    ...typography.body,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  aboutCloseBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  aboutCloseText: { ...typography.bodyStrong },
});
