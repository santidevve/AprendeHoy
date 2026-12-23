import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST as teacherTokenPost } from '@/app/api/teacher/token/route';
import { DEMO_TEXT_IDS } from '@/lib/data/demoStore';
import { buildTeacherSystemInstruction } from '@/lib/teacherPrompt';
import { selectLearningKeywords } from '@/lib/teacherKeywords';
import type { VocabMapEntry } from '@/types/domain';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function makeRequest(body: unknown): Request {
  return new Request('http://localhost:3000/api/teacher/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function makeVocabEntry(overrides: Partial<VocabMapEntry>): VocabMapEntry {
  return {
    userVocabularyId: 'uv-1',
    vocabularyTermId: 't-1',
    normalizedTerm: 'word',
    displayTerm: 'word',
    status: 'learning',
    customNote: null,
    translation: 'palabra',
    phonetic: null,
    partOfSpeech: null,
    explanation: null,
    example: null,
    source: 'manual',
    ...overrides,
  };
}

describe('Teacher system instruction builder', () => {
  it('includes language, CEFR level, scenario and priority keywords', () => {
    const prompt = buildTeacherSystemInstruction({
      languageName: 'Francés',
      nativeName: 'Français',
      level: 'B1',
      nativeLanguageName: 'Español',
      scenario: 'cafe',
      keywords: ['boulangerie', 'commande', 'addition'],
    });

    expect(prompt).toContain('Francés (Français)');
    expect(prompt).toContain('Learner level (CEFR): B1');
    expect(prompt).toContain('café');
    expect(prompt).toContain('boulangerie, commande, addition');
    expect(prompt).toContain('at least 5');
  });

  it('selects learning keywords sorted by SM-2 fragility', () => {
    const map: Record<string, VocabMapEntry> = {
      stable: makeVocabEntry({
        normalizedTerm: 'stable',
        displayTerm: 'stable',
        easeFactor: 2.6,
        intervalDays: 12,
      }),
      fragile: makeVocabEntry({
        normalizedTerm: 'fragile',
        displayTerm: 'fragile',
        easeFactor: 1.8,
        intervalDays: 1,
      }),
      known: makeVocabEntry({
        normalizedTerm: 'known',
        displayTerm: 'known',
        status: 'known',
        easeFactor: 2.5,
        intervalDays: 30,
      }),
    };
    const keywords = selectLearningKeywords(map, 8);
    expect(keywords).toEqual(['fragile', 'stable']);
  });
});

describe('POST /api/teacher/token', () => {
  it('validates the payload and rejects unknown scenario or voice with 400', async () => {
    const invalidScenario = await teacherTokenPost(makeRequest({ scenario: 'karaoke' }));
    expect(invalidScenario.status).toBe(400);
    const invalidVoice = await teacherTokenPost(makeRequest({ voice: 'NotARealVoice' }));
    expect(invalidVoice.status).toBe(400);
  });

  it('returns a clean 403 in Spanish when no user API key is configured', async () => {
    vi.stubEnv('TEACHER_OWNER_EMAILS', '');
    vi.stubEnv('GEMINI_API_KEY', 'server-key-not-for-others');
    const response = await teacherTokenPost(makeRequest({ scenario: 'free', voice: 'Kore' }));
    expect(response.status).toBe(403);
    const data = (await response.json()) as { error: string; code: string };
    expect(data.code).toBe('USER_API_KEY_REQUIRED');
    expect(data.error).toMatch(/Teacher Virtual/);
  });

  it('mints an ephemeral token server-side and never exposes GEMINI_API_KEY', async () => {
    vi.stubEnv('TEACHER_OWNER_EMAILS', 'demo@vocaverso.app');
    vi.stubEnv('GEMINI_API_KEY', 'super-secret-server-key');
    vi.stubEnv('GEMINI_LIVE_MODEL', 'gemini-live-1');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ name: 'auth_tokens/ephemeral-123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await teacherTokenPost(makeRequest({ scenario: 'cafe', voice: 'Puck' }));
    expect(response.status).toBe(200);
    const data = (await response.json()) as {
      token: string;
      model: string;
      voice: string;
      scenario: string;
      keywords: string[];
      maxSessionSeconds: number;
    };

    expect(data.token).toBe('auth_tokens/ephemeral-123');
    expect(data.model).toBe('gemini-live-1');
    expect(data.voice).toBe('Puck');
    expect(data.scenario).toBe('cafe');
    expect(data.maxSessionSeconds).toBe(900);
    expect(Array.isArray(data.keywords)).toBe(true);
    expect(JSON.stringify(data)).not.toContain('super-secret-server-key');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/auth_tokens');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'super-secret-server-key'
    );

    const sent = JSON.parse(String(init.body)) as {
      uses: number;
      expireTime: string;
      newSessionExpireTime: string;
      bidiGenerateContentSetup: {
        model: string;
        generationConfig: {
          responseModalities: string[];
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: string } } };
        };
        systemInstruction: { parts: { text: string }[] };
        inputAudioTranscription: Record<string, unknown>;
        outputAudioTranscription: Record<string, unknown>;
      };
    };
    expect(sent.uses).toBe(1);
    expect(Date.parse(sent.expireTime)).toBeGreaterThan(Date.now());
    expect(sent.bidiGenerateContentSetup.model).toBe('models/gemini-live-1');
    expect(sent.bidiGenerateContentSetup.generationConfig.responseModalities).toEqual(['AUDIO']);
    expect(
      sent.bidiGenerateContentSetup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig
        .voiceName
    ).toBe('Puck');
    expect(sent.bidiGenerateContentSetup.systemInstruction.parts[0].text).toContain(
      'Learner level (CEFR): B1'
    );
    expect(sent.bidiGenerateContentSetup.inputAudioTranscription).toBeDefined();
    expect(sent.bidiGenerateContentSetup.outputAudioTranscription).toBeDefined();
  });

  it('injects the reading priority words when textId is provided', async () => {
    vi.stubEnv('TEACHER_OWNER_EMAILS', 'demo@vocaverso.app');
    vi.stubEnv('GEMINI_API_KEY', 'server-key-2');
    vi.stubEnv('GEMINI_LIVE_MODEL', 'gemini-live-1');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ name: 'auth_tokens/reading-456' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const response = await teacherTokenPost(
      makeRequest({
        scenario: 'reading',
        voice: 'Kore',
        textId: DEMO_TEXT_IDS.englishDeepReading,
      })
    );
    expect(response.status).toBe(200);
    const data = (await response.json()) as { keywords: string[] };
    expect(data.keywords.length).toBeGreaterThan(0);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sent = JSON.parse(String(init.body)) as {
      bidiGenerateContentSetup: { systemInstruction: { parts: { text: string }[] } };
    };
    const prompt = sent.bidiGenerateContentSetup.systemInstruction.parts[0].text;
    expect(prompt).toContain(data.keywords[0]);
    expect(prompt).toContain('reading');
  });

  it('returns 404 when textId does not belong to the user', async () => {
    vi.stubEnv('TEACHER_OWNER_EMAILS', 'demo@vocaverso.app');
    vi.stubEnv('GEMINI_API_KEY', 'server-key-3');
    const response = await teacherTokenPost(
      makeRequest({
        scenario: 'reading',
        textId: '99999999-9999-4999-8999-999999999999',
      })
    );
    expect(response.status).toBe(404);
  });
});
