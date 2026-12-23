/* Helpers for YouGlish pronunciation examples inside Teacher Virtual chat. */

export const YOUGLISH_LANGUAGE_MAP: Record<string, string> = {
  en: 'english',
  es: 'spanish',
  fr: 'french',
  de: 'german',
  it: 'italian',
  pt: 'portuguese',
  ja: 'japanese',
  ar: 'arabic',
};

export function getYouGlishLanguage(langCode: string): string {
  const normalized = langCode.trim().toLowerCase().split('-')[0];
  return YOUGLISH_LANGUAGE_MAP[normalized] ?? 'english';
}

export function buildYouGlishUrl(query: string, langCode: string): string {
  const cleanQuery = query.trim().replace(/\s+/g, ' ');
  const lang = getYouGlishLanguage(langCode);
  return `https://youglish.com/pronounce/${encodeURIComponent(cleanQuery)}/${encodeURIComponent(lang)}`;
}

const REQUEST_PATTERNS: RegExp[] = [
  /(?:ejemplo(?:s)?\s+(?:de|en)\s+(?:youtube|youglish)\s+(?:de|para|con)|mu[eé]strame\s+(?:en\s+)?(?:youtube|youglish)\s+(?:c[oó]mo\s+(?:dicen|se\s+pronuncia)|la\s+frase|la\s+palabra)?|buscar?\s+(?:en\s+)?(?:youtube|youglish)|c[oó]mo\s+se\s+pronuncia\s+(?:en\s+)?(?:youtube|youglish))\s+["'«»“”]?([^"'«»“”?!.]{1,80})["'«»“”]?/i,
  /(?:youtube|youglish)\s+(?:example(?:s)?|pronunciation)\s+(?:of|for)\s+["'“”]?([^"'“”?!.]{1,80})["'“”]?/i,
  /show\s+me\s+(?:on\s+)?(?:youtube|youglish)\s+["'“”]?([^"'“”?!.]{1,80})["'“”]?/i,
];

/**
 * Extracts a target word or phrase when a learner asks for a YouTube/YouGlish
 * pronunciation example in Spanish or English. Returns null for unrelated text.
 */
export function extractYouGlishQueryFromText(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  for (const pattern of REQUEST_PATTERNS) {
    const match = trimmed.match(pattern);
    if (match?.[1]) {
      const cleaned = match[1]
        .replace(/^["'«»“”\s]+|["'«»“”\s?.!,;:]+$/g, '')
        .trim();
      if (cleaned.length >= 1 && cleaned.length <= 80) {
        return cleaned;
      }
    }
  }
  return null;
}
