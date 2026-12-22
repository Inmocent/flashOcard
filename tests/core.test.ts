import assert from 'node:assert/strict';
import test from 'node:test';
import { Card, Deck, ProfileStats } from '../src/types';
import {
  authenticateAccountInMemory,
  registerAccountInMemory,
} from '../src/utils/authCore';
import {
  decodeDeckShareCode,
  encodeDeckShareCode,
  materializeSharedDeck,
} from '../src/utils/deckShare';
import {
  advanceQuestProgress,
  awardXp,
  boostCardFromGame,
  buildHeatmapMatrix,
  buildMonthCalendarGrid,
  buildSmartQuizOptions,
  buildWeightedWeakQuiz,
  buildYearCalendarHeatmap,
  buyStreakFreeze,
  calculateLevel,
  calculateMatchFinishBonus,
  calculateMatchPairPoints,
  cardFailureWeight,
  claimQuestReward,
  compactMatchText,
  createDailyQuests,
  decodeGroupScoreCode,
  encodeGroupScoreCode,
  evaluateUnlockedBadges,
  formatStudyDuration,
  getComboMultiplier,
  getDateKey,
  getLeagueInfo,
  getRecentWeekStrip,
  getWeekKey,
  incrementDailyActivity,
  nextIntervalDays,
  recordSessionActivity,
  scheduleCard,
  STREAK_FREEZE_COST,
  syncDailyStats,
} from '../src/utils/gamification';
import {
  buildHintFromContext,
  buildReportFromText,
  detectSourceKindFromFile,
  detectSourceKindFromUrl,
  extractYouTubeId,
  nextDefinitionLang,
  normalizePronunciationFields,
  resolveCardDefinition,
  shouldFallbackGeminiModel,
} from '../src/utils/reportParser';

function makeBaseStats(date = new Date('2026-12-01T10:00:00')): ProfileStats {
  const key = getDateKey(date);
  return {
    displayName: 'Ermek',
    joinedAt: key,
    coverPresetId: 'amber',
    coverImageUrl: null,
    avatarImageUrl: null,
    xp: 0,
    weeklyXp: 0,
    weekKey: getWeekKey(date),
    dailyXp: 0,
    dailyGoal: 50,
    dailyStreak: 0,
    lastActiveDate: null,
    gems: 30,
    streakFreezes: 1,
    bestMatchCombo: 0,
    bestQuizAccuracy: 0,
    totalMatchesCompleted: 0,
    totalSessionsStarted: 0,
    totalSessionsCompleted: 0,
    totalCardsStudied: 0,
    totalStudySeconds: 0,
    totalScansCompleted: 0,
    activityByDate: {},
    recentSessions: [],
    unlockedBadges: [],
    dailyQuests: createDailyQuests(key),
    questsDate: key,
    groupPeers: [],
    invitePin: null,
  };
}

test('buildReportFromText produces To Add, Skipped/Forgot, and Duplicate sections', () => {
  const existingCards: Card[] = [
    {
      id: 'c1',
      deckId: 'd1',
      term: 'Hemostasis',
      translation: 'Гемостаз',
      dueAt: 0,
      interval: 0,
      streak: 0,
      mastery: 0,
    },
  ];

  const input = [
    'Chapter 4 Pharmacology',
    '1. Resilience — Устойчивость',
    '2) Inflammation : Воспаление',
    'Hemostasis - Гемостаз',
    'UnpairedWordWithoutTranslation',
    'Resilience - Дубликат',
    '14',
  ].join('\n');

  const report = buildReportFromText(input, existingCards, 'text');

  assert.equal(report.candidates.length, 2);
  assert.equal(report.candidates[0].term, 'Resilience');
  assert.equal(report.candidates[0].translation, 'Устойчивость');
  assert.equal(report.candidates[1].term, 'Inflammation');
  assert.equal(report.candidates[1].translation, 'Воспаление');

  assert.equal(report.detectedLanguage, 'Russian');
  assert.equal(report.suggestedDeckTitle, 'Chapter 4 Pharmacology');

  const reasons = report.skipped.map((s) => s.reason);
  assert.equal(reasons.filter((r) => r === 'duplicate').length, 2);
  assert.equal(reasons.filter((r) => r === 'missing_translation').length, 1);
  assert.equal(reasons.filter((r) => r === 'non_vocab').length, 2);
  assert.match(report.overallSummary, /Ready to add 2 cards/);
});

test('buildReportFromText detects Kazakh characters accurately', () => {
  const report = buildReportFromText('Negotiation — Келіссөз\nAgreement — Келісім', [], 'ocr');
  assert.equal(report.detectedLanguage, 'Kazakh');
  assert.equal(report.candidates.length, 2);
  assert.equal(report.warnings.length, 1);
});

test('buildReportFromText splits two-column rows collapsed by OCR', () => {
  // Column layouts OCR as one line when the gutter collapses to 2+ spaces.
  const wide = buildReportFromText(
    'Negotiation  Келіссөз\nAgreement   Келісім',
    [],
    'ocr'
  );
  assert.equal(wide.candidates.length, 2);
  assert.equal(wide.candidates[0].term, 'Negotiation');
  assert.equal(wide.candidates[0].translation, 'Келіссөз');

  // Single space survives when scripts differ across the boundary.
  const tight = buildReportFromText('Market Нарық\nMoney Ақша', [], 'ocr');
  assert.equal(tight.candidates.length, 2);
  assert.equal(tight.candidates[1].term, 'Money');
  assert.equal(tight.candidates[1].translation, 'Ақша');
});

test('buildReportFromText pairs adjacent term/translation OCR lines', () => {
  const report = buildReportFromText(
    'Trade\nСауда\nCustomer\nТұтынушы',
    [],
    'ocr'
  );
  assert.equal(report.candidates.length, 2);
  assert.equal(report.candidates[0].term, 'Trade');
  assert.equal(report.candidates[0].translation, 'Сауда');
  assert.equal(report.candidates[1].term, 'Customer');
  assert.ok(report.candidates[1].note);
  assert.equal(report.skipped.filter((s) => s.reason === 'missing_translation').length, 0);
});

test('buildReportFromText gates low-confidence OCR lines out of To Add', () => {
  const report = buildReportFromText('', [], 'ocr', {
    lines: [
      { text: 'Service — Қызмет', confidence: 92 },
      { text: 'Quality — Сапа', confidence: 60 },
      { text: 'roo LP турҮ!е — мацайсту', confidence: 25 },
    ],
  });

  // Confident line lands in To Add with a high badge.
  assert.equal(report.candidates.length, 2);
  assert.equal(report.candidates[0].confidence, 'high');
  // Mid confidence is still added but flagged for review.
  assert.equal(report.candidates[1].confidence, 'low');
  // Garbage does NOT become a card — it waits in the rescue list instead.
  assert.equal(
    report.skipped.filter((s) => s.reason === 'unclear').length,
    1
  );
});

test('buildReportFromText handles dash misreads and script-boundary hyphens', () => {
  const report = buildReportFromText(
    'Report -- Есеп\nDeadline ~ Мерзім\nword-Слово',
    [],
    'text'
  );
  const pairs = report.candidates.map((c) => `${c.term}=${c.translation}`);
  assert.ok(pairs.includes('Report=Есеп'));
  assert.ok(pairs.includes('Deadline=Мерзім'));
  assert.ok(pairs.includes('word=Слово'));
});

test('awardXp and Streak Freeze protect streaks across 1 missed day', () => {
  const day1 = new Date('2026-12-01T10:00:00');
  const day2 = new Date('2026-12-02T11:00:00');
  const day4 = new Date('2026-12-04T09:00:00'); // missed Dec 3 (1 missed day)
  const day8 = new Date('2026-12-08T09:00:00'); // missed multiple days

  let stats = makeBaseStats(day1);
  stats = awardXp(stats, 30, 5, day1);
  assert.equal(stats.xp, 30);
  assert.equal(stats.gems, 35);
  assert.equal(stats.dailyStreak, 1);

  stats = awardXp(stats, 20, 0, day2);
  assert.equal(stats.dailyStreak, 2);
  assert.equal(stats.streakFreezes, 1);

  // Missing 1 day consumes 1 Streak Freeze and preserves streak!
  stats = syncDailyStats(stats, day4);
  assert.equal(stats.dailyStreak, 2);
  assert.equal(stats.streakFreezes, 0);

  // Missing multiple days resets streak to 0
  stats = syncDailyStats(stats, day8);
  assert.equal(stats.dailyStreak, 0);

  const lvl = calculateLevel(235);
  assert.equal(lvl.level, 3);
  assert.equal(lvl.inLevelXp, 35);
});

test('daily quests, gem shop, leagues, badges, and group score codes work end-to-end', () => {
  const day = new Date('2026-12-05T12:00:00');
  let stats = makeBaseStats(day);

  stats = advanceQuestProgress(stats, 'match_pairs', 12, 'increment', day);
  stats = advanceQuestProgress(stats, 'combo_streak', 5, 'max', day);

  const matchQuest = stats.dailyQuests.find((q) => q.kind === 'match_pairs');
  assert.ok(matchQuest);
  assert.equal(matchQuest.progress, 12);

  stats = claimQuestReward(stats, matchQuest.id, day);
  assert.equal(stats.xp, 35);
  assert.equal(stats.gems, 30 + 25);

  const shop = buyStreakFreeze(stats);
  assert.equal(shop.ok, true);
  assert.equal(shop.stats.gems, 55 - STREAK_FREEZE_COST);
  assert.equal(shop.stats.streakFreezes, 2);

  stats = {
    ...shop.stats,
    bestMatchCombo: 5,
    totalMatchesCompleted: 1,
    dailyStreak: 3,
  };
  const badgeRes = evaluateUnlockedBadges(stats, []);
  assert.ok(badgeRes.nextBadges.includes('first_match'));
  assert.ok(badgeRes.nextBadges.includes('combo_5'));
  assert.ok(badgeRes.nextBadges.includes('streak_3'));

  assert.equal(getLeagueInfo(0).name, 'Bronze');
  assert.equal(getLeagueInfo(400).name, 'Gold');
  assert.equal(getLeagueInfo(1300).name, 'Diamond');

  const scoreCode = encodeGroupScoreCode(stats);
  assert.ok(scoreCode.startsWith('FC-STAT:'));
  const decodedPeer = decodeGroupScoreCode(scoreCode);
  assert.equal(decodedPeer.name, 'Ermek');
  assert.equal(decodedPeer.weeklyXp, 35);
  assert.equal(decodedPeer.bestCombo, 5);
});

test('match combo multipliers, finish bonuses, and card mastery updates', () => {
  assert.equal(getComboMultiplier(1), 1);
  assert.equal(getComboMultiplier(2), 1.5);
  assert.equal(getComboMultiplier(3), 2);
  assert.equal(getComboMultiplier(5), 3);

  assert.equal(calculateMatchPairPoints(1), 15);
  assert.equal(calculateMatchPairPoints(3), 30);
  assert.equal(calculateMatchPairPoints(5), 45);

  const perfectBonus = calculateMatchFinishBonus({
    matchedCount: 6,
    totalCount: 6,
    mistakes: 0,
    timeLeft: 40,
  });
  assert.equal(perfectBonus.speedBonus, 60);
  assert.equal(perfectBonus.perfectBonus, 35);
  assert.equal(perfectBonus.totalBonus, 95);

  const card: Card = {
    id: '1',
    deckId: 'd1',
    term: 'Test',
    translation: 'Тест',
    dueAt: 0,
    interval: 0,
    streak: 0,
    mastery: 0,
    lapses: 0,
  };
  const boosted = boostCardFromGame(card, false, 1000);
  assert.equal(boosted.lapses, 1);

  const scheduled = scheduleCard(card, true, 1000);
  assert.equal(scheduled.interval, 1);
  assert.equal(scheduled.mastery, 25);
});

test('deckShare roundtrips UTF-8 Russian and Kazakh decks cleanly', () => {
  const deck: Deck = {
    id: 'k1',
    title: 'Business Kazakh',
    language: 'Kazakh',
    color: '#E17C51',
    createdAt: 'today',
  };
  const cards: Card[] = [
    {
      id: 'c1',
      deckId: 'k1',
      term: 'Negotiation',
      translation: 'Келіссөз',
      dueAt: 0,
      interval: 0,
      streak: 0,
      mastery: 0,
    },
    {
      id: 'c2',
      deckId: 'k1',
      term: 'Hemostasis',
      translation: 'Гемостаз',
      dueAt: 0,
      interval: 0,
      streak: 0,
      mastery: 0,
    },
  ];

  const code = encodeDeckShareCode(deck, cards);
  assert.ok(code.startsWith('FC1:'));

  const decoded = decodeDeckShareCode(code);
  assert.equal(decoded.title, 'Business Kazakh');
  assert.equal(decoded.language, 'Kazakh');
  assert.equal(decoded.cards.length, 2);
  assert.equal(decoded.cards[0].translation, 'Келіссөз');

  const materialized = materializeSharedDeck(decoded, 2);
  assert.equal(materialized.deck.title, 'Business Kazakh');
  assert.equal(materialized.cards.length, 2);

  assert.throws(() => decodeDeckShareCode('FC1:invalid_base64!!!'));
});

test('buildReportFromText handles 3-column eng - spell - kz formats', () => {
  const inline = buildReportFromText(
    [
      'resilience - [rɪˈzɪlɪəns] - төзімділік',
      'achieve — ачив — қол жеткізу',
      'Negotiation  /nɪˌɡəʊʃiˈeɪʃn/  Келіссөз',
    ].join('\n'),
    [],
    'text'
  );

  assert.equal(inline.candidates.length, 3);
  assert.equal(inline.candidates[0].term, 'resilience');
  assert.equal(inline.candidates[0].pronunciation, '[rɪˈzɪlɪəns]');
  assert.equal(inline.candidates[0].translation, 'төзімділік');

  assert.equal(inline.candidates[1].term, 'achieve');
  assert.equal(inline.candidates[1].pronunciation, 'ачив');
  assert.equal(inline.candidates[1].translation, 'қол жеткізу');

  assert.equal(inline.candidates[2].term, 'Negotiation');
  assert.equal(inline.candidates[2].pronunciation, '/nɪˌɡəʊʃiˈeɪʃn/');
  assert.equal(inline.candidates[2].translation, 'Келіссөз');

  const stacked = buildReportFromText(
    ['achieve', '[əˈtʃiːv]', 'қол жеткізу'].join('\n'),
    [],
    'ocr'
  );
  assert.equal(stacked.candidates.length, 1);
  assert.equal(stacked.candidates[0].term, 'achieve');
  assert.equal(stacked.candidates[0].pronunciation, '[əˈtʃiːv]');
  assert.equal(stacked.candidates[0].translation, 'қол жеткізу');
});

test('authCore registers and verifies user accounts cleanly', () => {
  const { users, user } = registerAccountInMemory([], {
    name: 'Ermek',
    email: 'Ermek@Example.com',
    password: 'secret',
  });
  assert.equal(user.email, 'ermek@example.com');
  assert.notEqual(user.passwordHash, 'secret');

  const signedIn = authenticateAccountInMemory(users, {
    email: 'ermek@example.com',
    password: 'secret',
  });
  assert.equal(signedIn.id, user.id);

  assert.throws(() =>
    registerAccountInMemory(users, {
      name: 'Dup',
      email: 'ermek@example.com',
      password: 'secret',
    })
  );
  assert.throws(() =>
    authenticateAccountInMemory(users, {
      email: 'ermek@example.com',
      password: 'wrong',
    })
  );
});

test('buildWeightedWeakQuiz prioritizes frequently missed cards across all decks', () => {
  const strongCard: Card = {
    id: 'strong',
    deckId: 'd1',
    term: 'Easy',
    translation: 'Оңай',
    dueAt: 0,
    interval: 8,
    streak: 5,
    mastery: 95,
    lapses: 0,
  };
  const weakCard: Card = {
    id: 'weak',
    deckId: 'd2',
    term: 'Resilience',
    translation: 'Төзімділік',
    dueAt: 0,
    interval: 0,
    streak: 0,
    mastery: 10,
    lapses: 7,
  };

  assert.ok(cardFailureWeight(weakCard) > cardFailureWeight(strongCard) * 20);

  let weakFirstCount = 0;
  for (let i = 0; i < 40; i += 1) {
    const quiz = buildWeightedWeakQuiz([strongCard, weakCard], 1);
    if (quiz[0]?.id === 'weak') weakFirstCount += 1;
  }
  assert.ok(weakFirstCount >= 32, `Expected weak card most of the time, got ${weakFirstCount}/40`);

  const strip = getRecentWeekStrip('2026-12-07', 3, new Date('2026-12-07T10:00:00'));
  assert.equal(strip.length, 7);
  assert.equal(strip.filter((d) => d.completed).length, 3);
  assert.equal(strip[6].isToday, true);
  assert.equal(strip[6].completed, true);
});

test('SM-2 scheduleCard grades, heatmap matrix, and session history work', () => {
  const baseCard: Card = {
    id: 's1',
    deckId: 'd1',
    term: 'Resilience',
    translation: 'Төзімділік',
    dueAt: 0,
    interval: 4,
    ease: 2.5,
    streak: 2,
    mastery: 50,
    lapses: 0,
  };

  assert.equal(nextIntervalDays(baseCard, 'hard'), 5);
  assert.equal(nextIntervalDays(baseCard, 'good'), 10);

  const hardCard = scheduleCard(baseCard, 'hard', 1000);
  assert.equal(hardCard.interval, 5);
  assert.equal(hardCard.ease, 2.4);

  const againCard = scheduleCard(baseCard, 'again', 1000);
  assert.equal(againCard.interval, 0);
  assert.equal(againCard.lapses, 1);

  const now = new Date('2026-12-07T12:00:00');
  let stats = makeBaseStats(now);
  stats = recordSessionActivity(
    stats,
    {
      mode: 'quiz',
      deckTitle: 'Medical',
      score: 9,
      accuracy: 90,
      cardsCount: 10,
      durationSec: 65,
      xpEarned: 118,
    },
    now
  );

  assert.equal(stats.totalCardsStudied, 10);
  assert.equal(stats.totalSessionsCompleted, 1);
  assert.equal(stats.bestQuizAccuracy, 90);
  assert.equal(formatStudyDuration(3665), '1h 01m');
  assert.equal(formatStudyDuration(79, 'ru'), '1м 19с');
  assert.equal(formatStudyDuration(45), '45s');

  const cols = buildHeatmapMatrix(stats.activityByDate, 12, now, stats.joinedAt);
  assert.equal(cols.length, 12);
  // Standard GitHub / Monkeytype rolling style: current week is the rightmost column, past weeks to the left.
  const todayCell = cols[cols.length - 1].days.find((d) => d.isToday);
  assert.ok(todayCell);
  assert.equal(todayCell.count, 10);
  assert.equal(todayCell.level, 2);
  assert.equal(todayCell.isFuture, false);
  // Days after today in the current week are marked as future.
  const futureCells = cols[cols.length - 1].days.filter((d) => d.isFuture);
  assert.equal(futureCells.length, 6); // 2026-12-07 is Monday, so Tue..Sun are future

  // Mid-session activity increments today's cell immediately.
  stats = incrementDailyActivity(stats, 3, now);
  const colsUpdated = buildHeatmapMatrix(stats.activityByDate, 12, now, stats.joinedAt);
  assert.equal(colsUpdated[colsUpdated.length - 1].days.find((d) => d.isToday)?.count, 13);

  // Veteran user with >11 weeks of history shifts to rolling 12-week window (today at col 11).
  const veteranCols = buildHeatmapMatrix(
    { ...stats.activityByDate, '2026-09-01': 5 },
    12,
    now,
    '2026-09-01'
  );
  assert.equal(veteranCols[11].days.find((d) => d.isToday)?.count, 13);
});

test('normalizePronunciationFields keeps Cyrillic for deck and IPA for Smart Review only', () => {
  assert.deepEqual(
    normalizePronunciationFields('ризи́лиэнс', '/rɪˈzɪlɪəns/'),
    { pronunciation: 'ризи́лиэнс', pronunciationIpa: '/rɪˈzɪlɪəns/' }
  );

  // Combined string splits cleanly so deck card receives Cyrillic only.
  assert.deepEqual(
    normalizePronunciationFields('/rɪˈzɪlɪəns/ (ризи́лиэнс)', undefined),
    { pronunciation: 'ризи́лиэнс', pronunciationIpa: '/rɪˈzɪlɪəns/' }
  );

  // Pure IPA stays in pronunciationIpa and never leaks into deck card pronunciation.
  assert.deepEqual(
    normalizePronunciationFields('[rɪˈzɪlɪəns]', undefined),
    { pronunciation: undefined, pronunciationIpa: '[rɪˈzɪlɪəns]' }
  );
});

test('shouldFallbackGeminiModel falls back on tier/quota errors but rejects invalid keys', () => {
  assert.equal(shouldFallbackGeminiModel(403, 'Billing required for model'), true);
  assert.equal(shouldFallbackGeminiModel(404, 'Model not found'), true);
  assert.equal(shouldFallbackGeminiModel(429, 'Quota exceeded'), true);
  assert.equal(shouldFallbackGeminiModel(503, 'Service unavailable'), true);
  assert.equal(shouldFallbackGeminiModel(400, 'Model not supported on free tier'), true);

  assert.equal(shouldFallbackGeminiModel(401, 'Unauthorized'), false);
  assert.equal(shouldFallbackGeminiModel(400, 'API key not valid. Please pass a valid API key.'), false);
});

test('compactMatchText condenses long definitions and respects explicit matchText', () => {
  assert.equal(
    compactMatchText({
      translation: 'Lists files and directories in long format, showing permissions, owner, group, size, and date.',
      matchText: 'Long list with permissions',
    }),
    'Long list with permissions'
  );

  const condensed = compactMatchText(
    {
      translation: 'Lists files and directories in long format, showing permissions, owner, group, size, and date.',
    },
    46
  );
  assert.ok(condensed.length <= 46, `Expected <= 46 chars, got ${condensed.length}`);
  assert.equal(condensed, 'Lists files and directories in long format');
});

test('buildSmartQuizOptions avoids cross-language distractors and uses AI distractors first', () => {
  const cyberCards: Card[] = [
    {
      id: 'c1',
      deckId: 'cyber',
      term: 'ls -l',
      translation: 'Lists files and directories in long format with permissions.',
      dueAt: 0,
      interval: 0,
      streak: 0,
      mastery: 0,
    },
    {
      id: 'c2',
      deckId: 'cyber',
      term: 'chmod',
      translation: 'Changes file and directory access permissions in numeric mode.',
      dueAt: 0,
      interval: 0,
      streak: 0,
      mastery: 0,
    },
    {
      id: 'c3',
      deckId: 'cyber',
      term: 'pwd',
      translation: 'Prints the full path of your current working directory.',
      dueAt: 0,
      interval: 0,
      streak: 0,
      mastery: 0,
    },
    {
      id: 'c4',
      deckId: 'cyber',
      term: 'sudo -i',
      translation: 'Switches the current terminal session to the root account.',
      dueAt: 0,
      interval: 0,
      streak: 0,
      mastery: 0,
    },
  ];
  const russianCards: Card[] = [
    {
      id: 'r1',
      deckId: 'ru',
      term: 'file',
      translation: 'Файл',
      dueAt: 0,
      interval: 0,
      streak: 0,
      mastery: 0,
    },
    {
      id: 'r2',
      deckId: 'ru',
      term: 'table',
      translation: 'Стол',
      dueAt: 0,
      interval: 0,
      streak: 0,
      mastery: 0,
    },
  ];

  const opts = buildSmartQuizOptions(cyberCards[0], [...cyberCards, ...russianCards], () => 0.42);
  assert.equal(opts.length, 4);
  assert.ok(opts.includes(cyberCards[0].translation));
  assert.equal(opts.includes('Файл'), false);
  assert.equal(opts.includes('Стол'), false);

  const aiCard: Card = {
    ...cyberCards[0],
    quizDistractors: ['Wrong A', 'Wrong B', 'Wrong C'],
  };
  const aiOpts = buildSmartQuizOptions(aiCard, [...cyberCards, ...russianCards], () => 0.5);
  assert.equal(aiOpts.length, 4);
  assert.ok(aiOpts.includes('Wrong A'));
  assert.ok(aiOpts.includes('Wrong B'));
  assert.ok(aiOpts.includes('Wrong C'));
});

test('buildYearCalendarHeatmap and buildMonthCalendarGrid use calendar-date logic', () => {
  const now = new Date('2026-12-22T12:00:00');
  const activity = {
    '2026-01-01': 5,
    '2026-12-22': 14,
  };
  const yr = buildYearCalendarHeatmap(activity, 2026, now);
  // Jan 1 is always row 0, col 0 (no second-line weekday offset)
  assert.equal(yr.columns[0].days[0].key, '2026-01-01');
  assert.equal(yr.columns[0].days[0].count, 5);
  assert.equal(yr.columns[0].monthLabel, 'jan');
  const totalYearDays = yr.columns.reduce((sum, col) => sum + col.days.length, 0);
  assert.equal(totalYearDays, 365);
  assert.equal(yr.totalCount, 19);
  assert.equal(yr.activeDays, 2);

  const dec = buildMonthCalendarGrid(activity, 2026, 11, now);
  assert.equal(dec.days.length, 31);
  assert.equal(dec.days[21].dayNumber, 22);
  assert.equal(dec.days[21].isToday, true);
  assert.equal(dec.days[21].count, 14);
  assert.equal(dec.totalCount, 14);
});

test('multi-source URL/YouTube/file detectors identify source kinds accurately', () => {
  assert.equal(extractYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeId('https://youtu.be/abc123XYZ'), 'abc123XYZ');
  assert.equal(extractYouTubeId('https://youtube.com/shorts/shortId99'), 'shortId99');
  assert.equal(extractYouTubeId('https://docs.docker.com/get-started/'), null);

  assert.equal(detectSourceKindFromUrl('https://youtu.be/abc123XYZ'), 'youtube');
  assert.equal(detectSourceKindFromUrl('https://developer.mozilla.org/en-US/'), 'url');

  assert.equal(detectSourceKindFromFile('Lecture_3.pdf', 'application/pdf'), 'pdf');
  assert.equal(detectSourceKindFromFile('Notes.docx'), 'docx');
  assert.equal(detectSourceKindFromFile('glossary.md', 'text/markdown'), 'file');
  assert.equal(detectSourceKindFromFile('vocab.jpg', 'image/jpeg'), 'photo');
});

test('terminology EN/RU/KZ definition switcher and context hints work', () => {
  const termCard: Card = {
    id: 't1',
    deckId: 'd1',
    term: 'sudo su',
    translation: 'Switches the current terminal session to the root superuser account.',
    translationRu: 'Переключает текущую сессию терминала на суперпользователя root.',
    translationKz: 'Ағымдағы терминал сессиясын root суперпайдаланушысына ауыстырады.',
    matchText: 'Switch to root shell',
    context: 'Run sudo su when you need full administrative access in Linux.',
    dueAt: 0,
    interval: 0,
    streak: 0,
    mastery: 0,
  };

  assert.equal(resolveCardDefinition(termCard, 'en').activeLang, 'en');
  assert.equal(resolveCardDefinition(termCard, 'ru').text, termCard.translationRu);
  assert.equal(resolveCardDefinition(termCard, 'kz').text, termCard.translationKz);

  assert.equal(nextDefinitionLang('en', termCard), 'ru');
  assert.equal(nextDefinitionLang('ru', termCard), 'kz');
  assert.equal(nextDefinitionLang('kz', termCard), 'en');

  const enOnlyCard: Pick<Card, 'translation' | 'translationRu' | 'translationKz'> = {
    translation: 'English only definition',
  };
  assert.equal(resolveCardDefinition(enOnlyCard, 'ru').activeLang, 'en');
  assert.equal(nextDefinitionLang('en', enOnlyCard), 'en');

  const hint = buildHintFromContext(termCard.term, termCard.context, termCard.matchText);
  assert.ok(hint);
  assert.equal(hint.includes('sudo su'), false);
  assert.ok(hint.includes('___'));
});
