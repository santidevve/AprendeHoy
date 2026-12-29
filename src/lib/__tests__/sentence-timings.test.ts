import { describe, expect, it } from 'vitest';
import {
  estimateSentenceTimings,
  estimateWordTimings,
  findActiveSentenceIndex,
  findActiveWordIndex,
  findWordStartMsForGlobalIndex,
  parseEdgeMetadataChunks,
  parseEdgeWordMetadataChunks,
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

  it('parses WordBoundary metadata chunks with offsetMs', () => {
    const chunk = JSON.stringify({
      Metadata: [
        {
          Type: 'WordBoundary',
          Data: { Offset: 1_000_000, Duration: 3_000_000, text: { Text: 'Hello' } },
        },
        {
          Type: 'WordBoundary',
          Data: { Offset: 4_500_000, Duration: 4_000_000, text: { Text: 'world' } },
        },
        {
          Type: 'SentenceBoundary',
          Data: { Offset: 1_000_000, Duration: 7_500_000, text: { Text: 'Hello world' } },
        },
      ],
    });
    const words = parseEdgeWordMetadataChunks([chunk], 2000);
    expect(words).toEqual([
      { index: 0, text: 'Hello', startMs: 2100, endMs: 2400 },
      { index: 1, text: 'world', startMs: 2450, endMs: 2850 },
    ]);
  });

  it('estimates word timings from sentence timings and finds active/target word', () => {
    const sentences = [
      { index: 0, text: 'Learn languages daily.', startMs: 0, endMs: 3000 },
    ];
    const words = estimateWordTimings(sentences);
    expect(words.map((w) => w.text)).toEqual(['Learn', 'languages', 'daily']);
    expect(findActiveWordIndex(words, -10)).toBe(-1);
    expect(findActiveWordIndex(words, 50)).toBe(0);
    expect(findActiveWordIndex(words, 2900)).toBe(2);
    expect(findWordStartMsForGlobalIndex(words, 1, 'languages')).toBe(words[1].startMs);
    expect(findWordStartMsForGlobalIndex(words, 0, 'daily')).toBe(words[2].startMs);
  });
});
