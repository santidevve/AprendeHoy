import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  getProfileAndActiveLanguage,
  getTextById,
  getVocabularyMapForLanguage,
} from '@/lib/data/repository';
import {
  createLiveEphemeralToken,
  GeminiLiveTokenError,
  getLiveModel,
} from '@/lib/geminiLiveServer';
import { getLanguageInfo } from '@/lib/languageDetector';
import { enforceDailyRateLimit } from '@/lib/rateLimit';
import {
  buildTeacherSystemInstruction,
  DEFAULT_LIVE_VOICE,
  LIVE_VOICES,
  MAX_TEACHER_SESSION_SECONDS,
  TEACHER_SCENARIOS,
} from '@/lib/teacherPrompt';
import { selectLearningKeywords } from '@/lib/teacherKeywords';
import { rankWordsInText } from '@/lib/wordPriority';

const teacherTokenSchema = z.object({
  scenario: z.enum(TEACHER_SCENARIOS).default('free'),
  voice: z.enum(LIVE_VOICES).optional(),
  textId: z.string().trim().uuid('El identificador de la lectura no es válido.').optional(),
  keywords: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  mission: z
    .object({
      title: z.string().min(1).max(120),
      summary: z.string().min(1).max(260),
      steps: z.tuple([
        z.string().min(1).max(160),
        z.string().min(1).max(160),
        z.string().min(1).max(160),
      ]),
      source: z.enum(['gemini', 'fallback']).optional().default('fallback'),
    })
    .optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = teacherTokenSchema.parse(await request.json());

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'El Teacher Virtual todavía no está configurado. Añade la variable GEMINI_API_KEY en el servidor (clave gratuita de Google AI Studio) y vuelve a intentarlo.',
          code: 'GEMINI_NOT_CONFIGURED',
        },
        { status: 503 }
      );
    }

    const { profile, activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);

    let languageCode = activeLanguage.code;
    let keywords: string[] = (payload.keywords ?? []).slice(0, 8);

    if (payload.textId) {
      const text = await getTextById(auth.user.id, payload.textId);
      if (!text) {
        return NextResponse.json(
          { error: 'Lectura no encontrada o sin permiso.' },
          { status: 404 }
        );
      }
      languageCode = text.languageCode;
      if (keywords.length === 0) {
        keywords = rankWordsInText({
          body: text.body,
          languageCode: text.languageCode,
          limit: 8,
        }).map((word) => word.displayTerm);
      }
    } else if (keywords.length === 0) {
      const vocabMap = await getVocabularyMapForLanguage(
        auth.user.id,
        activeLanguage.languageId
      );
      keywords = selectLearningKeywords(vocabMap, 8);
    }

    await enforceDailyRateLimit(auth.user.id, 'live_teacher_sessions');

    const languageInfo = getLanguageInfo(languageCode);
    const nativeLanguageInfo = getLanguageInfo(profile.native_language_code || 'es');
    const voice = payload.voice ?? DEFAULT_LIVE_VOICE;
    const model = getLiveModel();

    const systemInstruction = buildTeacherSystemInstruction({
      languageName: languageInfo.name,
      nativeName: languageInfo.nativeName,
      level: activeLanguage.level,
      nativeLanguageName: nativeLanguageInfo.name,
      scenario: payload.scenario,
      keywords,
      mission: payload.mission ?? null,
    });

    const tokenData = await createLiveEphemeralToken({
      apiKey,
      model,
      voice,
      systemInstruction,
      languageCode: languageInfo.code,
    });

    return NextResponse.json({
      ...tokenData,
      voice,
      scenario: payload.scenario,
      keywords,
      language: languageInfo,
      level: activeLanguage.level,
      maxSessionSeconds: MAX_TEACHER_SESSION_SECONDS,
    });
  } catch (error) {
    if (error instanceof GeminiLiveTokenError) {
      return NextResponse.json(
        {
          error:
            'No se pudo iniciar la sesión de voz con Gemini Live. Inténtalo de nuevo en unos segundos.',
        },
        { status: error.status }
      );
    }
    return handleApiError(error, 'No se pudo iniciar la sesión del Teacher Virtual.');
  }
}
