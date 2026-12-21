import { describe, expect, it } from 'vitest';
import {
  computeDueCardPriorityScore,
  getPriorityTier,
  rankWordsInText,
  scoreWord,
  sortDueCardsByPriority,
} from '@/lib/wordPriority';
import type { DueReviewCard, VocabMapEntry } from '@/types/domain';

function makeCard(overrides: Partial<DueReviewCard>): DueReviewCard {
  return {
    userVocabularyId: 'uv-1',
    vocabularyTermId: 't-1',
    languageId: 1,
    languageCode: 'en',
    isRtl: false,
    displayTerm: 'commute',
    normalizedTerm: 'commute',
    phonetic: null,
    partOfSpeech: null,
    translation: 'trayecto',
    explanation: null,
    example: null,
    customNote: null,
    status: 'learning',
    easeFactor: 2.5,
    intervalDays: 6,
    repetitions: 2,
    nextReviewAt: '2026-12-21T00:00:00.000Z',
    ...overrides,
  };
}

describe('Word priority scoring', () => {
  it('assigns high tier to frequent, unknown, long content words', () => {
    const result = scoreWord({
      frequency: 6,
      status: 'new',
      word: 'extraordinary',
      languageCode: 'en',
    });
    expect(result.score).toBeGreaterThanOrEqual(65);
    expect(result.tier).toBe('high');
    expect(result.breakdown.frequencyScore).toBeLessThanOrEqual(45);
    expect(result.breakdown.statusScore).toBeLessThanOrEqual(35);
  });

  it('penalizes stop words and keeps them below the low threshold', () => {
    const result = scoreWord({
      frequency: 2,
      status: 'new',
      word: 'the',
      languageCode: 'en',
    });
    expect(result.breakdown.contentScore).toBe(-25);
    expect(result.tier).toBe('low');
    expect(result.score).toBeLessThan(40);
  });

  it('adds SRS risk bonus for fragile learning cards and deprioritizes known words', () => {
    const fragile = scoreWord({
      frequency: 2,
      status: 'learning',
      word: 'ritual',
      languageCode: 'en',
      easeFactor: 1.9,
      intervalDays: 1,
    });
    const stable = scoreWord({
      frequency: 2,
      status: 'learning',
      word: 'ritual',
      languageCode: 'en',
      easeFactor: 2.6,
      intervalDays: 12,
    });
    const known = scoreWord({
      frequency: 2,
      status: 'known',
      word: 'ritual',
      languageCode: 'en',
      easeFactor: 2.6,
      intervalDays: 12,
    });

    expect(fragile.breakdown.srsRiskScore).toBe(10);
    expect(stable.breakdown.srsRiskScore).toBe(0);
    expect(fragile.score - stable.score).toBe(10);
    expect(known.score).toBeLessThan(stable.score);
    expect(getPriorityTier(65)).toBe('high');
    expect(getPriorityTier(64)).toBe('medium');
    expect(getPriorityTier(40)).toBe('medium');
    expect(getPriorityTier(39)).toBe('low');
  });
});

describe('rankWordsInText', () => {
  const vocabMap: Record<string, VocabMapEntry> = {
    garden: {
      userVocabularyId: 'uv-garden',
      vocabularyTermId: 't-garden',
      normalizedTerm: 'garden',
      displayTerm: 'garden',
      status: 'learning',
      customNote: null,
      translation: 'jardín',
      phonetic: null,
      partOfSpeech: null,
      explanation: null,
      example: null,
      source: 'manual',
      easeFactor: 1.8,
      intervalDays: 1,
    },
  };

  it('excludes stop words, counts frequency, and ranks the top keywords', () => {
    const body =
      'The luminous garden glows in the morning.\n\nThe luminous garden breathes calm, and the luminous garden sings.';
    const ranked = rankWordsInText({
      body,
      languageCode: 'en',
      vocabMap,
      limit: 8,
    });

    const terms = ranked.map((word) => word.normalizedTerm);
    expect(terms).not.toContain('the');
    expect(terms).toContain('luminous');
    expect(terms).toContain('garden');

    const luminous = ranked.find((word) => word.normalizedTerm === 'luminous');
    const garden = ranked.find((word) => word.normalizedTerm === 'garden');
    expect(luminous?.frequency).toBe(3);
    expect(garden?.frequency).toBe(3);
    expect(garden?.status).toBe('learning');
    // garden is a fragile learning card -> gets the +10 SRS risk bonus
    expect(garden?.breakdown.srsRiskScore).toBe(10);
    expect(garden?.score).toBeGreaterThan(luminous?.score ?? 0);
    expect(ranked[0].normalizedTerm).toBe('garden');
  });

  it('respects the limit and handles empty input', () => {
    const ranked = rankWordsInText({
      body: 'Alpha beta gamma delta epsilon zeta eta theta iota kappa.',
      languageCode: 'en',
      limit: 3,
    });
    expect(ranked).toHaveLength(3);
    expect(rankWordsInText({ body: '   ', languageCode: 'en' })).toEqual([]);
  });

  it('ranks Japanese content words without removing particles', () => {
    const body = '東京の朝はとても静かです。東京の公園で本を読みます。';
    const ranked = rankWordsInText({ body, languageCode: 'ja', limit: 8 });
    const terms = ranked.map((word) => word.normalizedTerm);
    expect(terms).toContain('東京');
    expect(terms).not.toContain('の');
  });
});

describe('sortDueCardsByPriority (SM-2 ordering)', () => {
  const now = new Date('2026-12-21T12:00:00.000Z');

  it('orders fragile and overdue cards before comfortable ones', () => {
    const comfortable = makeCard({
      userVocabularyId: 'comfortable',
      easeFactor: 2.6,
      intervalDays: 10,
      repetitions: 3,
      nextReviewAt: '2026-12-21T10:00:00.000Z',
    });
    const fragile = makeCard({
      userVocabularyId: 'fragile',
      easeFactor: 1.8,
      intervalDays: 1,
      repetitions: 0,
      nextReviewAt: '2026-12-21T11:00:00.000Z',
    });
    const veryOverdue = makeCard({
      userVocabularyId: 'overdue',
      easeFactor: 2.5,
      intervalDays: 6,
      repetitions: 2,
      nextReviewAt: '2026-12-11T12:00:00.000Z',
    });

    const sorted = sortDueCardsByPriority([comfortable, fragile, veryOverdue], now);
    expect(sorted.map((card) => card.userVocabularyId)).toEqual([
      'overdue',
      'fragile',
      'comfortable',
    ]);

    expect(computeDueCardPriorityScore(fragile, now)).toBeGreaterThan(
      computeDueCardPriorityScore(comfortable, now)
    );
    // Does not mutate the input array
    expect([comfortable, fragile, veryOverdue][0].userVocabularyId).toBe('comfortable');
  });

  it('breaks priority ties by earliest next review time', () => {
    const a = makeCard({ userVocabularyId: 'a', nextReviewAt: '2026-12-21T09:00:00.000Z' });
    const b = makeCard({ userVocabularyId: 'b', nextReviewAt: '2026-12-21T08:00:00.000Z' });
    const sorted = sortDueCardsByPriority([a, b], now);
    expect(sorted.map((card) => card.userVocabularyId)).toEqual(['b', 'a']);
  });
});
