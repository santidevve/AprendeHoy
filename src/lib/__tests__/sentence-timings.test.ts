import { describe, expect, it } from 'vitest';
import {
  estimateSentenceTimings,
  findActiveSentenceIndex,
  parseEdgeMetadataChunks,
  splitIntoSentences,
  ticksToMs,
} from '@/lib/sentenceTimings';

describe('sentenceTimings', () => {
  it('splits text across paragraphs and multilingual punctuation', () => {
    const sentences = splitIntoSentences(
      'Hello world. How are you?\n\nFine thanks! 今日はいい天気です。'
    );
    expect(sentences).toEqual([
      'Hello world.',
      'How are you?',
      'Fine thanks!',
      '今日はいい天気です。',
    ]);
  });

  it('converts msedge-tts 100ns ticks to milliseconds', () => {
    expect(ticksToMs(25_000_000)).toBe(2500);
    expect(ticksToMs(0)).toBe(0);
    expect(ticksToMs(-100)).toBe(0);
  });

  it('parses SentenceBoundary metadata chunks with cumulative offsetMs', () => {
    const chunk = JSON.stringify({
      Metadata: [
        {
          Type: 'SentenceBoundary',
          Data: {
            Offset: 10_000_000,
            Duration: 15_000_000,
            text: { Text: 'First sentence.' },
          },
        },
        {
          Type: 'SentenceBoundary',
          Data: {
            Offset: 26_000_000,
            Duration: 20_000_000,
            text: { Text: 'Second sentence.' },
          },
        },
      ],
    });
    const parsed = parseEdgeMetadataChunks([chunk], 5000);
    expect(parsed).toEqual([
      { index: 0, text: 'First sentence.', startMs: 6000, endMs: 7500 },
      { index: 1, text: 'Second sentence.', startMs: 7600, endMs: 9600 },
    ]);
  });

  it('estimates proportional timings and finds active sentence with binary search', () => {
    const timings = estimateSentenceTimings('One two. Three four five six.', 10);
    expect(timings).toHaveLength(2);
    expect(timings[0].startMs).toBe(0);
    expect(timings[1].endMs).toBe(10_000);
    expect(findActiveSentenceIndex(timings, 100)).toBe(0);
    expect(findActiveSentenceIndex(timings, 8500)).toBe(1);
    expect(findActiveSentenceIndex([], 500)).toBe(-1);
  });
});
