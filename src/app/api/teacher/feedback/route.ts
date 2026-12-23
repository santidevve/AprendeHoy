import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { getProfileAndActiveLanguage } from '@/lib/data/repository';
import { generateAiJson } from '@/lib/geminiText';
import { resolveUserAiConfig } from '@/lib/userAiConfig';
import { getLanguageInfo } from '@/lib/languageDetector';
import type { TeacherFeedback } from '@/lib/teacherPrompt';

const feedbackRequestSchema = z.object({
  transcript: z
    .array(
      z.object({
        role: z.enum(['user', 'teacher']),
        text: z.string().trim().min(1).max(2000),
      })
    )
    .max(120),
  keywords: z.array(z.string().trim().max(80)).max(12).optional().default([]),
});

const geminiFeedbackSchema = z.object({
  errors: z
    .array(
      z.object({
        said: z.string().min(1).max(160),
        better: z.string().min(1).max(160),
        explanation: z.string().min(1).max(200),
      })
    )
    .max(3),
  usefulPhrases: z
    .array(
      z.object({
        term: z.string().min(1).max(100),
        translation: z.string().min(1).max(120),
      })
    )
    .max(3),
  encouragement: z.string().min(1).max(220),
});

function buildFallbackFeedback(): TeacherFeedback {
  return {
    errors: [],
    usefulPhrases: [],
    encouragement:
      'Buena sesión de práctica oral. Intenta repetir tus palabras objetivo en voz alta cada día.',
    source: 'fallback',
  };
}

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = feedbackRequestSchema.parse(await request.json());
    const userLines = payload.transcript.filter((line) => line.role === 'user');
    if (userLines.length === 0) {
      return NextResponse.json({ feedback: buildFallbackFeedback() });
    }

    const { activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);
    const languageInfo = getLanguageInfo(activeLanguage.code);

    const formattedTranscript = payload.transcript
      .slice(-40)
      .map((line) => `${line.role === 'user' ? 'ALUMNO' : 'TEACHER'}: ${line.text}`)
      .join('\n');

    const prompt = [
      `Analiza esta transcripción de una clase oral de ${languageInfo.name} (${languageInfo.code}) nivel CEFR ${activeLanguage.level} para un alumno hispanohablante.`,
      payload.keywords.length > 0
        ? `Palabras objetivo practicadas: ${payload.keywords.join(', ')}.`
        : '',
      'Transcripción:',
      formattedTranscript,
      '',
      'Responde SOLO con JSON válido con esta estructura exacta:',
      '{"errors":[{"said":"...","better":"...","explanation":"explicación breve en español"}],"usefulPhrases":[{"term":"expresión en idioma objetivo","translation":"traducción al español"}],"encouragement":"1 frase motivadora breve en español"}',
      'Máximo 3 errores reales del ALUMNO y máximo 3 frases útiles para guardar en su repaso SRS.',
    ]
      .filter(Boolean)
      .join('\n');

    const aiConfig = await resolveUserAiConfig(auth.user.id, auth.user.email);
    const ai = await generateAiJson(
      {
        prompt,
        schema: geminiFeedbackSchema,
        temperature: 0.4,
        maxOutputTokens: 600,
        timeoutMs: 6_000,
      },
      aiConfig
    );

    if (!ai.ok) {
      return NextResponse.json({ feedback: buildFallbackFeedback() });
    }

    const feedback: TeacherFeedback = {
      ...ai.data,
      source: 'gemini',
    };

    return NextResponse.json({ feedback });
  } catch (error) {
    return handleApiError(error, 'No se pudo generar el feedback del Teacher Virtual.');
  }
}
