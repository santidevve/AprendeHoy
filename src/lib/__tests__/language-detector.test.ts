import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  detectLanguage,
  detectLanguageLocal,
  isStopWord,
} from '@/lib/languageDetector';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Local deterministic language detection (8 languages)', () => {
  it('uses htmlLang first when it is a supported language', () => {
    const detected = detectLanguageLocal({
      text: 'Hello world, this is a short sample.',
      htmlLang: 'fr-FR',
      activeLanguageCode: 'en',
    });
    expect(detected.code).toBe('fr');
    expect(detected.source).toBe('html');
  });

  it('detects Japanese by Unicode script (kana/kanji)', () => {
    const detected = detectLanguageLocal({
      text: '東京の朝はとても静かです。公園で本を読みます。',
      activeLanguageCode: 'en',
    });
    expect(detected.code).toBe('ja');
    expect(detected.source).toBe('local');
  });

  it('detects Arabic by Unicode script', () => {
    const detected = detectLanguageLocal({
      text: 'القراءة اليومية تفتح أبواب المعرفة.',
      activeLanguageCode: 'en',
    });
    expect(detected.code).toBe('ar');
    expect(detected.source).toBe('local');
  });

  it.each([
    ['en', 'The cat is on the table and it is very happy with the warm sun.'],
    ['fr', 'Le chat est sur la table et il est très content avec le soleil.'],
    ['de', 'Der Hund ist auf dem Tisch und er ist sehr müde.'],
    ['it', 'Il gatto è sulla tavola e lui è molto felice con il sole.'],
    ['pt', 'O gato está na mesa e ele é muito feliz com o sol.'],
    ['es', 'El gato está sobre la mesa y él es muy feliz con el sol.'],
  ] as const)('detects Latin-script language %s through stop words', (code, text) => {
    const detected = detectLanguageLocal({
      text,
      activeLanguageCode: code === 'en' ? 'es' : 'en',
    });
    expect(detected.code).toBe(code);
    expect(detected.source).toBe('local');
  });

  it('falls back to the active language when there is not enough signal', () => {
    const detected = detectLanguageLocal({
      text: 'xyzqv 12345',
      activeLanguageCode: 'es',
    });
    expect(detected.code).toBe('es');
    expect(detected.source).toBe('fallback');
  });

  it('exposes shared stop-word checks', () => {
    expect(isStopWord('the', 'en')).toBe(true);
    expect(isStopWord('luminous', 'en')).toBe(false);
    expect(isStopWord('de', 'es')).toBe(true);
  });
});

describe('Gemini language detection (REST fetch + zod)', () => {
  it('returns the Gemini result when the API responds with valid JSON', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');
    vi.stubEnv('GEMINI_LANG_MODEL', 'gemini-3.5-flash-lite');

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: '{"language":"fr","confidence":0.97}' }] } },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const detected = await detectLanguage({
      text: 'Bonjour tout le monde, ceci est un texte en français.',
      activeLanguageCode: 'en',
    });

    expect(detected.code).toBe('fr');
    expect(detected.source).toBe('gemini');
    expect(detected.confidence).toBeCloseTo(0.97);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('models/gemini-3.5-flash-lite:generateContent');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-gemini-key');
    const sentBody = JSON.parse(String(init.body)) as {
      generationConfig: { responseMimeType: string; responseSchema: { properties: { language: { enum: string[] } } } };
    };
    expect(sentBody.generationConfig.responseMimeType).toBe('application/json');
    expect(sentBody.generationConfig.responseSchema.properties.language.enum).toContain('ja');
  });

  it('falls back to local detection on HTTP 429 without throwing', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('rate limited', { status: 429 }))
    );

    const detected = await detectLanguage({
      text: 'Le chat est sur la table et il est très content avec le soleil.',
      activeLanguageCode: 'en',
    });
    expect(detected.source).not.toBe('gemini');
    expect(detected.code).toBe('fr');
  });

  it('falls back to local detection on timeout/abort', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');
    const abortError = new Error('The operation was aborted.');
    abortError.name = 'AbortError';
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abortError));

    const detected = await detectLanguage({
      text: 'The cat is on the table and it is very happy with the warm sun.',
      activeLanguageCode: 'es',
    });
    expect(detected.source).not.toBe('gemini');
    expect(detected.code).toBe('en');
  });

  it('uses local detection directly when GEMINI_API_KEY is missing', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const detected = await detectLanguage({
      text: 'El gato está sobre la mesa y él es muy feliz con el sol.',
      activeLanguageCode: 'en',
    });
    expect(detected.source).not.toBe('gemini');
    expect(detected.code).toBe('es');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
