import type { Sm2Quality } from '@/types/database';

export interface Sm2Input {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  quality: Sm2Quality; // 1 = Otra vez, 2 = Difícil, 3 = Bien, 4 = Fácil
  now?: Date;
}

export interface Sm2Output {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: string;
  isCorrect: boolean;
}

const MIN_EASE_FACTOR = 1.3;
const DEFAULT_EASE_FACTOR = 2.5;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Maps UI 1..4 buttons to classic SuperMemo SM-2 0..5 quality scores:
 * 1 (Otra vez) -> 0 (lapse)
 * 2 (Difícil)  -> 3 (hard pass)
 * 3 (Bien)     -> 4 (good pass)
 * 4 (Fácil)    -> 5 (easy pass)
 */
export function mapUiQualityToSm2Score(quality: Sm2Quality): number {
  switch (quality) {
    case 1:
      return 0;
    case 2:
      return 3;
    case 3:
      return 4;
    case 4:
      return 5;
  }
}

export function calculateNextReview(input: Sm2Input): Sm2Output {
  const now = input.now ?? new Date();
  const baseEase = Number.isFinite(input.easeFactor)
    ? Math.max(MIN_EASE_FACTOR, input.easeFactor)
    : DEFAULT_EASE_FACTOR;
  const prevInterval = Math.max(0, Math.floor(input.intervalDays || 0));
  const prevReps = Math.max(0, Math.floor(input.repetitions || 0));

  const q = mapUiQualityToSm2Score(input.quality);
  const isCorrect = input.quality >= 2;

  // Classic SM-2 ease factor update: EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
  const rawEase = baseEase + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  const easeFactor = Number(Math.max(MIN_EASE_FACTOR, rawEase).toFixed(2));

  let repetitions: number;
  let intervalDays: number;

  if (!isCorrect) {
    // Lapse: reset repetitions and schedule for immediate/next-day review
    repetitions = 0;
    intervalDays = 0;
  } else {
    repetitions = prevReps + 1;
    if (repetitions === 1) {
      intervalDays = input.quality === 4 ? 4 : 1;
    } else if (repetitions === 2) {
      intervalDays = input.quality === 2 ? 3 : input.quality === 4 ? 7 : 6;
    } else {
      const effectiveInterval = Math.max(1, prevInterval);
      if (input.quality === 2) {
        intervalDays = Math.max(effectiveInterval + 1, Math.round(effectiveInterval * 1.2));
      } else if (input.quality === 4) {
        intervalDays = Math.max(
          effectiveInterval + 2,
          Math.round(effectiveInterval * easeFactor * 1.3)
        );
      } else {
        intervalDays = Math.max(effectiveInterval + 1, Math.round(effectiveInterval * easeFactor));
      }
    }
  }

  // Lapse schedules 10 minutes later so the learner can revisit today; otherwise N days ahead
  const nextTimestamp =
    intervalDays === 0
      ? now.getTime() + 10 * 60 * 1000
      : now.getTime() + intervalDays * MS_PER_DAY;

  return {
    easeFactor,
    intervalDays,
    repetitions,
    nextReviewAt: new Date(nextTimestamp).toISOString(),
    isCorrect,
  };
}

export function formatIntervalLabel(intervalDays: number): string {
  if (intervalDays <= 0) return '<1d';
  if (intervalDays === 1) return '1d';
  if (intervalDays < 30) return `${intervalDays}d`;
  const months = Math.round(intervalDays / 30);
  return `${months}m`;
}

export function previewIntervals(state: {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
}): Record<Sm2Quality, string> {
  const now = new Date();
  return {
    1: formatIntervalLabel(calculateNextReview({ ...state, quality: 1, now }).intervalDays),
    2: formatIntervalLabel(calculateNextReview({ ...state, quality: 2, now }).intervalDays),
    3: formatIntervalLabel(calculateNextReview({ ...state, quality: 3, now }).intervalDays),
    4: formatIntervalLabel(calculateNextReview({ ...state, quality: 4, now }).intervalDays),
  };
}
