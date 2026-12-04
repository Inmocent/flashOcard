import {
  Card,
  DailyQuest,
  GroupPeer,
  ProfileStats,
  QuestKind,
} from '../types';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const STREAK_FREEZE_COST = 50;

export type BadgeDef = {
  id: string;
  title: string;
  description: string;
  icon: string;
  color: string;
};

export const BADGE_CATALOG: BadgeDef[] = [
  {
    id: 'first_match',
    title: 'First Match',
    description: 'Complete your first Match Rush round.',
    icon: 'flash',
    color: '#FF8A2B',
  },
  {
    id: 'combo_5',
    title: 'Combo Fever',
    description: 'Reach a 5x combo streak in Match.',
    icon: 'flame',
    color: '#DC4C4C',
  },
  {
    id: 'streak_3',
    title: '3-Day Habit',
    description: 'Study 3 days in a row.',
    icon: 'calendar',
    color: '#22A06B',
  },
  {
    id: 'scanner_pro',
    title: 'Page Scanner',
    description: 'Scan or import cards with the pre-save report.',
    icon: 'camera',
    color: '#6757D9',
  },
  {
    id: 'xp_500',
    title: 'Scholar 500',
    description: 'Earn 500 total XP.',
    icon: 'trophy',
    color: '#F5B700',
  },
  {
    id: 'master_10',
    title: 'Memory Ace',
    description: 'Reach 80%+ mastery on 5 cards.',
    icon: 'ribbon',
    color: '#3D7BC7',
  },
];

export type LeagueTier = {
  name: 'Bronze' | 'Silver' | 'Gold' | 'Sapphire' | 'Diamond';
  minWeeklyXp: number;
  nextTierXp: number | null;
  color: string;
  bg: string;
};

const LEAGUE_TIERS: LeagueTier[] = [
  { name: 'Bronze', minWeeklyXp: 0, nextTierXp: 150, color: '#9C623E', bg: '#F7EDE6' },
  { name: 'Silver', minWeeklyXp: 150, nextTierXp: 350, color: '#5F6C7B', bg: '#EDF1F5' },
  { name: 'Gold', minWeeklyXp: 350, nextTierXp: 700, color: '#9C7200', bg: '#FFF7DF' },
  { name: 'Sapphire', minWeeklyXp: 700, nextTierXp: 1200, color: '#2463EB', bg: '#E8F0FE' },
  { name: 'Diamond', minWeeklyXp: 1200, nextTierXp: null, color: '#7C3AED', bg: '#F1EBFF' },
];

export function getLeagueInfo(weeklyXp: number): LeagueTier {
  let active = LEAGUE_TIERS[0];
  for (const tier of LEAGUE_TIERS) {
    if (weeklyXp >= tier.minWeeklyXp) active = tier;
  }
  return active;
}

export function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function isCardDue(card: Card, now = Date.now()): boolean {
  return card.dueAt <= now;
}

export function getDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayKey(date = new Date()): string {
  const prev = new Date(date);
  prev.setDate(prev.getDate() - 1);
  return getDateKey(prev);
}

export function getDayBeforeYesterdayKey(date = new Date()): string {
  const prev = new Date(date);
  prev.setDate(prev.getDate() - 2);
  return getDateKey(prev);
}

export function getWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / DAY_MS) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function createDailyQuests(dateKey: string): DailyQuest[] {
  return [
    {
      id: `${dateKey}-match`,
      kind: 'match_pairs',
      title: 'Match 12 pairs in Match Rush',
      target: 12,
      progress: 0,
      rewardXp: 35,
      rewardGems: 25,
      claimed: false,
    },
    {
      id: `${dateKey}-combo`,
      kind: 'combo_streak',
      title: 'Hit a 4x combo streak',
      target: 4,
      progress: 0,
      rewardXp: 30,
      rewardGems: 20,
      claimed: false,
    },
    {
      id: `${dateKey}-review`,
      kind: 'review_cards',
      title: 'Practice 5 flashcards or quiz items',
      target: 5,
      progress: 0,
      rewardXp: 25,
      rewardGems: 20,
      claimed: false,
    },
  ];
}

export function syncDailyStats(stats: ProfileStats, now = new Date()): ProfileStats {
  const today = getDateKey(now);
  const currentWeek = getWeekKey(now);

  let next = { ...stats };

  if (next.weekKey !== currentWeek) {
    next.weekKey = currentWeek;
    next.weeklyXp = 0;
  }

  if (next.questsDate !== today || !next.dailyQuests.length) {
    next.questsDate = today;
    next.dailyQuests = createDailyQuests(today);
  }

  if (next.lastActiveDate === today) {
    return next;
  }

  const yesterday = getYesterdayKey(now);
  const twoDaysAgo = getDayBeforeYesterdayKey(now);

  if (next.lastActiveDate === yesterday) {
    next.dailyXp = 0;
    return next;
  }

  // If exactly 1 day was missed and user has a Streak Freeze, consume 1 freeze to preserve streak.
  if (
    next.lastActiveDate === twoDaysAgo &&
    next.dailyStreak > 0 &&
    next.streakFreezes > 0
  ) {
    next.dailyXp = 0;
    next.streakFreezes -= 1;
    next.lastActiveDate = yesterday;
    return next;
  }

  next.dailyXp = 0;
  next.dailyStreak = 0;
  return next;
}

export function awardXp(
  stats: ProfileStats,
  earnedXp: number,
  earnedGems = 0,
  now = new Date()
): ProfileStats {
  const synced = syncDailyStats(stats, now);
  if (earnedXp <= 0 && earnedGems <= 0) return synced;

  const today = getDateKey(now);
  const yesterday = getYesterdayKey(now);

  let nextStreak = synced.dailyStreak;
  let nextDailyXp = synced.dailyXp;

  if (earnedXp > 0) {
    if (synced.lastActiveDate === today) {
      nextDailyXp += earnedXp;
      if (nextStreak === 0) nextStreak = 1;
    } else if (synced.lastActiveDate === yesterday) {
      nextDailyXp = earnedXp;
      nextStreak = Math.max(1, synced.dailyStreak + 1);
    } else {
      nextDailyXp = earnedXp;
      nextStreak = 1;
    }
  }

  return {
    ...synced,
    xp: synced.xp + Math.max(0, earnedXp),
    weeklyXp: synced.weeklyXp + Math.max(0, earnedXp),
    dailyXp: nextDailyXp,
    dailyStreak: nextStreak,
    gems: synced.gems + Math.max(0, earnedGems),
    lastActiveDate: earnedXp > 0 ? today : synced.lastActiveDate,
  };
}

export function advanceQuestProgress(
  stats: ProfileStats,
  kind: QuestKind,
  amount: number,
  mode: 'increment' | 'max' = 'increment',
  now = new Date()
): ProfileStats {
  const synced = syncDailyStats(stats, now);
  return {
    ...synced,
    dailyQuests: synced.dailyQuests.map((q) => {
      if (q.kind !== kind || q.claimed) return q;
      const nextProgress =
        mode === 'max'
          ? Math.max(q.progress, amount)
          : q.progress + amount;
      return {
        ...q,
        progress: Math.min(q.target, nextProgress),
      };
    }),
  };
}

export function claimQuestReward(
  stats: ProfileStats,
  questId: string,
  now = new Date()
): ProfileStats {
  const synced = syncDailyStats(stats, now);
  const quest = synced.dailyQuests.find((q) => q.id === questId);
  if (!quest || quest.claimed || quest.progress < quest.target) {
    return synced;
  }

  const withReward = awardXp(synced, quest.rewardXp, quest.rewardGems, now);
  return {
    ...withReward,
    dailyQuests: withReward.dailyQuests.map((q) =>
      q.id === questId ? { ...q, claimed: true } : q
    ),
  };
}

export function buyStreakFreeze(stats: ProfileStats): {
  ok: boolean;
  stats: ProfileStats;
} {
  if (stats.gems < STREAK_FREEZE_COST) {
    return { ok: false, stats };
  }
  return {
    ok: true,
    stats: {
      ...stats,
      gems: stats.gems - STREAK_FREEZE_COST,
      streakFreezes: stats.streakFreezes + 1,
    },
  };
}

export function evaluateUnlockedBadges(
  stats: ProfileStats,
  cards: Card[]
): { newlyUnlocked: BadgeDef[]; nextBadges: string[] } {
  const existing = new Set(stats.unlockedBadges);
  const masteredCount = cards.filter((c) => (c.mastery ?? 0) >= 80).length;

  const checks: Array<[string, boolean]> = [
    ['first_match', stats.totalMatchesCompleted >= 1],
    ['combo_5', stats.bestMatchCombo >= 5],
    ['streak_3', stats.dailyStreak >= 3],
    ['scanner_pro', stats.totalScansCompleted >= 1],
    ['xp_500', stats.xp >= 500],
    ['master_10', masteredCount >= 5],
  ];

  const newlyUnlocked: BadgeDef[] = [];
  const nextSet = new Set(existing);

  for (const [badgeId, met] of checks) {
    if (met && !existing.has(badgeId)) {
      nextSet.add(badgeId);
      const def = BADGE_CATALOG.find((b) => b.id === badgeId);
      if (def) newlyUnlocked.push(def);
    }
  }

  return {
    newlyUnlocked,
    nextBadges: Array.from(nextSet),
  };
}

export function calculateLevel(xp: number): {
  level: number;
  inLevelXp: number;
  levelSpan: number;
  progressPct: number;
} {
  const levelSpan = 100;
  const level = Math.floor(xp / levelSpan) + 1;
  const inLevelXp = xp % levelSpan;
  const progressPct = Math.min(100, Math.round((inLevelXp / levelSpan) * 100));
  return { level, inLevelXp, levelSpan, progressPct };
}

export function scheduleCard(card: Card, remembered: boolean, now = Date.now()): Card {
  const interval = remembered
    ? Math.max(1, card.interval === 0 ? 1 : card.interval * 2)
    : 0;
  const masteryDelta = remembered ? 25 : -15;
  const nextMastery = Math.max(0, Math.min(100, (card.mastery ?? 0) + masteryDelta));
  return {
    ...card,
    interval,
    streak: remembered ? card.streak + 1 : 0,
    mastery: nextMastery,
    lapses: (card.lapses ?? 0) + (remembered ? 0 : 1),
    dueAt: remembered ? now + interval * DAY_MS : now + 10 * 60 * 1000,
  };
}

export function boostCardFromGame(card: Card, correct: boolean, now = Date.now()): Card {
  const nextMastery = Math.max(
    0,
    Math.min(100, (card.mastery ?? 0) + (correct ? 12 : -8))
  );
  const nextStreak = correct ? card.streak + 1 : 0;
  const nextInterval = correct ? Math.max(1, card.interval || 1) : 0;
  return {
    ...card,
    mastery: nextMastery,
    streak: nextStreak,
    interval: nextInterval,
    lapses: (card.lapses ?? 0) + (correct ? 0 : 1),
    dueAt: correct && isCardDue(card, now) ? now + DAY_MS : card.dueAt,
  };
}

export function getComboMultiplier(streak: number): number {
  if (streak >= 5) return 3;
  if (streak >= 3) return 2;
  if (streak >= 2) return 1.5;
  return 1;
}

export function calculateMatchPairPoints(nextStreak: number): number {
  const multiplier = getComboMultiplier(nextStreak);
  return Math.round(15 * multiplier);
}

export function calculateMatchFinishBonus(params: {
  matchedCount: number;
  totalCount: number;
  mistakes: number;
  timeLeft: number;
}): { speedBonus: number; perfectBonus: number; totalBonus: number } {
  if (params.matchedCount < params.totalCount || params.totalCount === 0) {
    return { speedBonus: 0, perfectBonus: 0, totalBonus: 0 };
  }
  const speedBonus = Math.max(0, Math.round(params.timeLeft * 1.5));
  const perfectBonus = params.mistakes === 0 ? 35 : 0;
  return {
    speedBonus,
    perfectBonus,
    totalBonus: speedBonus + perfectBonus,
  };
}

export function encodeGroupScoreCode(stats: ProfileStats): string {
  const payload = {
    v: 1,
    name: (stats.displayName || 'Friend').trim().slice(0, 24),
    weeklyXp: stats.weeklyXp,
    dailyStreak: stats.dailyStreak,
    bestCombo: stats.bestMatchCombo,
  };
  return `FC-STAT:${JSON.stringify(payload)}`;
}

export function decodeGroupScoreCode(raw: string): GroupPeer {
  const trimmed = raw.trim();
  const jsonPart = trimmed.startsWith('FC-STAT:')
    ? trimmed.slice('FC-STAT:'.length).trim()
    : trimmed;
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonPart);
  } catch {
    throw new Error('Invalid friend score code. Paste the full FC-STAT:... text.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid friend score format.');
  }
  const obj = parsed as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim() : '';
  if (!name) {
    throw new Error('Score code is missing a player name.');
  }
  return {
    id: name.toLowerCase(),
    name,
    weeklyXp: typeof obj.weeklyXp === 'number' ? Math.max(0, Math.round(obj.weeklyXp)) : 0,
    dailyStreak:
      typeof obj.dailyStreak === 'number' ? Math.max(0, Math.round(obj.dailyStreak)) : 0,
    bestCombo:
      typeof obj.bestCombo === 'number' ? Math.max(0, Math.round(obj.bestCombo)) : 0,
    updatedAt: getDateKey(),
  };
}
