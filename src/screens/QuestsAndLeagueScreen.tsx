import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { radii, spacing, typography } from '../theme';
import { ProfileStats, ThemePreference } from '../types';
import {
  BADGE_CATALOG,
  STREAK_FREEZE_COST,
} from '../utils/gamification';
import { hapticSelection } from '../utils/haptics';
import { Strings } from '../utils/i18n';
import { useAppTheme } from '../utils/useAppTheme';

type Props = {
  stats: ProfileStats;
  strings: Strings;
  themePreference: ThemePreference;
  bottomInsetPad: number;
  onClaimQuest: (questId: string) => void;
  onBuyFreeze: () => void;
};

export function QuestsAndLeagueScreen({
  stats,
  strings,
  themePreference,
  bottomInsetPad,
  onClaimQuest,
  onBuyFreeze,
}: Props) {
  const theme = useAppTheme(themePreference);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.scroll,
        { paddingBottom: 88 + bottomInsetPad },
      ]}
    >
      {/* GEMS & STREAK FREEZE */}
      <View
        style={[
          styles.economyCard,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={styles.economyRow}>
          <View style={styles.economyStat}>
            <Ionicons name="diamond" size={22} color={theme.goldIcon} />
            <View>
              <Text style={[styles.economyVal, { color: theme.text }]}>
                {stats.gems}
              </Text>
              <Text style={[styles.economyLabel, { color: theme.textMuted }]}>
                {strings.questsGems}
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.freezePill,
              { backgroundColor: theme.secondarySoft },
            ]}
          >
            <Ionicons name="snow" size={16} color={theme.secondary} />
            <Text style={[styles.freezeText, { color: theme.secondary }]}>
              {stats.streakFreezes}
            </Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          style={[
            styles.shopBtn,
            { backgroundColor: theme.accent },
            stats.gems < STREAK_FREEZE_COST && styles.shopBtnDisabled,
          ]}
          onPress={() => {
            hapticSelection();
            onBuyFreeze();
          }}
        >
          <Ionicons
            name="shield-checkmark-outline"
            size={18}
            color={theme.onAccent}
          />
          <Text style={[styles.shopBtnText, { color: theme.onAccent }]}>
            {strings.questsShopFreeze} · {STREAK_FREEZE_COST}
          </Text>
        </Pressable>
      </View>

      {/* DAILY QUESTS */}
      <Text style={[styles.sectionTitle, { color: theme.text }]}>
        {strings.questsDaily}
      </Text>
      {stats.dailyQuests.map((quest) => {
        const pct = Math.min(100, Math.round((quest.progress / quest.target) * 100));
        const ready = quest.progress >= quest.target && !quest.claimed;
        return (
          <View
            key={quest.id}
            style={[
              styles.questCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={[styles.questTitle, { color: theme.text }]}>
                {quest.title}
              </Text>
              <View style={styles.rewardBadge}>
                <Text style={[styles.questReward, { color: theme.accentText }]}>
                  +{quest.rewardXp} XP
                </Text>
                <Ionicons name="diamond" size={12} color={theme.goldIcon} />
                <Text style={[styles.questReward, { color: theme.gold }]}>
                  {quest.rewardGems}
                </Text>
              </View>
            </View>
            <View style={styles.questBarRow}>
              <View
                style={[styles.questTrack, { backgroundColor: theme.surfaceMuted }]}
              >
                <View
                  style={[
                    styles.questFill,
                    {
                      width: `${pct}%`,
                      backgroundColor: quest.claimed
                        ? theme.success
                        : theme.accent,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.questCount, { color: theme.textMuted }]}>
                {quest.progress}/{quest.target}
              </Text>
            </View>
            {ready && (
              <Pressable
                accessibilityRole="button"
                style={[styles.claimBtn, { backgroundColor: theme.accent }]}
                onPress={() => onClaimQuest(quest.id)}
              >
                <Ionicons name="gift-outline" size={18} color={theme.onAccent} />
                <Text style={[styles.claimBtnText, { color: theme.onAccent }]}>
                  {strings.questsClaim}
                </Text>
              </Pressable>
            )}
            {quest.claimed && (
              <View style={styles.claimedRow}>
                <Ionicons
                  name="checkmark-circle"
                  size={16}
                  color={theme.success}
                />
                <Text style={[styles.claimedText, { color: theme.success }]}>
                  {strings.questsClaimed}
                </Text>
              </View>
            )}
          </View>
        );
      })}

      {/* PERSONAL ACHIEVEMENT BADGES */}
      <Text style={[styles.sectionTitle, { color: theme.text }]}>
        {strings.questsBadges(stats.unlockedBadges.length, BADGE_CATALOG.length)}
      </Text>
      <View style={styles.badgesGrid}>
        {BADGE_CATALOG.map((badge) => {
          const unlocked = stats.unlockedBadges.includes(badge.id);
          return (
            <View
              key={badge.id}
              style={[
                styles.badgeCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
                !unlocked && styles.badgeLocked,
              ]}
            >
              <View
                style={[
                  styles.badgeIcon,
                  {
                    backgroundColor: unlocked
                      ? theme.accentSoft
                      : theme.surfaceMuted,
                  },
                ]}
              >
                <Ionicons
                  name={badge.icon as keyof typeof Ionicons.glyphMap}
                  size={22}
                  color={unlocked ? theme.accentText : theme.textMuted}
                />
              </View>
              <Text style={[styles.badgeTitle, { color: theme.text }]}>
                {badge.title}
              </Text>
              <Text style={[styles.badgeDesc, { color: theme.textMuted }]}>
                {badge.description}
              </Text>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: spacing.sm },
  economyCard: {
    borderRadius: radii.xl,
    padding: spacing.sm,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  economyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  economyStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  economyVal: { ...typography.numericLarge },
  economyLabel: { ...typography.caption },
  freezePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    minHeight: 36,
    borderRadius: radii.full,
  },
  freezeText: { ...typography.numeric },
  shopBtn: {
    marginTop: spacing.sm,
    minHeight: 48,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  shopBtnDisabled: { opacity: 0.45 },
  shopBtnText: { ...typography.label },
  sectionTitle: {
    ...typography.heading,
    marginBottom: spacing.xs,
    marginTop: spacing.sm,
  },
  questCard: {
    borderRadius: radii.lg,
    padding: spacing.sm,
    borderWidth: 1,
    marginBottom: spacing.xs,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.xs,
  },
  questTitle: { ...typography.label, flex: 1 },
  rewardBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  questReward: { ...typography.numeric },
  questBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  questTrack: {
    flex: 1,
    height: 8,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  questFill: { height: '100%', borderRadius: radii.full },
  questCount: { ...typography.numeric },
  claimBtn: {
    minHeight: 48,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  claimBtnText: { ...typography.label },
  claimedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.xs,
  },
  claimedText: { ...typography.caption },
  badgesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  badgeCard: {
    width: '48%',
    borderRadius: radii.lg,
    padding: spacing.sm,
    borderWidth: 1,
  },
  badgeLocked: { opacity: 0.5 },
  badgeIcon: {
    width: 44,
    height: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  badgeTitle: { ...typography.label },
  badgeDesc: { ...typography.caption, marginTop: 4 },
});
