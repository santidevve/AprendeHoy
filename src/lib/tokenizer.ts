export interface TextToken {
  index: number;
  text: string;
  normalized: string;
  isWord: boolean;
}

const RTL_LANGUAGE_CODES = new Set(['ar', 'he', 'fa', 'ur']);
const NO_SPACE_LANGUAGE_CODES = new Set(['ja', 'zh', 'th', 'km', 'lo', 'my']);

export function isRtlLanguage(langCode: string | null | undefined): boolean {
  if (!langCode) return false;
  const base = langCode.trim().toLowerCase().split(/[-_]/)[0];
  return RTL_LANGUAGE_CODES.has(base);
}

export function isNoSpaceLanguage(langCode: string | null | undefined): boolean {
  if (!langCode) return false;
  const base = langCode.trim().toLowerCase().split(/[-_]/)[0];
  return NO_SPACE_LANGUAGE_CODES.has(base);
}

/**
 * Normalizes a word or short phrase for dictionary caching & lookup.
 * Strips Arabic diacritics (tashkeel), trims surrounding punctuation, collapses whitespace, and lowercases.
 */
export function normalizeTerm(raw: string, langCode?: string): string {
  let text = raw.normalize('NFC');
  const baseLang = langCode?.trim().toLowerCase().split(/[-_]/)[0];

  if (baseLang === 'ar') {
    // Strip Arabic diacritics (harakat/tashkeel) and tatweel
    text = text.replace(/[\u064B-\u065F\u0670\u0640]/g, '');
  }

  text = text
    .replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return '';

  try {
    return baseLang ? text.toLocaleLowerCase(baseLang) : text.toLowerCase();
  } catch {
    return text.toLowerCase();
  }
}

export function splitIntoParagraphs(body: string): string[] {
  return body
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.replace(/\n+/g, ' ').trim())
    .filter(Boolean);
}

/**
 * Tokenizes a paragraph into clickable word tokens and non-word punctuation/whitespace tokens.
 * Uses Intl.Segmenter(langCode, { granularity: 'word' }) so CJK & Thai (no spaces) segment accurately.
 */
export function tokenizeParagraph(paragraph: string, langCode = 'en'): TextToken[] {
  if (!paragraph) return [];

  const tokens: TextToken[] = [];
  const locale = langCode.trim() || 'en';

  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    try {
      const segmenter = new Intl.Segmenter(locale, { granularity: 'word' });
      let idx = 0;
      for (const seg of segmenter.segment(paragraph)) {
        const normalized = seg.isWordLike ? normalizeTerm(seg.segment, locale) : '';
        tokens.push({
          index: idx++,
          text: seg.segment,
          normalized,
          isWord: Boolean(seg.isWordLike && normalized.length > 0),
        });
      }
      return tokens;
    } catch {
      // Fall back to Unicode regex tokenization below
    }
  }

  const regex = /([\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*)|([^\p{L}\p{N}]+)/gu;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = regex.exec(paragraph)) !== null) {
    const raw = match[0];
    const isWordMatch = Boolean(match[1]);
    const normalized = isWordMatch ? normalizeTerm(raw, locale) : '';
    tokens.push({
      index: idx++,
      text: raw,
      normalized,
      isWord: Boolean(isWordMatch && normalized.length > 0),
    });
  }

  return tokens;
}

export function countWords(body: string, langCode = 'en'): number {
  const trimmed = body.trim();
  if (!trimmed) return 0;

  let count = 0;
  for (const paragraph of splitIntoParagraphs(trimmed)) {
    for (const token of tokenizeParagraph(paragraph, langCode)) {
      if (token.isWord) count += 1;
    }
  }
  return count;
}

export function extractSentenceContext(paragraph: string, term: string): string {
  const cleaned = paragraph.trim();
  if (!cleaned) return '';
  const sentences = cleaned.split(/(?<=[.!?。！？؟])\s+/u);
  const needle = normalizeTerm(term);
  const match = sentences.find((sentence) =>
    normalizeTerm(sentence).includes(needle)
  );
  return (match ?? cleaned).slice(0, 280);
}
