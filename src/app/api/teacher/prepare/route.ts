import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  getProfileAndActiveLanguage,
  getTextById,
  getVocabularyMapForLanguage,
} from '@/lib/data/repository';
import { generateAiJson } from '@/lib/geminiText';
import { resolveUserAiConfig } from '@/lib/userAiConfig';
import { getLanguageInfo } from '@/lib/languageDetector';
import { selectLearningKeywords } from '@/lib/teacherKeywords';
import {
  getFallbackMission,
  TEACHER_SCENARIOS,
  type TeacherMission,
} from '@/lib/teacherPrompt';
import { rankWordsInText } from '@/lib/wordPriority';

const prepareSchema = z.object({
  scenario: z.enum(TEACHER_SCENARIOS).default('free'),
  textId: z.string().trim().uuid().optional(),
  customTopic: z.string().trim().max(140).optional(),
  seed: z.number().int().optional(),
  existingKeywords: z.array(z.string().trim().max(80)).max(20).optional(),
});

const geminiPrepareSchema = z.object({
  mission: z.object({
    title: z.string().min(3).max(90),
    summary: z.string().min(8).max(220),
    steps: z.tuple([
      z.string().min(4).max(140),
      z.string().min(4).max(140),
      z.string().min(4).max(140),
    ]),
  }),
  suggestedKeywords: z.array(z.string().trim().min(1).max(60)).max(8).optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = prepareSchema.parse(await request.json());
    const { activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);

    let textTitle: string | null = null;
    let languageCode = activeLanguage.code;
    let baseKeywords: string[] = [];

    if (payload.textId) {
      const text = await getTextById(auth.user.id, payload.textId);
      if (text) {
        textTitle = text.title;
        languageCode = text.languageCode;
        baseKeywords = rankWordsInText({
          body: text.body,
          languageCode: text.languageCode,
          limit: 6,
        }).map((w) => w.displayTerm);
      }
    }

    if (baseKeywords.length < 4) {
      const vocabMap = await getVocabularyMapForLanguage(
        auth.user.id,
        activeLanguage.languageId
      );
      const learningWords = selectLearningKeywords(vocabMap, 6);
      for (const word of learningWords) {
        if (baseKeywords.length >= 6) break;
        if (!baseKeywords.some((k) => k.toLowerCase() === word.toLowerCase())) {
          baseKeywords.push(word);
        }
      }
    }

    const fallbackMission = getFallbackMission(
      payload.scenario,
      textTitle,
      payload.seed ?? Date.now()
    );

    const languageInfo = getLanguageInfo(languageCode);
    const avoid = new Set(
      (payload.existingKeywords ?? []).map((w) => w.toLowerCase())
    );

    const prompt = [
      `Genera una misión de roleplay dinámica y 6 palabras clave sugeridas en ${languageInfo.name} (${languageInfo.code}) para un estudiante hispanohablante de nivel CEFR ${activeLanguage.level}.`,
      `Escenario: ${payload.scenario}.`,
      payload.customTopic ? `Tema personalizado: ${payload.customTopic}.` : '',
      textTitle ? `Lectura de contexto: "${textTitle}".` : '',
      avoid.size > 0
        ? `Evita repetir estas palabras ya seleccionadas: ${Array.from(avoid).join(', ')}.`
        : '',
      'Responde SOLO con JSON válido con esta estructura exacta:',
      '{"mission":{"title":"...","summary":"...","steps":["paso 1","paso 2","paso 3"]},"suggestedKeywords":["palabra1","palabra2"]}',
      'La misión (title, summary, steps) debe estar en español claro y conciso. Las palabras clave (suggestedKeywords) en el idioma objetivo.',
    ]
      .filter(Boolean)
      .join('\n');

    const aiConfig = await resolveUserAiConfig(auth.user.id, auth.user.email);
    const ai = await generateAiJson(
      {
        prompt,
        schema: geminiPrepareSchema,
        temperature: 0.9,
        maxOutputTokens: 512,
        timeoutMs: 4_500,
      },
      aiConfig
    );

    if (!ai.ok) {
      return NextResponse.json({
        mission: fallbackMission,
        suggestedKeywords: baseKeywords,
        textTitle,
      });
    }

    const mission: TeacherMission = {
      ...ai.data.mission,
      source: 'gemini',
    };

    const mergedKeywords = [...baseKeywords];
    for (const kw of ai.data.suggestedKeywords ?? []) {
      if (mergedKeywords.length >= 8) break;
      if (!mergedKeywords.some((k) => k.toLowerCase() === kw.toLowerCase())) {
        mergedKeywords.push(kw);
      }
    }

    return NextResponse.json({
      mission,
      suggestedKeywords: mergedKeywords,
      textTitle,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudo preparar la misión del Teacher Virtual.');
  }
}
