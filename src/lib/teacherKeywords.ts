import type { VocabMapEntry } from '@/types/domain';

/**
 * Picks the learner's "learning" words as Teacher practice keywords,
 * prioritizing fragile SM-2 cards (low ease factor or short interval).
 */
export function selectLearningKeywords(
  vocabMap: Record<string, VocabMapEntry>,
  limit = 8
): string[] {
  return Object.values(vocabMap)
    .filter((entry) => entry.status === 'learning' && entry.displayTerm.trim().length > 0)
    .sort((a, b) => {
      const riskA = (a.easeFactor ?? 2.5) < 2.2 || (a.intervalDays ?? 99) <= 1 ? 0 : 1;
      const riskB = (b.easeFactor ?? 2.5) < 2.2 || (b.intervalDays ?? 99) <= 1 ? 0 : 1;
      if (riskA !== riskB) return riskA - riskB;
      return (a.easeFactor ?? 2.5) - (b.easeFactor ?? 2.5);
    })
    .slice(0, Math.max(1, limit))
    .map((entry) => entry.displayTerm.trim());
}
