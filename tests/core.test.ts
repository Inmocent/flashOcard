import assert from 'node:assert/strict';
import test from 'node:test';
import { Card, Deck, ProfileStats } from '../src/types';
import {
  decodeDeckShareCode,
  encodeDeckShareCode,
  materializeSharedDeck,
} from '../src/utils/deckShare';
import {
  advanceQuestProgress,
  awardXp,
  boostCardFromGame,
  buyStreakFreeze,
  calculateLevel,
  calculateMatchFinishBonus,
  calculateMatchPairPoints,
  claimQuestReward,
  createDailyQuests,
  decodeGroupScoreCode,
  encodeGroupScoreCode,
  evaluateUnlockedBadges,
  getComboMultiplier,
  getDateKey,
  getLeagueInfo,
  getWeekKey,
  scheduleCard,
  STREAK_FREEZE_COST,
  syncDailyStats,
} from '../src/utils/gamification';
import { buildReportFromText } from '../src/utils/reportParser';

function makeBaseStats(date = new Date('2026-12-01T10:00:00')): ProfileStats {
  const key = getDateKey(date);
  return {
    displayName: 'Ermek',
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
    totalMatchesCompleted: 0,
    totalScansCompleted: 0,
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
