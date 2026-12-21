import { z } from 'zod';

export const SUPPORTED_LANGUAGE_CODES = [
  'en',
  'fr',
  'de',
  'it',
  'pt',
  'ja',
  'ar',
  'es',
] as const;

export type SupportedLanguageCode = (typeof SUPPORTED_LANGUAGE_CODES)[number];

export interface LanguageInfo {
  code: SupportedLanguageCode;
  name: string;
  nativeName: string;
}

export const LANGUAGE_INFO: Record<SupportedLanguageCode, LanguageInfo> = {
  en: { code: 'en', name: 'Inglés', nativeName: 'English' },
  fr: { code: 'fr', name: 'Francés', nativeName: 'Français' },
  de: { code: 'de', name: 'Alemán', nativeName: 'Deutsch' },
  it: { code: 'it', name: 'Italiano', nativeName: 'Italiano' },
  pt: { code: 'pt', name: 'Portugués', nativeName: 'Português' },
  ja: { code: 'ja', name: 'Japonés', nativeName: '日本語' },
  ar: { code: 'ar', name: 'Árabe', nativeName: 'العربية' },
  es: { code: 'es', name: 'Español', nativeName: 'Español' },
};

export const DEFAULT_LANG_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const GEMINI_TIMEOUT_MS = 3500;
const MAX_EXCERPT_CHARS = 500;

/* -------------------------------------------------------------------------- */
/* Shared compact stop-word dictionary (also used by wordPriority.ts)          */
/* -------------------------------------------------------------------------- */

const STOP_WORD_LISTS: Record<string, string[]> = {
  en: [
    'the', 'a', 'an', 'and', 'or', 'but', 'if', 'of', 'to', 'in', 'on', 'at',
    'for', 'with', 'from', 'by', 'as', 'is', 'are', 'was', 'were', 'be',
    'been', 'being', 'am', 'it', 'its', 'this', 'that', 'these', 'those',
    'he', 'she', 'they', 'we', 'you', 'i', 'his', 'her', 'their', 'our',
    'your', 'my', 'not', 'no', 'so', 'do', 'does', 'did', 'have', 'has',
    'had', 'will', 'would', 'can', 'could', 'should', 'about', 'into',
    'than', 'then', 'there', 'here', 'when', 'where', 'who', 'which', 'what',
    'how', 'all', 'any', 'some', 'more', 'most', 'very', 'just', 'also',
    'up', 'out', 'over', 'after', 'before', 'between', 'through', 'during',
    'without', 'within', 'against', 'because', 'while', 'such', 'only',
    'own', 'same', 'too', 'her', 'him', 'them', 'us', 'one', 'two', 'been',
  ],
  fr: [
    'le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'et', 'ou', 'mais',
    'si', 'en', 'dans', 'sur', 'sous', 'avec', 'sans', 'pour', 'par',
    'vers', 'chez', 'est', 'sont', 'etait', 'etaient', 'être', 'suis', 'es',
    'sommes', 'êtes', 'ai', 'as', 'avons', 'avez', 'ont', 'avait',
    'avaient', 'je', 'tu', 'il', 'elle', 'on', 'nous', 'vous', 'ils',
    'elles', 'me', 'te', 'se', 'lui', 'leur', 'leurs', 'mon', 'ma', 'mes',
    'ton', 'ta', 'tes', 'son', 'sa', 'ses', 'notre', 'nos', 'votre', 'vos',
    'ce', 'cet', 'cette', 'ces', 'cela', 'ça', 'qui', 'que', 'quoi', 'dont',
    'où', 'quand', 'comment', 'ne', 'pas', 'plus', 'moins', 'très', 'aussi',
    'bien', 'tout', 'tous', 'toute', 'toutes', 'comme', 'alors', 'donc',
    'car', 'parce',
  ],
  de: [
    'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen',
    'einem', 'einer', 'eines', 'und', 'oder', 'aber', 'wenn', 'in', 'im',
    'an', 'am', 'auf', 'aus', 'bei', 'mit', 'nach', 'von', 'vor', 'zu',
    'zum', 'zur', 'über', 'unter', 'durch', 'für', 'gegen', 'ohne', 'um',
    'ist', 'sind', 'war', 'waren', 'sein', 'bin', 'bist', 'hat', 'haben',
    'hatte', 'hatten', 'wird', 'werden', 'wurde', 'wurden', 'ich', 'du',
    'er', 'sie', 'es', 'wir', 'ihr', 'mein', 'meine', 'meinen', 'dein',
    'seine', 'seinen', 'ihre', 'ihren', 'unser', 'nicht', 'kein', 'keine',
    'auch', 'noch', 'nur', 'sehr', 'wie', 'was', 'wer', 'wo', 'wann',
    'warum', 'dass', 'weil', 'doch', 'schon', 'immer', 'mehr', 'wieder',
    'als', 'so', 'man', 'sich', 'uns', 'euch',
  ],
  it: [
    'il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'uno', 'una', 'di', 'del',
    'dello', 'della', 'dei', 'degli', 'delle', 'da', 'dal', 'dalla', 'in',
    'nel', 'nella', 'con', 'su', 'sul', 'sulla', 'per', 'tra', 'fra', 'a',
    'al', 'alla', 'e', 'ed', 'o', 'od', 'ma', 'se', 'che', 'chi', 'cui',
    'non', 'più', 'molto', 'anche', 'come', 'quando', 'dove', 'perché',
    'è', 'sono', 'era', 'erano', 'essere', 'ho', 'hai', 'ha', 'abbiamo',
    'avete', 'hanno', 'aveva', 'io', 'tu', 'lui', 'lei', 'noi', 'voi',
    'loro', 'mi', 'ti', 'si', 'ci', 'vi', 'questo', 'questa', 'questi',
    'queste', 'quello', 'quella', 'suo', 'sua', 'suoi', 'sue', 'mio',
    'mia', 'tuo', 'tua', 'nostro', 'nostra', 'tutto', 'tutti', 'già',
    'ancora', 'solo', 'senza', 'dopo', 'prima', 'durante', 'contro',
    'verso', 'ogni', 'quale', 'quali', 'avere', 'fare', 'può', 'possono',
  ],
  pt: [
    'o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas', 'de', 'do', 'da',
    'dos', 'das', 'em', 'no', 'na', 'nos', 'nas', 'por', 'pelo', 'pela',
    'para', 'com', 'sem', 'sobre', 'entre', 'e', 'ou', 'mas', 'se', 'que',
    'quem', 'qual', 'quais', 'não', 'mais', 'muito', 'também', 'como',
    'quando', 'onde', 'porque', 'é', 'são', 'era', 'eram', 'ser', 'está',
    'estão', 'estou', 'foi', 'foram', 'tenho', 'tem', 'temos', 'têm',
    'tinha', 'eu', 'tu', 'ele', 'ela', 'nós', 'vós', 'eles', 'elas', 'me',
    'te', 'lhe', 'meu', 'minha', 'meus', 'minhas', 'seu', 'sua', 'seus',
    'suas', 'nosso', 'nossa', 'este', 'esta', 'estes', 'estas', 'isso',
    'isto', 'aquele', 'aquela', 'já', 'ainda', 'só', 'apenas', 'tudo',
    'todos', 'todas', 'ao', 'aos', 'à', 'às', 'depois', 'antes', 'até',
  ],
  es: [
    'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del',
    'al', 'a', 'en', 'con', 'sin', 'por', 'para', 'sobre', 'entre', 'hasta',
    'desde', 'durante', 'contra', 'y', 'e', 'o', 'u', 'pero', 'sino', 'si',
    'que', 'quien', 'quienes', 'cual', 'cuales', 'no', 'ni', 'más', 'menos',
    'muy', 'también', 'tampoco', 'como', 'cuando', 'donde', 'porque', 'ya',
    'aún', 'todavía', 'solo', 'todo', 'todos', 'toda', 'todas', 'es', 'son',
    'era', 'eran', 'fue', 'fueron', 'ser', 'estar', 'está', 'están',
    'estoy', 'he', 'has', 'ha', 'hemos', 'han', 'hay', 'tiene', 'tienen',
    'yo', 'tú', 'él', 'ella', 'nosotros', 'nosotras', 'ustedes', 'ellos',
    'ellas', 'me', 'te', 'se', 'le', 'lo', 'mi', 'mis', 'tu', 'tus', 'su',
    'sus', 'nuestro', 'nuestra', 'este', 'esta', 'estos', 'estas', 'ese',
    'esa', 'eso', 'esto', 'aquel', 'aquella', 'cada', 'otro', 'otra',
    'poco', 'mucho', 'mucha', 'muchos', 'muchas', 'bien', 'aquí', 'allí',
    'ahora', 'después', 'antes', 'siempre', 'nunca', 'casi', 'aunque',
    'mientras', 'pues', 'entonces',
  ],
  ja: [
    'の', 'は', 'が', 'を', 'に', 'で', 'と', 'も', 'や', 'へ', 'から',
    'まで', 'より', 'です', 'ます', 'した', 'して', 'する', 'ある', 'いる',
    'こと', 'この', 'その', 'あの', 'これ', 'それ', 'あれ', '私', 'あなた',
    '彼', '彼女', 'そして', 'しかし', 'でも', 'ので', 'のに', 'ため', 'よう',
    'ない', 'ました', 'ません', 'でした',
  ],
  ar: [
    'في', 'من', 'على', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك',
    'التي', 'الذي', 'الذين', 'و', 'أو', 'ثم', 'لكن', 'لا', 'ما', 'لم', 'لن',
    'إن', 'أن', 'كان', 'كانت', 'هو', 'هي', 'هم', 'هن', 'أنا', 'نحن', 'أنت',
    'به', 'بها', 'لهم', 'لها', 'له', 'كل', 'بعض', 'غير', 'بين', 'عند',
    'حتى', 'منذ', 'قد', 'كما', 'أيضا', 'بعد', 'قبل', 'حول', 'دون', 'فوق',
    'تحت', 'أي',
  ],
};

export const STOP_WORDS: Record<string, ReadonlySet<string>> = Object.fromEntries(
  Object.entries(STOP_WORD_LISTS).map(([code, words]) => [
    code,
    new Set(words.map((word) => word.normalize('NFC').toLowerCase())),
  ])
);

export function getBaseLanguageCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const base = raw.trim().toLowerCase().split(/[-_]/)[0];
  return base || null;
}

export function isSupportedLanguageCode(raw: string | null | undefined): raw is SupportedLanguageCode {
  const base = getBaseLanguageCode(raw);
  return Boolean(base && (SUPPORTED_LANGUAGE_CODES as readonly string[]).includes(base));
}

export function getLanguageInfo(raw: string | null | undefined): LanguageInfo {
  const base = getBaseLanguageCode(raw);
  if (base && (SUPPORTED_LANGUAGE_CODES as readonly string[]).includes(base)) {
    return LANGUAGE_INFO[base as SupportedLanguageCode];
  }
  return LANGUAGE_INFO.en;
}

export function isStopWord(word: string, langCode?: string | null): boolean {
  const base = getBaseLanguageCode(langCode);
  if (!base) return false;
  const set = STOP_WORDS[base];
  if (!set) return false;
  return set.has(word.normalize('NFC').toLowerCase());
}

/* -------------------------------------------------------------------------- */
/* Types                                                                       */
/* -------------------------------------------------------------------------- */

export type DetectionSource = 'gemini' | 'html' | 'local' | 'fallback';

export interface DetectedLanguage {
  code: SupportedLanguageCode;
  name: string;
  nativeName: string;
  confidence: number;
  source: DetectionSource;
}

export interface DetectLanguageInput {
  text: string;
  htmlLang?: string | null;
  activeLanguageCode?: string | null;
}

/* -------------------------------------------------------------------------- */
/* Deterministic local fallback: htmlLang -> Unicode script -> stop words      */
/* -------------------------------------------------------------------------- */

function countScriptChars(text: string): { japanese: number; arabic: number; latin: number } {
  let japanese = 0;
  let arabic = 0;
  let latin = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (
      (cp >= 0x3040 && cp <= 0x30ff) || // Hiragana + Katakana
      (cp >= 0x31f0 && cp <= 0x31ff) ||
      (cp >= 0x3400 && cp <= 0x4dbf) || // CJK Unified Ideographs (only ja supported)
      (cp >= 0x4e00 && cp <= 0x9fff) ||
      (cp >= 0xff66 && cp <= 0xff9f) // Halfwidth katakana
    ) {
      japanese += 1;
    } else if (cp >= 0x0600 && cp <= 0x06ff) {
      arabic += 1;
    } else if (
      (cp >= 0x0041 && cp <= 0x005a) ||
      (cp >= 0x0061 && cp <= 0x007a) ||
      (cp >= 0x00c0 && cp <= 0x024f)
    ) {
      latin += 1;
    }
  }
  return { japanese, arabic, latin };
}

function detectByStopWords(text: string, activeCode: SupportedLanguageCode): {
  code: SupportedLanguageCode;
  confidence: number;
} {
  const words = text
    .normalize('NFC')
    .toLowerCase()
    .match(/[\p{L}']+/gu);
  if (!words || words.length === 0) {
    return { code: activeCode, confidence: 0.2 };
  }

  let bestCode: SupportedLanguageCode | null = null;
  let bestHits = 0;
  let activeHits = 0;

  for (const code of ['en', 'fr', 'de', 'it', 'pt', 'es'] as SupportedLanguageCode[]) {
    const set = STOP_WORDS[code];
    let hits = 0;
    for (const word of words) {
      if (set.has(word)) hits += 1;
    }
    if (code === activeCode) activeHits = hits;
    if (hits > bestHits) {
      bestHits = hits;
      bestCode = code;
    } else if (hits === bestHits && hits > 0 && code === activeCode) {
      // Prefer the active language on ties with at least one stop-word match
      bestCode = activeCode;
    }
  }

  if (!bestCode || bestHits === 0) {
    return { code: activeCode, confidence: 0.2 };
  }
  if (activeHits > bestHits) {
    bestCode = activeCode;
    bestHits = activeHits;
  }
  const ratio = bestHits / words.length;
  return { code: bestCode, confidence: Math.min(0.92, 0.45 + ratio * 0.9) };
}

export function detectLanguageLocal(input: DetectLanguageInput): DetectedLanguage {
  const activeCode: SupportedLanguageCode = isSupportedLanguageCode(input.activeLanguageCode)
    ? (getBaseLanguageCode(input.activeLanguageCode) as SupportedLanguageCode)
    : 'en';

  // 1. htmlLang / og:locale hint
  if (isSupportedLanguageCode(input.htmlLang)) {
    const code = getBaseLanguageCode(input.htmlLang) as SupportedLanguageCode;
    return { ...LANGUAGE_INFO[code], confidence: 0.95, source: 'html' };
  }

  const text = (input.text ?? '').trim();

  // 2. Unicode script heuristics (Japanese kana/kanji, Arabic script)
  const scripts = countScriptChars(text);
  const totalScriptChars = scripts.japanese + scripts.arabic + scripts.latin;
  if (totalScriptChars > 0) {
    if (scripts.japanese >= 2 && scripts.japanese / totalScriptChars >= 0.2) {
      return { ...LANGUAGE_INFO.ja, confidence: 0.9, source: 'local' };
    }
    if (scripts.arabic >= 2 && scripts.arabic / totalScriptChars >= 0.2) {
      return { ...LANGUAGE_INFO.ar, confidence: 0.9, source: 'local' };
    }
  }

  // 3. Latin stop-word scoring; 4. fallback to active language
  const byStopWords = detectByStopWords(text, activeCode);
  const hasMatch = byStopWords.confidence > 0.2;
  return {
    ...LANGUAGE_INFO[byStopWords.code],
    confidence: byStopWords.confidence,
    source: hasMatch ? 'local' : 'fallback',
  };
}

/* -------------------------------------------------------------------------- */
/* Gemini 3.5 Flash-Lite detection (REST fetch + zod validation)               */
/* -------------------------------------------------------------------------- */

const geminiLanguageSchema = z.object({
  language: z.enum(SUPPORTED_LANGUAGE_CODES),
  confidence: z.number().min(0).max(1).optional(),
});

export function getLangModel(): string {
  return process.env.GEMINI_LANG_MODEL?.trim() || DEFAULT_LANG_MODEL;
}

export async function detectLanguage(input: DetectLanguageInput): Promise<DetectedLanguage> {
  const localFallback = () => detectLanguageLocal(input);
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const excerpt = (input.text ?? '').trim().slice(0, MAX_EXCERPT_CHARS);

  if (!apiKey || excerpt.length < 12) {
    return localFallback();
  }

  const model = getLangModel();
  const prompt = [
    'Detect the dominant natural language of the text below.',
    'Reply ONLY with JSON matching the schema: {"language": one of "en" | "fr" | "de" | "it" | "pt" | "ja" | "ar" | "es", "confidence": number between 0 and 1}.',
    input.htmlLang ? `Hint: the source page declares lang="${input.htmlLang}".` : '',
    'TEXT:',
    '"""',
    excerpt,
    '"""',
  ]
    .filter(Boolean)
    .join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  try {
    const response = await fetch(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                language: {
                  type: 'STRING',
                  enum: [...SUPPORTED_LANGUAGE_CODES],
                },
                confidence: { type: 'NUMBER' },
              },
              required: ['language'],
            },
          },
        }),
        signal: controller.signal,
      }
    );

    if (!response.ok) {
      return localFallback();
    }

    const payload = (await response.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!rawText) return localFallback();

    const parsed = geminiLanguageSchema.parse(JSON.parse(rawText));
    return {
      ...LANGUAGE_INFO[parsed.language],
      confidence: parsed.confidence ?? 0.85,
      source: 'gemini',
    };
  } catch {
    return localFallback();
  } finally {
    clearTimeout(timer);
  }
}
