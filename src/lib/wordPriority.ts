import { isStopWord } from '@/lib/languageDetector';
import { normalizeTerm, splitIntoParagraphs, tokenizeParagraph } from '@/lib/tokenizer';
import type { DueReviewCard, VocabMapEntry, VocabStatus } from '@/types/domain';

export type WordPriorityTier = 'high' | 'medium' | 'low';

export interface RankedWord {
  normalizedTerm: string;
  displayTerm: string;
  frequency: number;
  score: number;
  tier: WordPriorityTier;
  status: VocabStatus;
  breakdown: {
    frequencyScore: number;
    statusScore: number;
    contentScore: number;
    srsRiskScore: number;
  };
}

export interface RankWordsInput {
  body: string;
  languageCode: string;
  vocabMap?: Record<string, VocabMapEntry>;
  limit?: number;
}

export interface ScoreWordInput {
  frequency: number;
  status: VocabStatus;
  word: string;
  languageCode?: string;
  easeFactor?: number;
  intervalDays?: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const HIGH_TIER_MIN = 65;
const MEDIUM_TIER_MIN = 40;

export function getPriorityTier(score: number): WordPriorityTier {
  if (score >= HIGH_TIER_MIN) return 'high';
  if (score >= MEDIUM_TIER_MIN) return 'medium';
  return 'low';
}

export function scoreWord(input: ScoreWordInput): {
  score: number;
  tier: WordPriorityTier;
  breakdown: RankedWord['breakdown'];
} {
  const frequency = Math.max(1, Math.floor(input.frequency || 1));
  const normalized = input.word.normalize('NFC').toLowerCase();
  const isLatin = /^[\p{Script=Latin}]+$/u.test(normalized);

  // Frequency: 1 -> 15, 2 -> 24, 4 -> 35, 7+ -> 45
  const frequencyScore = Math.min(45, Math.round(15 * Math.log2(frequency + 1)));

  // Learning status: unknown/new words are prime targets; known words are deprioritized
  const statusScore =
    input.status === 'new' ? 35 : input.status === 'learning' ? 30 : 5;

  // Content: penalize stop words and tiny Latin tokens, reward longer content words
  let contentScore: number;
  if (isStopWord(normalized, input.languageCode)) {
    contentScore = -25;
  } else if (isLatin) {
    const len = normalized.length;
    contentScore = len <= 2 ? -15 : len <= 5 ? 0 : len <= 8 ? 8 : 15;
  } else {
    contentScore = normalized.length >= 3 ? 8 : 0;
  }

  // SRS risk: fragile learning cards that need attention soon
  const fragile =
    input.status === 'learning' &&
    ((input.easeFactor !== undefined && input.easeFactor < 2.2) ||
      (input.intervalDays !== undefined && input.intervalDays <= 1));
  const srsRiskScore = fragile ? 10 : 0;

  const raw = frequencyScore + statusScore + contentScore + srsRiskScore;
  const score = Math.max(0, Math.min(100, raw));

  return {
    score,
    tier: getPriorityTier(score),
    breakdown: { frequencyScore, statusScore, contentScore, srsRiskScore },
  };
}

export function rankWordsInText(input: RankWordsInput): RankedWord[] {
  const { body, languageCode, vocabMap = {}, limit = 8 } = input;
  const trimmed = (body ?? '').trim();
  if (!trimmed) return [];

  interface Bucket {
    normalizedTerm: string;
    displayTerm: string;
    frequency: number;
  }
  const buckets = new Map<string, Bucket>();

  for (const paragraph of splitIntoParagraphs(trimmed)) {
    for (const token of tokenizeParagraph(paragraph, languageCode)) {
      if (!token.isWord) continue;
      const normalized = normalizeTerm(token.normalized, languageCode);
      if (!normalized) continue;
      if (isStopWord(normalized, languageCode)) continue;
      if (/^[\p{Script=Latin}]+$/u.test(normalized) && normalized.length <= 1) continue;

      const existing = buckets.get(normalized);
      if (existing) {
        existing.frequency += 1;
      } else {
        buckets.set(normalized, {
          normalizedTerm: normalized,
          displayTerm: token.text.trim() || token.normalized,
          frequency: 1,
        });
      }
    }
  }

  const ranked: RankedWord[] = [];
  for (const bucket of buckets.values()) {
    const entry = vocabMap[bucket.normalizedTerm];
    const status: VocabStatus = entry?.status ?? 'new';
    const scored = scoreWord({
      frequency: bucket.frequency,
      status,
      word: bucket.normalizedTerm,
      languageCode,
      easeFactor: entry?.easeFactor,
      intervalDays: entry?.intervalDays,
    });
    ranked.push({
      normalizedTerm: bucket.normalizedTerm,
      displayTerm: entry?.displayTerm?.trim() || bucket.displayTerm,
      frequency: bucket.frequency,
      score: scored.score,
      tier: scored.tier,
      status,
      breakdown: scored.breakdown,
    });
  }

  ranked.sort(
    (a, b) =>
      b.score - a.score ||
      b.frequency - a.frequency ||
      a.displayTerm.localeCompare(b.displayTerm, languageCode)
  );

  return ranked.slice(0, Math.max(1, limit));
}

/* -------------------------------------------------------------------------- */
/* SRS due-card ordering by SM-2 priority                                      */
/* -------------------------------------------------------------------------- */

export function computeDueCardPriorityScore(card: DueReviewCard, now = new Date()): number {
  const dueMs = Date.parse(card.nextReviewAt);
  const overdueDays = Number.isFinite(dueMs)
    ? Math.max(0, (now.getTime() - dueMs) / MS_PER_DAY)
    : 0;

  let score = 40; // base for a learning card
  if (card.easeFactor < 2.2 || card.intervalDays <= 1) score += 10;
  score += Math.min(25, Math.round(overdueDays * 2));
  if (card.repetitions === 0) score += 5;
  return score;
}

export function sortDueCardsByPriority(
  cards: DueReviewCard[],
  now = new Date()
): DueReviewCard[] {
  return [...cards].sort((a, b) => {
    const diff = computeDueCardPriorityScore(b, now) - computeDueCardPriorityScore(a, now);
    if (diff !== 0) return diff;
    return Date.parse(a.nextReviewAt) - Date.parse(b.nextReviewAt);
  });
}
