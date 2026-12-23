import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  deriveMasteryLevel,
  isMasteryLevel,
  masteryLevelToStatus,
  statusToDefaultMasteryLevel,
} from '@/lib/mastery';
import {
  buildTeacherSystemInstruction,
  getFallbackMission,
  normalizeWordForMatch,
  TEACHER_QUICK_ACTIONS,
} from '@/lib/teacherPrompt';
import { POST as preparePOST } from '@/app/api/teacher/prepare/route';
import { POST as feedbackPOST } from '@/app/api/teacher/feedback/route';
import { POST as analyzePOST } from '@/app/api/texts/analyze/route';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('1–5 Mastery helpers', () => {
  it('maps 1-5 levels cleanly to canonical status values', () => {
    expect(masteryLevelToStatus(1)).toBe('new');
    expect(masteryLevelToStatus(2)).toBe('learning');
    expect(masteryLevelToStatus(3)).toBe('learning');
    expect(masteryLevelToStatus(4)).toBe('learning');
    expect(masteryLevelToStatus(5)).toBe('known');
  });

  it('provides safe defaults and validation', () => {
    expect(statusToDefaultMasteryLevel('new')).toBe(1);
    expect(statusToDefaultMasteryLevel('learning')).toBe(3);
    expect(statusToDefaultMasteryLevel('known')).toBe(5);
    expect(isMasteryLevel(3)).toBe(true);
    expect(isMasteryLevel(6)).toBe(false);
    expect(deriveMasteryLevel({ status: 'learning', repetitions: 3 })).toBe(4);
    expect(deriveMasteryLevel({ status: 'new', mastery_level: 2 })).toBe(2);
  });
});

describe('Teacher AI mission & feedback helpers', () => {
  it('injects dynamic mission and immediate correction into systemInstruction', () => {
    const mission = getFallbackMission('cafe', null, 0);
    const prompt = buildTeacherSystemInstruction({
      languageName: 'Francés',
      nativeName: 'Français',
      level: 'B1',
      nativeLanguageName: 'Español',
      scenario: 'cafe',
      keywords: ['croissant', 'addition'],
      mission,
    });

    expect(prompt).toContain('IMMEDIATE CORRECTION');
    expect(prompt).toContain(mission.title);
    expect(prompt).toContain('croissant, addition');
  });

  it('includes both Spanish and target-language hint quick actions', () => {
    expect(TEACHER_QUICK_ACTIONS.hint_es.prompt).toContain('español');
    expect(TEACHER_QUICK_ACTIONS.hint_target.prompt).toContain('mismo idioma');
    expect(normalizeWordForMatch('Café, très bien!')).toBe('cafe tres bien');
  });

  it('POST /api/teacher/prepare falls back cleanly without GEMINI_API_KEY', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const res = await preparePOST(
      new Request('http://localhost/api/teacher/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario: 'interview', seed: 1 }),
      })
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as { mission: { source: string; steps: string[] } };
    expect(data.mission.source).toBe('fallback');
    expect(data.mission.steps).toHaveLength(3);
  });

  it('POST /api/teacher/prepare returns Gemini mission when API responds validly', async () => {
    vi.stubEnv('TEACHER_OWNER_EMAILS', 'demo@vocaverso.app');
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      mission: {
                        title: 'Reserva en hotel boutique',
                        summary: 'Confirma tu reserva y pide un cambio de habitación.',
                        steps: [
                          'Saluda y da tu nombre.',
                          'Pide una habitación más tranquila.',
                          'Confirma el horario del desayuno.',
                        ],
                      },
                      suggestedKeywords: ['reservation', 'breakfast', 'quiet'],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await preparePOST(
      new Request('http://localhost/api/teacher/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario: 'cafe', customTopic: 'hotel' }),
      })
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      mission: { source: string; title: string };
      suggestedKeywords: string[];
    };
    expect(data.mission.source).toBe('gemini');
    expect(data.mission.title).toBe('Reserva en hotel boutique');
    expect(data.suggestedKeywords).toContain('reservation');
  });

  it('POST /api/teacher/feedback returns structured Gemini feedback', async () => {
    vi.stubEnv('TEACHER_OWNER_EMAILS', 'demo@vocaverso.app');
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      errors: [
                        {
                          said: 'I goed home',
                          better: 'I went home',
                          explanation: 'Go es irregular en pasado.',
                        },
                      ],
                      usefulPhrases: [
                        { term: 'on my way', translation: 'de camino' },
                      ],
                      encouragement: 'Muy buen ritmo y pronunciación.',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await feedbackPOST(
      new Request('http://localhost/api/teacher/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: [{ role: 'user', text: 'Yesterday I goed home early.' }],
          keywords: ['home'],
        }),
      })
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      feedback: {
        source: string;
        errors: Array<{ better: string }>;
        usefulPhrases: Array<{ term: string }>;
      };
    };
    expect(data.feedback.source).toBe('gemini');
    expect(data.feedback.errors[0]?.better).toBe('I went home');
    expect(data.feedback.usefulPhrases[0]?.term).toBe('on my way');
  });
});

describe('POST /api/texts/analyze', () => {
  it('falls back cleanly without GEMINI_API_KEY', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const res = await analyzePOST(
      new Request('http://localhost/api/texts/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: 'Bonjour, je voudrais un café et un croissant pour le petit déjeuner.',
        }),
      })
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      source: string;
      detectedLanguage: { code: string };
      suggestedLevel: string | null;
    };
    expect(data.source).toBe('fallback');
    expect(data.detectedLanguage.code).toBe('fr');
    expect(data.suggestedLevel).toBeTruthy();
  });

  it('returns full Gemini analysis including safe formattedText cleanup', async () => {
    vi.stubEnv('TEACHER_OWNER_EMAILS', 'demo@vocaverso.app');
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key');
    const broken = 'Hello world\nthis is a broken\nline from a subtitle file.';
    const cleaned = 'Hello world this is a broken line from a subtitle file.';

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      language: 'en',
                      confidence: 0.98,
                      suggestedLevel: 'A2',
                      suggestedTitle: 'Subtitle Test',
                      summaryEs: 'Ejemplo corto de subtítulo en inglés.',
                      keywords: ['world', 'broken', 'subtitle'],
                      formattedText: cleaned,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await analyzePOST(
      new Request('http://localhost/api/texts/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: broken, includeCleanup: true }),
      })
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      source: string;
      suggestedLevel: string;
      summaryEs: string;
      keywords: string[];
      formattedText: string;
    };
    expect(data.source).toBe('gemini');
    expect(data.suggestedLevel).toBe('A2');
    expect(data.summaryEs).toContain('subtítulo');
    expect(data.keywords).toContain('subtitle');
    expect(data.formattedText).toBe(cleaned);
  });
});
