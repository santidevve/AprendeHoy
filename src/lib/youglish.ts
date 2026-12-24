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

// Common speech-to-text spellings of "YouGlish" (e.g. "you glish", "yuglish")
const YG_TOKEN = '(?:youtube|you\\s?glish|yuglish|youglich)';

const REQUEST_PATTERNS: RegExp[] = [
  // "necesito/quiero escuchar X en youglish"
  new RegExp(
    `(?:necesito|quiero|puedo|me\\s+gustar[ií]a)\\s+(?:escuchar|o[ií]r|ver)\\s+["'«»“”]?([^"'«»“”?!.]{1,80}?)["'«»“”]?\\s+en\\s+${YG_TOKEN}`,
    'i'
  ),
  // "ponme/busca/muéstrame X en youglish"
  new RegExp(
    `(?:ponme|pon|busca|buscar|mu[eé]strame|ense[ñn]ame|abre)\\s+["'«»“”]?([^"'«»“”?!.]{1,80}?)["'«»“”]?\\s+en\\s+${YG_TOKEN}`,
    'i'
  ),
  // "ejemplo de/en youtube/youglish de/para X"
  new RegExp(
    `(?:ejemplo(?:s)?\\s+(?:de|en)\\s+${YG_TOKEN}\\s+(?:de|para|con)|mu[eé]strame\\s+(?:en\\s+)?${YG_TOKEN}\\s+(?:c[oó]mo\\s+(?:dicen|se\\s+pronuncia)|la\\s+frase|la\\s+palabra|la\\s+expresi[oó]n)?|buscar?\\s+(?:en\\s+)?${YG_TOKEN}|c[oó]mo\\s+se\\s+pronuncia\\s+(?:en\\s+)?${YG_TOKEN}|necesito\\s+escuchar\\s+(?:en\\s+)?${YG_TOKEN})\\s+["'«»“”]?([^"'«»“”?!.]{1,80})["'«»“”]?`,
    'i'
  ),
  // English patterns
  new RegExp(
    `(?:${YG_TOKEN}\\s+(?:example(?:s)?|pronunciation)\\s+(?:of|for)|(?:show|play|hear|listen\\s+to)\\s+(?:me\\s+)?(?:on\\s+)?${YG_TOKEN})\\s+["'“”]?([^"'“”?!.]{1,80})["'“”]?`,
    'i'
  ),
  new RegExp(
    `(?:hear|listen\\s+to|play)\\s+["'“”]?([^"'“”?!.]{1,80}?)["'“”]?\\s+on\\s+${YG_TOKEN}`,
    'i'
  ),
];

const DEICTIC_ONLY_RE =
  /^(?:esta|esa|la|esto|eso|this|that|the)?\s*(?:expresi[oó]n|frase|palabra|expression|phrase|word|it|esto|eso)?$/i;

const MENTIONS_YG_RE = new RegExp(
  `(?:escuchar|o[ií]r|ver|ponme|pon|mu[eé]strame|abre|show|hear|listen|play|ejemplo|example).*${YG_TOKEN}|${YG_TOKEN}.*(?:escuchar|o[ií]r|ver|ponme|pon|mu[eé]strame|show|hear|listen|play|ejemplo|example)`,
  'i'
);

function cleanExtractedPhrase(raw: string): string | null {
  const cleaned = raw
    .replace(/^["'«»“”\s:,-]+|["'«»“”\s?.!,;:-]+$/g, '')
    .replace(/^(?:la\s+expresi[oó]n|la\s+frase|la\s+palabra|esta\s+expresi[oó]n|esta\s+frase|esta\s+palabra|the\s+expression|the\s+phrase|the\s+word)\s+/i, '')
    .trim();
  if (!cleaned || cleaned.length > 80) return null;
  if (DEICTIC_ONLY_RE.test(cleaned)) return null;
  return cleaned;
}

/**
 * Extracts a target word or phrase when a learner asks for a YouTube/YouGlish
 * pronunciation example in Spanish or English (voice or text).
 */
export function extractYouGlishQueryFromText(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  for (const pattern of REQUEST_PATTERNS) {
    const match = trimmed.match(pattern);
    if (match?.[1]) {
      const cleaned = cleanExtractedPhrase(match[1]);
      if (cleaned) return cleaned;
    }
  }
  return null;
}

/**
 * Returns true when the learner asks to open YouGlish for "esta expresión" /
 * "this phrase" without repeating the phrase itself.
 */
export function isDeicticYouGlishRequest(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (!MENTIONS_YG_RE.test(trimmed)) return false;
  return extractYouGlishQueryFromText(trimmed) === null;
}

/**
 * Best-effort extraction of the last quoted expression from the Teacher's
 * previous turn when the learner says "necesito escuchar esta expresión en YouGlish".
 */
export function extractLastQuotedExpression(
  teacherText: string | null | undefined
): string | null {
  if (!teacherText) return null;
  const matches = Array.from(
    teacherText.matchAll(/["«“]([^"»”]{2,60})["»”]/g)
  );
  if (matches.length === 0) return null;
  const last = matches[matches.length - 1]?.[1]?.trim();
  return last && last.length >= 2 ? last : null;
}
