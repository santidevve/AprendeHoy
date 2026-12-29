import type { ExternalTermPayload } from '@/types/domain';
import { normalizeTerm } from './tokenizer';

export interface DictionaryLookupParams {
  term: string;
  sourceLangCode: string;
  targetLangCode: string;
  contextSentence?: string;
}

interface MyMemoryResponse {
  responseStatus?: number;
  responseData?: {
    translatedText?: string;
  };
  matches?: Array<{
    translation?: string;
    quality?: string | number;
    match?: number;
  }>;
}

interface FreeDictEntry {
  phonetic?: string;
  phonetics?: Array<{ text?: string }>;
  meanings?: Array<{
    partOfSpeech?: string;
    definitions?: Array<{
      definition?: string;
      example?: string;
    }>;
  }>;
}

const DICT_TIMEOUT_MS = 6_000;

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = DICT_TIMEOUT_MS): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Vocaverso/1.0',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseMyMemoryTranslation(
  data: MyMemoryResponse | null,
  originalTerm: string
): string | null {
  if (!data || data.responseStatus === 403 || data.responseStatus === 429) {
    return null;
  }
  const rawDirect = data.responseData?.translatedText?.trim();
  const direct = rawDirect ? decodeHtmlEntities(rawDirect) : undefined;
  if (
    direct &&
    !direct.toUpperCase().startsWith('MYMEMORY WARNING') &&
    normalizeTerm(direct) !== normalizeTerm(originalTerm)
  ) {
    return direct;
  }

  if (Array.isArray(data.matches)) {
    const best = data.matches.find(
      (m) =>
        m.translation &&
        m.translation.trim().length > 0 &&
        !m.translation.toUpperCase().startsWith('MYMEMORY WARNING')
    );
    if (best?.translation) return decodeHtmlEntities(best.translation);
  }

  return direct && !direct.toUpperCase().startsWith('MYMEMORY WARNING') ? direct : null;
}

export function parseFreeDictionaryEntry(
  entries: FreeDictEntry[] | null
): {
  phonetic: string | null;
  partOfSpeech: string | null;
  explanation: string | null;
  example: string | null;
} {
  if (!Array.isArray(entries) || entries.length === 0) {
    return { phonetic: null, partOfSpeech: null, explanation: null, example: null };
  }

  const first = entries[0];
  const phonetic =
    first.phonetic?.trim() ||
    first.phonetics?.find((p) => p.text && p.text.trim().length > 0)?.text?.trim() ||
    null;

  const meaning = first.meanings?.[0];
  const partOfSpeech = meaning?.partOfSpeech?.trim() || null;
  const defWithExample =
    meaning?.definitions?.find((d) => d.definition && d.example) ?? meaning?.definitions?.[0];

  const explanation = defWithExample?.definition?.trim() || null;
  const example = defWithExample?.example?.trim() || null;

  return { phonetic, partOfSpeech, explanation, example };
}

/**
 * Fetches free translation + dictionary metadata (zero LLM/AI).
 * Uses MyMemory Translation API for any language pair and Free Dictionary API for English phonetics/examples.
 */
export async function fetchExternalDictionary(
  params: DictionaryLookupParams
): Promise<ExternalTermPayload | null> {
  const cleanTerm = params.term.trim();
  if (!cleanTerm) return null;

  const sourceLang = params.sourceLangCode.trim().toLowerCase();
  const targetLang = params.targetLangCode.trim().toLowerCase();
  const isSingleEnglishWord = sourceLang === 'en' && !/\s/.test(cleanTerm);

  const myMemoryParams = new URLSearchParams({
    q: cleanTerm,
    langpair: `${sourceLang}|${targetLang}`,
  });
  const myMemoryEmail = process.env.MYMEMORY_EMAIL?.trim();
  if (myMemoryEmail) {
    myMemoryParams.set('de', myMemoryEmail);
  }

  const myMemoryUrl = `https://api.mymemory.translated.net/get?${myMemoryParams.toString()}`;
  const freeDictUrl = isSingleEnglishWord
    ? `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleanTerm.toLowerCase())}`
    : null;

  const [myMemoryJson, freeDictJson] = await Promise.all([
    sourceLang === targetLang
      ? Promise.resolve(null)
      : fetchJsonWithTimeout<MyMemoryResponse>(myMemoryUrl),
    freeDictUrl ? fetchJsonWithTimeout<FreeDictEntry[]>(freeDictUrl) : Promise.resolve(null),
  ]);

  const translation = parseMyMemoryTranslation(myMemoryJson, cleanTerm);
  const dictMeta = parseFreeDictionaryEntry(freeDictJson);

  if (!translation && !dictMeta.explanation && !dictMeta.phonetic) {
    return null;
  }

  return {
    phonetic: dictMeta.phonetic,
    partOfSpeech: dictMeta.partOfSpeech,
    translation: translation || cleanTerm,
    explanation: dictMeta.explanation,
    example: dictMeta.example ?? (params.contextSentence?.trim() || null),
    source: dictMeta.explanation || dictMeta.phonetic ? 'freedict' : 'mymemory',
  };
}
