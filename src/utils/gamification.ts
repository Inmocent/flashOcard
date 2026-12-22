import {
  Card,
  DailyQuest,
  GroupPeer,
  ProfileStats,
  QuestKind,
  SessionRecord,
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

export type RecallGrade = 'again' | 'hard' | 'good';

const MIN_EASE = 1.5;
const DEFAULT_EASE = 2.5;
const MAX_INTERVAL_DAYS = 180;

export function nextIntervalDays(card: Card, grade: RecallGrade): number {
  const ease = Math.max(MIN_EASE, card.ease ?? DEFAULT_EASE);
  if (grade === 'again') return 0;
  if (grade === 'hard') {
    if (card.interval === 0) return 1;
    return Math.min(MAX_INTERVAL_DAYS, Math.max(1, Math.round(card.interval * 1.2)));
  }
  if (card.interval === 0) return 1;
  if (card.interval === 1) return 3;
  return Math.min(MAX_INTERVAL_DAYS, Math.max(2, Math.round(card.interval * ease)));
}

export function scheduleCard(
  card: Card,
  gradeOrRemembered: RecallGrade | boolean,
  now = Date.now()
): Card {
  const grade: RecallGrade =
    typeof gradeOrRemembered === 'boolean'
      ? gradeOrRemembered
        ? 'good'
        : 'again'
      : gradeOrRemembered;

  const currentEase = Math.max(MIN_EASE, card.ease ?? DEFAULT_EASE);
  const nextEase =
    grade === 'again'
      ? Math.max(MIN_EASE, Number((currentEase - 0.2).toFixed(2)))
      : grade === 'hard'
      ? Math.max(MIN_EASE, Number((currentEase - 0.1).toFixed(2)))
      : Math.min(3.0, Number((currentEase + 0.05).toFixed(2)));

  const interval = nextIntervalDays(card, grade);
  const masteryDelta = grade === 'good' ? 25 : grade === 'hard' ? 12 : -15;
  const nextMastery = Math.max(0, Math.min(100, (card.mastery ?? 0) + masteryDelta));

  return {
    ...card,
    interval,
    ease: nextEase,
    streak: grade === 'again' ? 0 : card.streak + 1,
    mastery: nextMastery,
    lapses: (card.lapses ?? 0) + (grade === 'again' ? 1 : 0),
    dueAt: grade === 'again' ? now + 10 * 60 * 1000 : now + interval * DAY_MS,
  };
}

export function boostCardFromGame(card: Card, correct: boolean, now = Date.now()): Card {
  const nextMastery = Math.max(
    0,
    Math.min(100, (card.mastery ?? 0) + (correct ? 12 : -8))
  );
  const nextStreak = correct ? card.streak + 1 : 0;
  const nextInterval = correct
    ? Math.min(MAX_INTERVAL_DAYS, Math.max(1, card.interval || 1))
    : 0;
  return {
    ...card,
    mastery: nextMastery,
    streak: nextStreak,
    interval: nextInterval,
    lapses: (card.lapses ?? 0) + (correct ? 0 : 1),
    dueAt: correct
      ? isCardDue(card, now)
        ? now + nextInterval * DAY_MS
        : card.dueAt
      : now + 10 * 60 * 1000,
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

/**
 * Failure weight for the cross-deck Smart Weak-Words Quiz.
 * Cards failed 6-7+ times get ~30x higher selection priority than mastered cards.
 */
export function cardFailureWeight(card: Card): number {
  const lapses = Math.max(0, card.lapses ?? 0);
  const mastery = Math.max(0, Math.min(100, card.mastery ?? 0));
  const lowMasteryBoost = mastery < 60 ? Math.ceil((60 - mastery) / 15) : 0;
  return 1 + lapses * 5 + lowMasteryBoost;
}

export function buildWeightedWeakQuiz(
  allCards: Card[],
  limit = 10,
  rng: () => number = Math.random
): Card[] {
  if (allCards.length === 0 || limit <= 0) return [];
  const pool = allCards.map((card) => ({
    card,
    weight: cardFailureWeight(card),
  }));

  const targetCount = Math.min(limit, pool.length);
  const selected: Card[] = [];

  for (let n = 0; n < targetCount; n += 1) {
    const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
    let pick = rng() * totalWeight;
    let chosenIdx = pool.length - 1;
    for (let i = 0; i < pool.length; i += 1) {
      pick -= pool[i].weight;
      if (pick <= 0) {
        chosenIdx = i;
        break;
      }
    }
    selected.push(pool[chosenIdx].card);
    pool.splice(chosenIdx, 1);
  }

  return selected;
}

export type WeekDayBadge = {
  key: string;
  label: string;
  completed: boolean;
  isToday: boolean;
};

const SHORT_WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

export function getRecentWeekStrip(
  lastActiveDate: string | null,
  dailyStreak: number,
  now = new Date()
): WeekDayBadge[] {
  const todayKey = getDateKey(now);
  const activeToday = lastActiveDate === todayKey;
  const activeCount = Math.max(0, dailyStreak);

  const days: WeekDayBadge[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(now);
    d.setDate(d.getDate() - offset);
    const key = getDateKey(d);
    const isToday = offset === 0;
    // If active today with streak N, days 0..(N-1) ago are completed.
    // If active yesterday with streak N, days 1..N ago are completed.
    const completed = activeToday
      ? offset < activeCount
      : lastActiveDate === getYesterdayKey(now)
      ? offset >= 1 && offset <= activeCount
      : false;
    days.push({
      key,
      label: SHORT_WEEKDAYS[d.getDay()],
      completed,
      isToday,
    });
  }
  return days;
}

export type HeatmapCell = {
  key: string;
  count: number;
  level: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
  isFuture: boolean;
  label: string;
};

export type HeatmapWeekColumn = {
  weekIndex: number;
  monthLabel: string | null;
  days: HeatmapCell[];
};

const SHORT_MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
] as const;

function parseDateKeyLocal(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getMondayOfWeek(d: Date): Date {
  const res = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0);
  const dow = (res.getDay() + 6) % 7; // Mon=0 .. Sun=6
  res.setDate(res.getDate() - dow);
  return res;
}

export function buildHeatmapMatrix(
  activityByDate: Record<string, number>,
  weeks = 12,
  now = new Date(),
  _startDateKey?: string
): HeatmapWeekColumn[] {
  const todayKey = getDateKey(now);
  const todayMid = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    12,
    0,
    0,
    0
  );
  const todayMonday = getMondayOfWeek(todayMid);

  // Standard GitHub / Monkeytype rolling heatmap:
  // Rightmost column is the current week (containing today); past weeks extend to the left.
  const start = new Date(todayMonday);
  start.setDate(todayMonday.getDate() - (weeks - 1) * 7);

  const columns: HeatmapWeekColumn[] = [];
  let prevMonth = -1;

  for (let w = 0; w < weeks; w += 1) {
    const colStart = new Date(start);
    colStart.setDate(start.getDate() + w * 7);
    const month = colStart.getMonth();
    const monthLabel = month !== prevMonth ? SHORT_MONTHS[month] : null;
    prevMonth = month;

    const days: HeatmapCell[] = [];
    for (let r = 0; r < 7; r += 1) {
      const cellDate = new Date(colStart);
      cellDate.setDate(colStart.getDate() + r);
      const key = getDateKey(cellDate);
      const isFuture = cellDate.getTime() > todayMid.getTime() && key !== todayKey;
      const count = isFuture ? 0 : Math.max(0, activityByDate[key] ?? 0);
      const level: 0 | 1 | 2 | 3 | 4 =
        count === 0 ? 0 : count <= 4 ? 1 : count <= 10 ? 2 : count <= 20 ? 3 : 4;

      days.push({
        key,
        count,
        level,
        isToday: key === todayKey,
        isFuture,
        label: `${SHORT_MONTHS[cellDate.getMonth()]} ${cellDate.getDate()}`,
      });
    }

    columns.push({ weekIndex: w, monthLabel, days });
  }

  return columns;
}

export function incrementDailyActivity(
  stats: ProfileStats,
  count = 1,
  now = new Date()
): ProfileStats {
  const dayKey = getDateKey(now);
  const prevActivity = stats.activityByDate ?? {};
  const nextDayCount = (prevActivity[dayKey] ?? 0) + Math.max(1, count);
  return {
    ...stats,
    activityByDate: {
      ...prevActivity,
      [dayKey]: nextDayCount,
    },
  };
}

export function formatStudyDuration(
  totalSeconds: number,
  locale: 'en' | 'ru' = 'en'
): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const hUnit = locale === 'ru' ? 'ч' : 'h';
  const mUnit = locale === 'ru' ? 'м' : 'm';
  const sUnit = locale === 'ru' ? 'с' : 's';

  if (hrs > 0) {
    return `${hrs}${hUnit} ${String(mins).padStart(2, '0')}${mUnit}`;
  }
  if (mins > 0) {
    return secs > 0 ? `${mins}${mUnit} ${secs}${sUnit}` : `${mins}${mUnit}`;
  }
  return `${secs}${sUnit}`;
}

export function recordSessionActivity(
  stats: ProfileStats,
  params: {
    mode: 'match' | 'flashcards' | 'quiz';
    deckTitle: string;
    score: number;
    accuracy: number;
    cardsCount: number;
    durationSec: number;
    xpEarned: number;
    skipHeatmapIncrement?: boolean;
  },
  now = new Date()
): ProfileStats {
  const dayKey = getDateKey(now);
  const prevActivity = stats.activityByDate ?? {};
  const nextDayCount = params.skipHeatmapIncrement
    ? prevActivity[dayKey] ?? 0
    : (prevActivity[dayKey] ?? 0) + Math.max(1, params.cardsCount);

  const entry: SessionRecord = {
    id: makeId(),
    mode: params.mode,
    deckTitle: params.deckTitle,
    score: params.score,
    accuracy: params.accuracy,
    cardsCount: params.cardsCount,
    durationSec: params.durationSec,
    xpEarned: params.xpEarned,
    dateIso: now.toISOString(),
  };

  return {
    ...stats,
    totalSessionsStarted: (stats.totalSessionsStarted ?? 0) + 1,
    totalSessionsCompleted: (stats.totalSessionsCompleted ?? 0) + 1,
    totalCardsStudied: (stats.totalCardsStudied ?? 0) + Math.max(0, params.cardsCount),
    totalStudySeconds: (stats.totalStudySeconds ?? 0) + Math.max(0, params.durationSec),
    bestQuizAccuracy:
      params.mode === 'quiz'
        ? Math.max(stats.bestQuizAccuracy ?? 0, params.accuracy)
        : stats.bestQuizAccuracy ?? 0,
    activityByDate: params.skipHeatmapIncrement
      ? prevActivity
      : {
          ...prevActivity,
          [dayKey]: nextDayCount,
        },
    recentSessions: [entry, ...(stats.recentSessions ?? [])].slice(0, 20),
  };
}

/**
 * Condenses long terminology definitions (e.g. cybersecurity commands) into a
 * scannable Matchmaking tile label when the card doesn't already have an
 * AI-generated `matchText`.
 */
export function compactMatchText(
  card: Pick<Card, 'translation' | 'matchText'>,
  maxChars = 46
): string {
  const explicit = card.matchText?.trim();
  if (explicit) return explicit;

  const raw = card.translation.replace(/\s+/g, ' ').trim();
  if (raw.length <= maxChars) return raw;

  // Strip parenthetical clarifications first (e.g. "(superuser)", "(764)")
  const withoutParens = raw.replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  if (withoutParens.length <= maxChars && withoutParens.length >= 12) {
    return withoutParens;
  }

  // Try the primary clause before a comma, semicolon, or period
  const firstClause = withoutParens.split(/[;,.]/)[0]?.trim() ?? withoutParens;
  if (firstClause.length >= 14 && firstClause.length <= maxChars) {
    return firstClause;
  }

  // Word-boundary trim with ellipsis
  const candidate = firstClause.length > maxChars ? firstClause : withoutParens;
  const sliced = candidate.slice(0, maxChars - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace > 12 ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.replace(/[,;:\-–]+$/, '').trim()}…`;
}

type ScriptKind = 'cyrillic' | 'latin' | 'mixed';

function detectScriptKind(text: string): ScriptKind {
  const cyr = (text.match(/[\u0400-\u04FF]/g) ?? []).length;
  const lat = (text.match(/[A-Za-z]/g) ?? []).length;
  if (cyr === 0 && lat === 0) return 'mixed';
  if (cyr > 0 && lat === 0) return 'cyrillic';
  if (lat > 0 && cyr === 0) return 'latin';
  const ratio = cyr / (cyr + lat);
  if (ratio >= 0.7) return 'cyrillic';
  if (ratio <= 0.3) return 'latin';
  return 'mixed';
}

function tokenizeContextWords(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z\u0400-\u04FF0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  return new Set(words);
}

/**
 * Builds 4 challenging, context-coherent multiple-choice options for a Quiz card.
 * Priority:
 *  1) AI-generated `card.quizDistractors` (same-domain, same-language).
 *  2) Same-deck cards ranked by script match, similar length, and shared context words.
 *  3) Cross-deck fallback ONLY if the deck has fewer than 4 unique answers,
 *     strictly preferring the same script and closest text length so irrelevant
 *     mixed-language words never make answers trivially guessable.
 */
export function buildSmartQuizOptions(
  card: Card,
  allCards: Card[],
  rng: () => number = Math.random
): string[] {
  const answer = card.translation.trim();
  const seen = new Set<string>([answer.toLowerCase()]);
  const distractors: string[] = [];

  // 1) AI-generated distractors first
  if (Array.isArray(card.quizDistractors)) {
    for (const d of card.quizDistractors) {
      const cleaned = d.trim();
      const key = cleaned.toLowerCase();
      if (cleaned && !seen.has(key)) {
        seen.add(key);
        distractors.push(cleaned);
        if (distractors.length === 3) break;
      }
    }
  }

  if (distractors.length < 3) {
    const answerScript = detectScriptKind(answer);
    const answerTokens = tokenizeContextWords(answer);
    const answerLen = Math.max(1, answer.length);

    const scoreCandidate = (candidate: Card, sameDeck: boolean): number => {
      const text = candidate.translation.trim();
      const script = detectScriptKind(text);
      const scriptMatch =
        script === answerScript ? 100 : script === 'mixed' || answerScript === 'mixed' ? 35 : -120;

      // Length similarity: 0..40 points (penalize huge length mismatch)
      const lenRatio = Math.min(text.length, answerLen) / Math.max(text.length, answerLen);
      const lengthScore = Math.round(lenRatio * 40);

      // Shared context vocabulary: up to 35 points so options feel semantically close
      const tokens = tokenizeContextWords(text);
      let shared = 0;
      for (const w of tokens) {
        if (answerTokens.has(w)) shared += 1;
      }
      const overlapScore = Math.min(35, shared * 10);

      // Small jitter so repeated quizzes still vary slightly among equally hard distractors
      const jitter = rng() * 14;
      const deckBonus = sameDeck ? 200 : 0;

      return deckBonus + scriptMatch + lengthScore + overlapScore + jitter;
    };

    const candidates = allCards
      .filter((c) => c.id !== card.id && c.translation.trim().length > 0)
      .map((c) => ({
        text: c.translation.trim(),
        score: scoreCandidate(c, c.deckId === card.deckId),
      }))
      .sort((a, b) => b.score - a.score);

    for (const item of candidates) {
      const key = item.text.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        distractors.push(item.text);
        if (distractors.length === 3) break;
      }
    }
  }

  // Fisher-Yates shuffle with provided rng
  const result = [answer, ...distractors];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export type YearCalendarColumn = {
  colIndex: number;
  monthLabel: string | null;
  days: HeatmapCell[];
};

/**
 * Builds a continuous 1-year calendar timeline (Jan 1 -> Dec 31 of `year`)
 * with NO separation gaps between months and NO awkward weekday row-2 offset.
 * Days flow sequentially from Jan 1 (row 0, col 0) through Dec 31.
 */
export function buildYearCalendarHeatmap(
  activityByDate: Record<string, number>,
  year: number,
  now = new Date()
): { columns: YearCalendarColumn[]; totalCount: number; activeDays: number } {
  const todayKey = getDateKey(now);
  const todayMid = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    12,
    0,
    0,
    0
  );

  const jan1 = new Date(year, 0, 1, 12, 0, 0, 0);
  const dec31 = new Date(year, 11, 31, 12, 0, 0, 0);
  const totalDays =
    Math.round((dec31.getTime() - jan1.getTime()) / DAY_MS) + 1;

  const columns: YearCalendarColumn[] = [];
  let totalCount = 0;
  let activeDays = 0;
  let prevMonth = -1;

  const numCols = Math.ceil(totalDays / 7);
  for (let col = 0; col < numCols; col += 1) {
    const days: HeatmapCell[] = [];
    let colMonthLabel: string | null = null;

    for (let row = 0; row < 7; row += 1) {
      const dayIdx = col * 7 + row;
      if (dayIdx >= totalDays) break;

      const d = new Date(year, 0, 1 + dayIdx, 12, 0, 0, 0);
      const m = d.getMonth();
      if (m !== prevMonth && colMonthLabel === null) {
        colMonthLabel = SHORT_MONTHS[m];
        prevMonth = m;
      }

      const key = getDateKey(d);
      const isFuture = d.getTime() > todayMid.getTime() && key !== todayKey;
      const count = isFuture ? 0 : Math.max(0, activityByDate[key] ?? 0);
      if (count > 0) {
        totalCount += count;
        activeDays += 1;
      }
      const level: 0 | 1 | 2 | 3 | 4 =
        count === 0 ? 0 : count <= 4 ? 1 : count <= 10 ? 2 : count <= 20 ? 3 : 4;

      days.push({
        key,
        count,
        level,
        isToday: key === todayKey,
        isFuture,
        label: `${SHORT_MONTHS[m]} ${d.getDate()}, ${year}`,
      });
    }

    columns.push({ colIndex: col, monthLabel: colMonthLabel, days });
  }

  return { columns, totalCount, activeDays };
}

export type MonthCalendarCell = HeatmapCell & {
  dayNumber: number;
};

/**
 * Builds a single-month calendar grid (1..28/29/30/31) for the monthly streak view.
 * Includes `leadingBlanks` (Monday-first 0..6) so days align under Mon..Sun headers.
 */
export function buildMonthCalendarGrid(
  activityByDate: Record<string, number>,
  year: number,
  monthIndex: number, // 0..11
  now = new Date()
): {
  monthLabel: string;
  year: number;
  monthIndex: number;
  leadingBlanks: number;
  days: MonthCalendarCell[];
  totalCount: number;
  activeDays: number;
} {
  const todayKey = getDateKey(now);
  const todayMid = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    12,
    0,
    0,
    0
  );

  const firstDay = new Date(year, monthIndex, 1, 12, 0, 0, 0);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const leadingBlanks = (firstDay.getDay() + 6) % 7; // Mon=0 .. Sun=6

  const days: MonthCalendarCell[] = [];
  let totalCount = 0;
  let activeDays = 0;

  for (let dayNum = 1; dayNum <= daysInMonth; dayNum += 1) {
    const d = new Date(year, monthIndex, dayNum, 12, 0, 0, 0);
    const key = getDateKey(d);
    const isFuture = d.getTime() > todayMid.getTime() && key !== todayKey;
    const count = isFuture ? 0 : Math.max(0, activityByDate[key] ?? 0);
    if (count > 0) {
      totalCount += count;
      activeDays += 1;
    }
    const level: 0 | 1 | 2 | 3 | 4 =
      count === 0 ? 0 : count <= 4 ? 1 : count <= 10 ? 2 : count <= 20 ? 3 : 4;

    days.push({
      key,
      dayNumber: dayNum,
      count,
      level,
      isToday: key === todayKey,
      isFuture,
      label: `${SHORT_MONTHS[monthIndex]} ${dayNum}, ${year}`,
    });
  }

  return {
    monthLabel: SHORT_MONTHS[monthIndex],
    year,
    monthIndex,
    leadingBlanks,
    days,
    totalCount,
    activeDays,
  };
}
