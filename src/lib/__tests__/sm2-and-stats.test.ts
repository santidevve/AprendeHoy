import { describe, expect, it } from 'vitest';
import { calculateNextReview, previewIntervals } from '@/lib/sm2';
import { computeDashboardStats } from '@/lib/stats';
import { serializeVocabularyExport } from '@/lib/exportVocab';
import type { DashboardRawData, ExportVocabRow } from '@/types/domain';

describe('SM-2 spaced repetition algorithm', () => {
  const fixedNow = new Date('2026-12-21T12:00:00.000Z');

  it('schedules 1 day on first Good (3) review and 6 days on second Good review', () => {
    const first = calculateNextReview({
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      quality: 3,
      now: fixedNow,
    });
    expect(first.isCorrect).toBe(true);
    expect(first.repetitions).toBe(1);
    expect(first.intervalDays).toBe(1);
    expect(first.easeFactor).toBe(2.5);

    const second = calculateNextReview({
      easeFactor: first.easeFactor,
      intervalDays: first.intervalDays,
      repetitions: first.repetitions,
      quality: 3,
      now: fixedNow,
    });
    expect(second.repetitions).toBe(2);
    expect(second.intervalDays).toBe(6);

    const third = calculateNextReview({
      easeFactor: second.easeFactor,
      intervalDays: second.intervalDays,
      repetitions: second.repetitions,
      quality: 3,
      now: fixedNow,
    });
    expect(third.repetitions).toBe(3);
    expect(third.intervalDays).toBe(15);
  });

  it('resets repetitions and keeps easeFactor >= 1.3 on Again (1)', () => {
    const lapse = calculateNextReview({
      easeFactor: 1.35,
      intervalDays: 12,
      repetitions: 4,
      quality: 1,
      now: fixedNow,
    });
    expect(lapse.isCorrect).toBe(false);
    expect(lapse.repetitions).toBe(0);
    expect(lapse.intervalDays).toBe(0);
    expect(lapse.easeFactor).toBe(1.3);
  });

  it('accelerates intervals on Easy (4) and generates UI previews', () => {
    const easy = calculateNextReview({
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      quality: 4,
      now: fixedNow,
    });
    expect(easy.intervalDays).toBe(4);
    expect(easy.easeFactor).toBeGreaterThan(2.5);

    const previews = previewIntervals({ easeFactor: 2.5, intervalDays: 3, repetitions: 2 });
    expect(previews[1]).toBe('<1d');
    expect(previews[4]).toMatch(/\d+d/);
  });
});

describe('Dashboard stats computation', () => {
  it('computes 7d series, retention rate, and cumulative known growth', () => {
    const raw: DashboardRawData = {
      range: '7d',
      todayIso: '2026-12-21',
      dailyGoalMinutes: 20,
      streakDays: 5,
      recentText: null,
      dailyLogs: [
        {
          id: 'l1',
          user_id: 'u1',
          language_id: 1,
          studied_on: '2026-12-21',
          reading_seconds: 900,
          review_seconds: 300,
          words_marked_known: 2,
          words_marked_learning: 3,
          reviews_completed: 4,
          reviews_correct: 3,
          created_at: '2026-12-21T10:00:00Z',
          updated_at: '2026-12-21T10:00:00Z',
        },
      ],
      reviewLogs: [
        { id: 'r1', user_id: 'u1', user_vocabulary_id: 'v1', quality: 3, previous_interval_days: 1, new_interval_days: 6, reviewed_at: '2026-12-21T10:00:00Z' },
        { id: 'r2', user_id: 'u1', user_vocabulary_id: 'v2', quality: 4, previous_interval_days: 1, new_interval_days: 7, reviewed_at: '2026-12-21T10:01:00Z' },
        { id: 'r3', user_id: 'u1', user_vocabulary_id: 'v3', quality: 1, previous_interval_days: 3, new_interval_days: 0, reviewed_at: '2026-12-21T10:02:00Z' },
        { id: 'r4', user_id: 'u1', user_vocabulary_id: 'v4', quality: 2, previous_interval_days: 1, new_interval_days: 3, reviewed_at: '2026-12-21T10:03:00Z' },
      ],
      userVocabulary: [
        {
          id: 'uv1',
          user_id: 'u1',
          vocabulary_term_id: 't1',
          status: 'known',
          custom_note: null,
          ease_factor: 2.5,
          interval_days: 15,
          repetitions: 3,
          next_review_at: '2027-01-05T00:00:00Z',
          learned_at: '2026-12-01T00:00:00Z',
          created_at: '2026-11-20T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
          term: {
            id: 't1',
            language_id: 1,
            normalized_term: 'habit',
            display_term: 'habit',
            target_lang_code: 'es',
            phonetic: null,
            part_of_speech: 'noun',
            cached_translation: 'hábito',
            cached_explanation: null,
            cached_example: null,
            source: 'freedict',
            created_at: '2026-11-20T00:00:00Z',
            updated_at: '2026-11-20T00:00:00Z',
          },
        },
        {
          id: 'uv2',
          user_id: 'u1',
          vocabulary_term_id: 't2',
          status: 'known',
          custom_note: null,
          ease_factor: 2.5,
          interval_days: 6,
          repetitions: 2,
          next_review_at: '2026-12-27T00:00:00Z',
          learned_at: '2026-12-20T00:00:00Z',
          created_at: '2026-12-18T00:00:00Z',
          updated_at: '2026-12-20T00:00:00Z',
          term: {
            id: 't2',
            language_id: 1,
            normalized_term: 'clarity',
            display_term: 'clarity',
            target_lang_code: 'es',
            phonetic: null,
            part_of_speech: 'noun',
            cached_translation: 'claridad',
            cached_explanation: null,
            cached_example: null,
            source: 'freedict',
            created_at: '2026-12-18T00:00:00Z',
            updated_at: '2026-12-18T00:00:00Z',
          },
        },
        {
          id: 'uv3',
          user_id: 'u1',
          vocabulary_term_id: 't3',
          status: 'learning',
          custom_note: null,
          ease_factor: 2.5,
          interval_days: 1,
          repetitions: 1,
          next_review_at: '2026-12-20T00:00:00Z',
          learned_at: null,
          created_at: '2026-12-19T00:00:00Z',
          updated_at: '2026-12-19T00:00:00Z',
          term: {
            id: 't3',
            language_id: 1,
            normalized_term: 'commute',
            display_term: 'commute',
            target_lang_code: 'es',
            phonetic: '/kəˈmjuːt/',
            part_of_speech: 'noun',
            cached_translation: 'trayecto diario',
            cached_explanation: null,
            cached_example: null,
            source: 'freedict',
            created_at: '2026-12-19T00:00:00Z',
            updated_at: '2026-12-19T00:00:00Z',
          },
        },
      ],
    };

    const stats = computeDashboardStats(raw);
    expect(stats.dailyMinutesSeries).toHaveLength(7);
    expect(stats.todayMinutes).toBe(20);
    expect(stats.knownTotal).toBe(2);
    expect(stats.knownDeltaInRange).toBe(1);
    expect(stats.learningTotal).toBe(1);
    expect(stats.dueTodayCount).toBe(1);
    expect(stats.retentionRate).toBe(75);
    expect(stats.learningNow).toHaveLength(1);
    expect(stats.cumulativeWordsSeries[6].totalKnown).toBe(2);
  });
});

describe('CSV and Anki TSV vocabulary exporter', () => {
  const sampleRows: ExportVocabRow[] = [
    {
      term: 'commute',
      translation: 'trayecto diario, viaje',
      phonetic: '/kəˈmjuːt/',
      partOfSpeech: 'noun',
      explanation: 'Regular journey',
      example: 'My commute is 30 min',
      customNote: '=CMD("danger")',
      status: 'learning',
      languageCode: 'en',
      repetitions: 2,
      intervalDays: 3,
      nextReviewAt: '2026-12-24T00:00:00Z',
    },
  ];

  it('produces valid CSV with formula injection neutralization', () => {
    const res = serializeVocabularyExport(sampleRows, 'csv');
    expect(res.filename).toMatch(/^vocaverso-vocabulario-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(res.content).toContain('"trayecto diario, viaje"');
    expect(res.content).toContain(`"'=CMD(""danger"")"`);
  });

  it('produces Anki-compatible TSV headers and tab-separated rows', () => {
    const res = serializeVocabularyExport(sampleRows, 'tsv');
    expect(res.filename).toMatch(/^vocaverso-anki-\d{4}-\d{2}-\d{2}\.tsv$/);
    expect(res.content).toContain('#separator:tab');
    expect(res.content).toContain('commute\ttrayecto diario, viaje (Regular journey)\t/kəˈmjuːt/');
  });
});
