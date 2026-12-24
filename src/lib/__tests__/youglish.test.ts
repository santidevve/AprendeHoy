import { describe, expect, it } from 'vitest';
import {
  buildYouGlishUrl,
  extractLastQuotedExpression,
  extractYouGlishQueryFromText,
  getYouGlishLanguage,
  isDeicticYouGlishRequest,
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

  it('extracts natural spoken Spanish and English YouGlish/YouTube voice commands', () => {
    expect(extractYouGlishQueryFromText('ejemplo de youtube de on my way')).toBe(
      'on my way'
    );
    expect(
      extractYouGlishQueryFromText('necesito escuchar break a leg en youglish')
    ).toBe('break a leg');
    expect(
      extractYouGlishQueryFromText('quiero escuchar "piece of cake" en you glish')
    ).toBe('piece of cake');
    expect(
      extractYouGlishQueryFromText('ponme on the same page en yuglish')
    ).toBe('on the same page');
    expect(extractYouGlishQueryFromText('youtube example for "serendipity"')).toBe(
      'serendipity'
    );
    expect(extractYouGlishQueryFromText('show me on youglish break a leg')).toBe(
      'break a leg'
    );
    expect(extractYouGlishQueryFromText('Hello teacher, how are you today?')).toBeNull();
  });

  it('detects deictic requests like "necesito escuchar esta expresión en YouGlish"', () => {
    expect(
      isDeicticYouGlishRequest('necesito escuchar esta expresión en YouGlish')
    ).toBe(true);
    expect(
      isDeicticYouGlishRequest('ponme esa frase en you glish')
    ).toBe(true);
    expect(
      isDeicticYouGlishRequest('necesito escuchar break a leg en YouGlish')
    ).toBe(false);
    expect(isDeicticYouGlishRequest('Hola teacher, ¿cómo estás?')).toBe(false);
  });

  it('extracts the last quoted expression from the Teacher reply', () => {
    expect(
      extractLastQuotedExpression(
        'Great! A very natural way to say it is "by the way". Try using it!'
      )
    ).toBe('by the way');
    expect(extractLastQuotedExpression('No quotes here.')).toBeNull();
  });
});
