/* Pagination and audio-sync helpers for the LingQ-style lesson reader. */

import type { SentenceTiming } from '@/lib/sentenceTimings';

export interface ParagraphLike {
  pIndex: number;
  raw: string;
  wordCount?: number;
}

export interface ReaderPage<T extends ParagraphLike> {
  pageIndex: number;
  paragraphs: T[];
  wordCount: number;
  startChar: number;
  endChar: number;
}

function estimateParagraphWords(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const spaced = trimmed.split(/\s+/).filter(Boolean);
  if (spaced.length > 1) return spaced.length;
  // CJK / no-space text approximation
  return Math.max(1, Math.round(trimmed.length / 2));
}

/**
 * Groups paragraphs into balanced pages (~wordsPerPage each) without splitting
 * words or losing original paragraph indices.
 */
export function paginateParagraphs<T extends ParagraphLike>(
  paragraphs: T[],
  wordsPerPage = 180
): ReaderPage<T>[] {
  if (paragraphs.length === 0) return [];
  const target = Math.max(40, wordsPerPage);

  const pages: ReaderPage<T>[] = [];
  let current: T[] = [];
  let currentWords = 0;
  let cursorChar = 0;
  let pageStartChar = 0;

  for (const para of paragraphs) {
    const wc = para.wordCount ?? estimateParagraphWords(para.raw);
    const paraLen = para.raw.length + 2; // account for "\n\n" separator

    if (current.length > 0 && currentWords + wc > target) {
      pages.push({
        pageIndex: pages.length,
        paragraphs: current,
        wordCount: currentWords,
        startChar: pageStartChar,
        endChar: cursorChar,
      });
      current = [];
      currentWords = 0;
      pageStartChar = cursorChar;
    }

    current.push(para);
    currentWords += wc;
    cursorChar += paraLen;
  }

  if (current.length > 0) {
    pages.push({
      pageIndex: pages.length,
      paragraphs: current,
      wordCount: currentWords,
      startChar: pageStartChar,
      endChar: cursorChar,
    });
  }

  return pages;
}

/**
 * Finds which page contains the sentence corresponding to currentMs so the
 * reader can auto-advance pages or jump back with "Ir al audio".
 */
export function findPageIndexForSentence<T extends ParagraphLike>(
  pages: ReaderPage<T>[],
  sentenceText: string | null | undefined
): number {
  if (pages.length === 0 || !sentenceText) return 0;
  const needle = sentenceText.trim().slice(0, 36).toLowerCase();
  if (!needle) return 0;

  for (const page of pages) {
    const joined = page.paragraphs.map((p) => p.raw).join(' ').toLowerCase();
    if (joined.includes(needle)) {
      return page.pageIndex;
    }
  }
  return 0;
}

export function findPageIndexForTime<T extends ParagraphLike>(
  pages: ReaderPage<T>[],
  timings: SentenceTiming[],
  currentMs: number
): number {
  if (pages.length <= 1 || timings.length === 0) return 0;
  const totalDuration = timings[timings.length - 1].endMs;
  if (totalDuration <= 0) return 0;

  // First try exact sentence text match for the active timing
  const active =
    timings.find((t) => currentMs >= t.startMs && currentMs < t.endMs) ??
    (currentMs >= totalDuration ? timings[timings.length - 1] : timings[0]);

  if (active?.text) {
    const needle = active.text.trim().slice(0, 36).toLowerCase();
    if (needle) {
      for (const page of pages) {
        const joined = page.paragraphs.map((p) => p.raw).join(' ').toLowerCase();
        if (joined.includes(needle)) {
          return page.pageIndex;
        }
      }
    }
  }

  // Fallback to proportional page mapping
  const ratio = Math.max(0, Math.min(0.9999, currentMs / totalDuration));
  return Math.floor(ratio * pages.length);
}

/**
 * Returns the exact start timestamp (ms) of the given page based on sentence timings,
 * falling back to proportional position if the page text doesn't match cleanly.
 */
export function findStartTimeMsForPage<T extends ParagraphLike>(
  pages: ReaderPage<T>[],
  pageIndex: number,
  timings: SentenceTiming[]
): number {
  if (pages.length === 0 || timings.length === 0 || pageIndex <= 0) return 0;
  const clamped = Math.min(pages.length - 1, Math.max(0, pageIndex));
  const page = pages[clamped];
  const joined = page.paragraphs.map((p) => p.raw).join(' ').toLowerCase();

  for (const t of timings) {
    const needle = t.text.trim().slice(0, 32).toLowerCase();
    if (needle && joined.includes(needle)) {
      return Math.max(0, t.startMs);
    }
  }

  const totalDuration = timings[timings.length - 1].endMs;
  if (totalDuration <= 0) return 0;
  return Math.round((clamped / pages.length) * totalDuration);
}

