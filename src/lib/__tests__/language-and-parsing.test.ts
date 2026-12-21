import { describe, expect, it } from 'vitest';
import {
  countWords,
  isNoSpaceLanguage,
  isRtlLanguage,
  normalizeTerm,
  tokenizeParagraph,
} from '@/lib/tokenizer';
import { cleanSrtContent, parseSubtitleOrText } from '@/lib/subtitleParser';
import { parseFreeDictionaryEntry, parseMyMemoryTranslation } from '@/lib/dictionary';

describe('Multilingual tokenizer (Intl.Segmenter + RTL)', () => {
  it('detects RTL and no-space languages accurately', () => {
    expect(isRtlLanguage('ar')).toBe(true);
    expect(isRtlLanguage('he-IL')).toBe(true);
    expect(isRtlLanguage('en')).toBe(false);
    expect(isNoSpaceLanguage('ja')).toBe(true);
    expect(isNoSpaceLanguage('zh-CN')).toBe(true);
    expect(isNoSpaceLanguage('th')).toBe(true);
    expect(isNoSpaceLanguage('fr')).toBe(false);
  });

  it('segments Japanese without spaces into multiple word tokens', () => {
    const tokens = tokenizeParagraph('東京の朝はとても静かです。', 'ja');
    const words = tokens.filter((t) => t.isWord).map((t) => t.normalized);
    expect(words.length).toBeGreaterThanOrEqual(4);
    expect(words).toContain('東京');
    expect(words).toContain('静か');
  });

  it('strips Arabic diacritics (tashkeel) during normalization', () => {
    expect(normalizeTerm('القِرَاءَةُ', 'ar')).toBe('القراءة');
    expect(countWords('القراءة اليومية تفتح أبواب المعرفة.', 'ar')).toBe(5);
  });
});

describe('Subtitle (.srt) and .txt parser', () => {
  it('strips SRT sequence indices, timestamps, and HTML/ASS formatting', () => {
    const srt = `1
00:00:01,000 --> 00:00:03,500
<i>Hello world!</i>

2
00:00:04,000 --> 00:00:07,200
{\\an8}Welcome to <b>Vocaverso</b>.
`;
    const cleaned = cleanSrtContent(srt);
    expect(cleaned).not.toContain('-->');
    expect(cleaned).not.toContain('<i>');
    expect(cleaned).not.toContain('\\an8');
    expect(cleaned).toContain('Hello world!');
    expect(cleaned).toContain('Welcome to Vocaverso.');
  });

  it('rejects unsupported extensions and derives clean titles', () => {
    const parsed = parseSubtitleOrText(
      'episode_01-london.srt',
      '1\n00:00:01,000 --> 00:00:04,000\nEvery morning in London starts with fresh coffee.\n'
    );
    expect(parsed.format).toBe('srt');
    expect(parsed.title).toBe('episode 01 london');
    expect(() => parseSubtitleOrText('video.mp4', 'binary')).toThrow(/Formato no soportado/);
  });
});

describe('Free dictionary response parsers', () => {
  it('parses MyMemory translations and ignores warning strings', () => {
    expect(
      parseMyMemoryTranslation(
        { responseStatus: 200, responseData: { translatedText: 'trayecto diario' } },
        'commute'
      )
    ).toBe('trayecto diario');

    expect(
      parseMyMemoryTranslation(
        { responseStatus: 200, responseData: { translatedText: 'MYMEMORY WARNING: QUOTA EXCEEDED' } },
        'commute'
      )
    ).toBeNull();
  });

  it('parses Free Dictionary phonetic, partOfSpeech, explanation, and example', () => {
    const parsed = parseFreeDictionaryEntry([
      {
        phonetic: '/kəˈmjuːt/',
        meanings: [
          {
            partOfSpeech: 'noun',
            definitions: [
              {
                definition: 'A regular journey to work.',
                example: 'My daily commute is short.',
              },
            ],
          },
        ],
      },
    ]);
    expect(parsed.phonetic).toBe('/kəˈmjuːt/');
    expect(parsed.partOfSpeech).toBe('noun');
    expect(parsed.explanation).toBe('A regular journey to work.');
    expect(parsed.example).toBe('My daily commute is short.');
  });
});
