import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors } from '../theme';
import { GroupPeer, ProfileStats } from '../types';
import {
  BADGE_CATALOG,
  decodeGroupScoreCode,
  encodeGroupScoreCode,
  getLeagueInfo,
  STREAK_FREEZE_COST,
} from '../utils/gamification';

type Props = {
  stats: ProfileStats;
  onClaimQuest: (questId: string) => void;
  onBuyFreeze: () => void;
  onAddPeer: (peer: GroupPeer) => void;
  onRemovePeer: (peerId: string) => void;
};

export function QuestsAndLeagueScreen({
  stats,
  onClaimQuest,
  onBuyFreeze,
  onAddPeer,
  onRemovePeer,
}: Props) {
  const [peerCode, setPeerCode] = useState('');
  const [copiedScore, setCopiedScore] = useState(false);

  const league = getLeagueInfo(stats.weeklyXp);
  const leaguePct = league.nextTierXp
    ? Math.min(
        100,
        Math.round(
          ((stats.weeklyXp - league.minWeeklyXp) /
            Math.max(1, league.nextTierXp - league.minWeeklyXp)) *
            100
        )
      )
    : 100;

  const myScoreCode = encodeGroupScoreCode(stats);

  const leaderboard = [
    {
      id: '__me__',
      name: `${stats.displayName || 'You'} (You)`,
      weeklyXp: stats.weeklyXp,
      dailyStreak: stats.dailyStreak,
      bestCombo: stats.bestMatchCombo,
      isMe: true,
    },
    ...stats.groupPeers.map((p) => ({ ...p, isMe: false })),
  ].sort((a, b) => b.weeklyXp - a.weeklyXp);

  async function copyMyScore() {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(myScoreCode);
        setCopiedScore(true);
        setTimeout(() => setCopiedScore(false), 2000);
        return;
      }
      await Share.share({ message: myScoreCode, title: 'My Flashcard Weekly Score' });
    } catch {
      Alert.alert('Copy manually', myScoreCode);
    }
  }

  function handleAddPeer() {
    try {
      const peer = decodeGroupScoreCode(peerCode);
      onAddPeer(peer);
      setPeerCode('');
    } catch (err) {
      Alert.alert(
        'Could not add friend',
        err instanceof Error ? err.message : 'Check the FC-STAT:... code.'
      );
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      {/* GEMS & STREAK FREEZE SHOP */}
      <View style={styles.economyCard}>
        <View style={styles.economyRow}>
          <View style={styles.economyStat}>
            <Ionicons name="diamond" size={22} color="#D49400" />
            <View>
              <Text style={styles.economyVal}>{stats.gems} Gems</Text>
              <Text style={styles.economyLabel}>Earned from quests & matches</Text>
            </View>
          </View>
          <View style={styles.freezePill}>
            <Ionicons name="snow" size={16} color={colors.blue} />
            <Text style={styles.freezeText}>{stats.streakFreezes} Freeze</Text>
          </View>
        </View>

        <Pressable
          style={[
            styles.shopBtn,
            stats.gems < STREAK_FREEZE_COST && styles.shopBtnDisabled,
          ]}
          onPress={onBuyFreeze}
        >
          <Ionicons name="shield-checkmark-outline" size={17} color={colors.white} />
          <Text style={styles.shopBtnText}>
            Buy Streak Freeze · {STREAK_FREEZE_COST} Gems
          </Text>
        </Pressable>
      </View>

      {/* DAILY QUESTS */}
      <Text style={styles.sectionTitle}>Daily Quests</Text>
      {stats.dailyQuests.map((quest) => {
        const pct = Math.min(100, Math.round((quest.progress / quest.target) * 100));
        const ready = quest.progress >= quest.target && !quest.claimed;
        return (
          <View key={quest.id} style={styles.questCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.questTitle}>{quest.title}</Text>
              <Text style={styles.questReward}>
                +{quest.rewardXp} XP · +{quest.rewardGems} 💎
              </Text>
            </View>
            <View style={styles.questBarRow}>
              <View style={styles.questTrack}>
                <View
                  style={[
                    styles.questFill,
                    {
                      width: `${pct}%`,
                      backgroundColor: quest.claimed ? colors.green : colors.purple,
                    },
                  ]}
                />
              </View>
              <Text style={styles.questCount}>
                {quest.progress}/{quest.target}
              </Text>
            </View>
            {ready && (
              <Pressable
                style={styles.claimBtn}
                onPress={() => onClaimQuest(quest.id)}
              >
                <Text style={styles.claimBtnText}>Claim Reward</Text>
              </Pressable>
            )}
            {quest.claimed && (
              <Text style={styles.claimedText}>✓ Reward claimed today</Text>
            )}
          </View>
        );
      })}

      {/* WEEKLY LEAGUE & GROUP LEADERBOARD */}
      <Text style={styles.sectionTitle}>Weekly League & Study Group</Text>
      <View style={styles.leagueCard}>
        <View style={styles.rowBetween}>
          <View style={[styles.tierPill, { backgroundColor: league.bg }]}>
            <Ionicons name="medal" size={16} color={league.color} />
            <Text style={[styles.tierText, { color: league.color }]}>
              {league.name} League
            </Text>
          </View>
          <Text style={styles.weeklyXpText}>{stats.weeklyXp} XP this week</Text>
        </View>
        <View style={styles.leagueTrack}>
          <View
            style={[
              styles.leagueFill,
              { width: `${leaguePct}%`, backgroundColor: league.color },
            ]}
          />
        </View>
        <Text style={styles.leagueHint}>
          {league.nextTierXp
            ? `${league.nextTierXp - stats.weeklyXp} XP to reach next tier`
            : 'Top Diamond tier reached!'}
        </Text>

        <View style={styles.boardBox}>
          {leaderboard.map((entry, idx) => (
            <View
              key={entry.id}
              style={[styles.boardRow, entry.isMe && styles.boardRowMe]}
            >
              <Text style={styles.boardRank}>#{idx + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.boardName}>{entry.name}</Text>
                <Text style={styles.boardMeta}>
                  🔥 {entry.dailyStreak}d · {entry.bestCombo}x best combo
                </Text>
              </View>
              <Text style={styles.boardXp}>{entry.weeklyXp} XP</Text>
              {!entry.isMe && (
                <Pressable onPress={() => onRemovePeer(entry.id)} hitSlop={8}>
                  <Ionicons name="close-circle-outline" size={18} color={colors.muted} />
                </Pressable>
              )}
            </View>
          ))}
        </View>

        <Pressable style={styles.shareScoreBtn} onPress={copyMyScore}>
          <Ionicons name="share-outline" size={16} color={colors.purple} />
          <Text style={styles.shareScoreText}>
            {copiedScore ? 'Score code copied!' : 'Copy My Weekly Score Code'}
          </Text>
        </Pressable>

        <View style={styles.addPeerRow}>
          <TextInput
            value={peerCode}
            onChangeText={setPeerCode}
            placeholder="Paste friend's FC-STAT:... code"
            placeholderTextColor={colors.muted}
            style={styles.peerInput}
          />
          <Pressable style={styles.addPeerBtn} onPress={handleAddPeer}>
            <Text style={styles.addPeerText}>Add</Text>
          </Pressable>
        </View>
      </View>

      {/* ACHIEVEMENT BADGES */}
      <Text style={styles.sectionTitle}>
        Badges ({stats.unlockedBadges.length}/{BADGE_CATALOG.length})
      </Text>
      <View style={styles.badgesGrid}>
        {BADGE_CATALOG.map((badge) => {
          const unlocked = stats.unlockedBadges.includes(badge.id);
          return (
            <View
              key={badge.id}
              style={[styles.badgeCard, !unlocked && styles.badgeLocked]}
            >
              <View
                style={[
                  styles.badgeIcon,
                  {
                    backgroundColor: unlocked ? `${badge.color}20` : '#EFEFF4',
                  },
                ]}
              >
                <Ionicons
                  name={badge.icon as keyof typeof Ionicons.glyphMap}
                  size={22}
                  color={unlocked ? badge.color : '#B0AEBF'}
                />
              </View>
              <Text style={styles.badgeTitle}>{badge.title}</Text>
              <Text style={styles.badgeDesc}>{badge.description}</Text>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, paddingBottom: 105 },
  economyCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 18,
  },
  economyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  economyStat: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  economyVal: { color: colors.ink, fontSize: 18, fontWeight: '800' },
  economyLabel: { color: colors.muted, fontSize: 11 },
  freezePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EBF3FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  freezeText: { color: colors.blue, fontWeight: '800', fontSize: 12 },
  shopBtn: {
    marginTop: 14,
    backgroundColor: colors.blue,
    borderRadius: 13,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  shopBtnDisabled: { opacity: 0.45 },
  shopBtnText: { color: colors.white, fontWeight: '800', fontSize: 13 },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '800', marginBottom: 10, marginTop: 6 },
  questCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 10,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  questTitle: { color: colors.ink, fontWeight: '800', fontSize: 14, flex: 1 },
  questReward: { color: colors.purple, fontWeight: '800', fontSize: 11 },
  questBarRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  questTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  questFill: { height: '100%', borderRadius: 4 },
  questCount: { color: colors.muted, fontSize: 12, fontWeight: '800' },
  claimBtn: {
    backgroundColor: colors.green,
    borderRadius: 11,
    padding: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  claimBtnText: { color: colors.white, fontWeight: '800', fontSize: 13 },
  claimedText: { color: colors.green, fontSize: 12, fontWeight: '700', marginTop: 8 },
  leagueCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 18,
  },
  tierPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 14,
  },
  tierText: { fontWeight: '800', fontSize: 13 },
  weeklyXpText: { color: colors.ink, fontWeight: '800', fontSize: 13 },
  leagueTrack: { height: 7, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden', marginTop: 12 },
  leagueFill: { height: '100%', borderRadius: 4 },
  leagueHint: { color: colors.muted, fontSize: 11, marginTop: 6 },
  boardBox: { marginTop: 12, gap: 6 },
  boardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.paper,
  },
  boardRowMe: { backgroundColor: colors.pale, borderWidth: 1, borderColor: '#CFC8FF' },
  boardRank: { color: colors.purple, fontWeight: '800', fontSize: 14, width: 26 },
  boardName: { color: colors.ink, fontWeight: '800', fontSize: 13 },
  boardMeta: { color: colors.muted, fontSize: 11 },
  boardXp: { color: colors.ink, fontWeight: '800', fontSize: 13 },
  shareScoreBtn: {
    marginTop: 12,
    backgroundColor: colors.pale,
    borderRadius: 11,
    padding: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  shareScoreText: { color: colors.purple, fontWeight: '800', fontSize: 13 },
  addPeerRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  peerInput: {
    flex: 1,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 11,
    padding: 10,
    fontSize: 12,
    color: colors.ink,
  },
  addPeerBtn: {
    backgroundColor: colors.purple,
    borderRadius: 11,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  addPeerText: { color: colors.white, fontWeight: '800', fontSize: 13 },
  badgesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  badgeCard: {
    width: '48%',
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.line,
  },
  badgeLocked: { opacity: 0.55 },
  badgeIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  badgeTitle: { color: colors.ink, fontWeight: '800', fontSize: 13 },
  badgeDesc: { color: colors.muted, fontSize: 11, lineHeight: 15, marginTop: 3 },
});
