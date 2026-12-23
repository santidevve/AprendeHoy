import { describe, expect, it } from 'vitest';
import {
  buildYouGlishUrl,
  extractYouGlishQueryFromText,
  getYouGlishLanguage,
} from '@/lib/youglish';

describe('youglish helpers', () => {
  it('maps supported Vocaverso language codes to YouGlish names', () => {
    expect(getYouGlishLanguage('en')).toBe('english');
    expect(getYouGlishLanguage('en-US')).toBe('english');
    expect(getYouGlishLanguage('ja')).toBe('japanese');
    expect(getYouGlishLanguage('ar')).toBe('arabic');
    expect(getYouGlishLanguage('fr')).toBe('french');
  });

  it('builds encoded YouGlish pronunciation URLs', () => {
    expect(buildYouGlishUrl('on my way', 'en')).toBe(
      'https://youglish.com/pronounce/on%20my%20way/english'
    );
  });

  it('extracts YouTube/YouGlish queries in Spanish and English without false positives', () => {
    expect(extractYouGlishQueryFromText('ejemplo de youtube de on my way')).toBe(
      'on my way'
    );
    expect(extractYouGlishQueryFromText('youtube example for "serendipity"')).toBe(
      'serendipity'
    );
    expect(extractYouGlishQueryFromText('show me on youglish break a leg')).toBe(
      'break a leg'
    );
    expect(extractYouGlishQueryFromText('Hello teacher, how are you today?')).toBeNull();
  });
});
