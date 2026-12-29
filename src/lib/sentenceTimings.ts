/* Sentence boundary timing utilities for exact Sentence Mode audio sync. */

export interface SentenceTiming {
  index: number;
  text: string;
  startMs: number;
  endMs: number;
}

const TICKS_PER_MS = 10_000;

/**
 * Splits text into clean, ordered sentences matching both Latin and CJK/Arabic punctuation.
 */
export function splitIntoSentences(text: string): string[] {
  const cleaned = text.replace(/\r\n?/g, '\n').trim();
  if (!cleaned) return [];

  const result: string[] = [];
  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  for (const para of paragraphs) {
    const parts = para
      .split(/(?<=[.!?。！？؟])\s+/u)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      result.push(...parts);
    } else {
      result.push(para);
    }
  }
  return result;
}

/**
 * Converts a raw msedge-tts Metadata boundary item (100ns ticks) to milliseconds.
 */
export function ticksToMs(ticks: number): number {
  if (!Number.isFinite(ticks) || ticks < 0) return 0;
  return Math.round(ticks / TICKS_PER_MS);
}

/**
 * Parses raw msedge-tts metadata JSON chunks (sentenceBoundaryEnabled: true) into
 * ordered SentenceTiming entries relative to a single chunk.
 */
export function parseEdgeMetadataChunks(
  rawChunks: string[],
  offsetMs = 0
): SentenceTiming[] {
  const timings: SentenceTiming[] = [];
  const combined = rawChunks.join('');
  if (!combined.trim()) return timings;

  const tryExtract = (obj: unknown) => {
    if (!obj || typeof obj !== 'object') return;
    const record = obj as {
      Metadata?: Array<{
        Type?: string;
        Data?: {
          Offset?: number;
          Duration?: number;
          text?: { Text?: string };
        };
      }>;
    };
    const items = Array.isArray(record.Metadata) ? record.Metadata : [];
    for (const item of items) {
      if (item.Type !== 'SentenceBoundary') continue;
      const text = item.Data?.text?.Text?.trim();
      if (!text) continue;
      const startMs = offsetMs + ticksToMs(item.Data?.Offset ?? 0);
      const durationMs = Math.max(100, ticksToMs(item.Data?.Duration ?? 0));
      timings.push({
        index: timings.length,
        text,
        startMs,
        endMs: startMs + durationMs,
      });
    }
  };

  // msedge-tts can emit concatenated JSON objects across metadata chunks
  for (const chunk of rawChunks) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    try {
      tryExtract(JSON.parse(trimmed));
      continue;
    } catch {
      // Fall through to whole-stream brace parsing
    }
  }

  if (timings.length === 0) {
    try {
      tryExtract(JSON.parse(combined));
    } catch {
      // Ignore unparseable metadata gracefully
    }
  }

  return timings;
}

/**
 * Proportional fallback when a legacy MP3 has no exact sentence boundary metadata.
 */
export function estimateSentenceTimings(
  text: string,
  durationSeconds: number
): SentenceTiming[] {
  const sentences = splitIntoSentences(text);
  if (sentences.length === 0 || durationSeconds <= 0) return [];

  const totalMs = Math.max(1000, Math.round(durationSeconds * 1000));
  const weights = sentences.map((s) => Math.max(4, s.length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let cursorMs = 0;
  return sentences.map((sentence, idx) => {
    const sliceMs =
      idx === sentences.length - 1
        ? Math.max(100, totalMs - cursorMs)
        : Math.max(100, Math.round((weights[idx] / totalWeight) * totalMs));
    const entry: SentenceTiming = {
      index: idx,
      text: sentence,
      startMs: cursorMs,
      endMs: Math.min(totalMs, cursorMs + sliceMs),
    };
    cursorMs = entry.endMs;
    return entry;
  });
}

/**
 * Binary search returning the active sentence index for a given playback time (ms).
 * Returns -1 when timings is empty or playback is before the first sentence.
 */
export function findActiveSentenceIndex(
  timings: SentenceTiming[],
  currentMs: number
): number {
  if (timings.length === 0) return -1;
  if (currentMs < timings[0].startMs) return 0;
  const last = timings[timings.length - 1];
  if (currentMs >= last.endMs) return timings.length - 1;

  let lo = 0;
  let hi = timings.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const item = timings[mid];
    if (currentMs >= item.startMs && currentMs < item.endMs) {
      return mid;
    }
    if (currentMs < item.startMs) {
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return Math.max(0, Math.min(timings.length - 1, lo - 1));
}

export interface WordTiming {
  index: number;
  text: string;
  startMs: number;
  endMs: number;
}

/**
 * Parses raw msedge-tts metadata JSON chunks (wordBoundaryEnabled: true) into
 * ordered WordTiming entries relative to a single chunk.
 */
export function parseEdgeWordMetadataChunks(
  rawChunks: string[],
  offsetMs = 0
): WordTiming[] {
  const timings: WordTiming[] = [];
  const combined = rawChunks.join('');
  if (!combined.trim()) return timings;

  const tryExtract = (obj: unknown) => {
    if (!obj || typeof obj !== 'object') return;
    const record = obj as {
      Metadata?: Array<{
        Type?: string;
        Data?: {
          Offset?: number;
          Duration?: number;
          text?: { Text?: string };
        };
      }>;
    };
    const items = Array.isArray(record.Metadata) ? record.Metadata : [];
    for (const item of items) {
      if (item.Type !== 'WordBoundary') continue;
      const text = item.Data?.text?.Text?.trim();
      if (!text) continue;
      const startMs = offsetMs + ticksToMs(item.Data?.Offset ?? 0);
      const durationMs = Math.max(40, ticksToMs(item.Data?.Duration ?? 0));
      timings.push({
        index: timings.length,
        text,
        startMs,
        endMs: startMs + durationMs,
      });
    }
  };

  for (const chunk of rawChunks) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    try {
      tryExtract(JSON.parse(trimmed));
      continue;
    } catch {
      // Fall through to whole-stream parse
    }
  }

  if (timings.length === 0) {
    try {
      tryExtract(JSON.parse(combined));
    } catch {
      // Ignore unparseable metadata gracefully
    }
  }

  return timings;
}

/**
 * Proportional word timing fallback derived from sentence timings when legacy
 * cached audio does not yet contain exact WordBoundary metadata.
 */
export function estimateWordTimings(
  sentenceTimings: SentenceTiming[]
): WordTiming[] {
  if (sentenceTimings.length === 0) return [];
  const result: WordTiming[] = [];

  for (const sentence of sentenceTimings) {
    const words = sentence.text
      .split(/[\s\u3000]+/u)
      .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
      .filter(Boolean);
    if (words.length === 0) continue;

    const spanMs = Math.max(100, sentence.endMs - sentence.startMs);
    const weights = words.map((w) => Math.max(2, w.length));
    const totalWeight = weights.reduce((a, b) => a + b, 0);

    let cursorMs = sentence.startMs;
    words.forEach((word, idx) => {
      const sliceMs =
        idx === words.length - 1
          ? Math.max(40, sentence.endMs - cursorMs)
          : Math.max(40, Math.round((weights[idx] / totalWeight) * spanMs));
      const endMs = Math.min(sentence.endMs, cursorMs + sliceMs);
      result.push({
        index: result.length,
        text: word,
        startMs: cursorMs,
        endMs: Math.max(cursorMs + 40, endMs),
      });
      cursorMs = endMs;
    });
  }

  return result;
}

/**
 * Binary search returning the active word index for a given playback time (ms).
 * Returns -1 when timings is empty or playback is before the first word.
 */
export function findActiveWordIndex(
  timings: WordTiming[],
  currentMs: number
): number {
  if (timings.length === 0) return -1;
  if (currentMs < timings[0].startMs) return -1;
  const last = timings[timings.length - 1];
  if (currentMs >= last.endMs) return timings.length - 1;

  let lo = 0;
  let hi = timings.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const item = timings[mid];
    if (currentMs >= item.startMs && currentMs < item.endMs) {
      return mid;
    }
    if (currentMs < item.startMs) {
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  return Math.max(0, Math.min(timings.length - 1, lo - 1));
}

/**
 * Returns the exact start time (ms) for a global word index, matching nearby
 * text when tokenizers split contractions/punctuation slightly differently.
 */
export function findWordStartMsForGlobalIndex(
  wordTimings: WordTiming[],
  targetWordIndex: number,
  targetWordText?: string,
  fallbackMs = 0
): number {
  if (wordTimings.length === 0) return fallbackMs;
  const clamped = Math.max(0, Math.min(wordTimings.length - 1, targetWordIndex));
  const needle = targetWordText?.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '') ?? '';

  if (needle) {
    const direct = wordTimings[clamped]?.text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '');
    if (direct === needle) {
      return wordTimings[clamped].startMs;
    }
    // Search a small window around the expected index to handle punctuation splits
    const windowRadius = 10;
    const start = Math.max(0, clamped - windowRadius);
    const end = Math.min(wordTimings.length - 1, clamped + windowRadius);
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = start; i <= end; i += 1) {
      const candidate = wordTimings[i].text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '');
      if (candidate === needle) {
        const dist = Math.abs(i - clamped);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
    }
    if (bestIdx >= 0) {
      return wordTimings[bestIdx].startMs;
    }
  }

  return wordTimings[clamped]?.startMs ?? fallbackMs;
}

