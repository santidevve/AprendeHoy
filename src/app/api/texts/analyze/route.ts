import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { getProfileAndActiveLanguage } from '@/lib/data/repository';
import { generateAiJson } from '@/lib/geminiText';
import { resolveUserAiConfig } from '@/lib/userAiConfig';
import {
  detectLanguageLocal,
  LANGUAGE_INFO,
  SUPPORTED_LANGUAGE_CODES,
} from '@/lib/languageDetector';
import { CEFR_LEVELS, type CefrLevel } from '@/types/domain';

const MAX_FORMAT_CHARS = 4_500;

const analyzeSchema = z.object({
  text: z.string().trim().min(10, 'El texto es demasiado corto para analizar.').max(20_000),
  title: z.string().trim().max(180).optional(),
  htmlLang: z.string().trim().max(35).nullable().optional(),
  includeCleanup: z.boolean().optional().default(true),
});

const geminiAnalyzeSchema = z.object({
  language: z.enum(SUPPORTED_LANGUAGE_CODES),
  confidence: z.number().finite().min(0).max(1).optional(),
  suggestedLevel: z.enum(CEFR_LEVELS).optional(),
  suggestedTitle: z.string().trim().min(2).max(120).nullable().optional(),
  summaryEs: z.string().trim().min(6).max(280).nullable().optional(),
  keywords: z.array(z.string().trim().min(1).max(60)).max(8).optional(),
  formattedText: z.string().min(10).max(8_000).nullable().optional(),
});

function estimateLevelHeuristic(text: string): CefrLevel {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'A2';
  const avgWordLen =
    words.reduce((acc, w) => acc + w.replace(/[^\p{L}]/gu, '').length, 0) / words.length;
  if (avgWordLen >= 6.4) return 'C1';
  if (avgWordLen >= 5.6) return 'B2';
  if (avgWordLen >= 4.9) return 'B1';
  if (avgWordLen >= 4.2) return 'A2';
  return 'A1';
}

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = analyzeSchema.parse(await request.json());
    const { activeLanguage, languages } = await getProfileAndActiveLanguage(auth.user.id);

    const canFormat = payload.includeCleanup && payload.text.length <= MAX_FORMAT_CHARS;
    const sampleForAi = canFormat ? payload.text : payload.text.slice(0, 1_500);

    const prompt = [
      'Analiza el siguiente texto para una app de aprendizaje de idiomas (Vocaverso).',
      payload.title ? `Título actual: "${payload.title}".` : '',
      payload.htmlLang ? `Pista HTML lang: "${payload.htmlLang}".` : '',
      'Responde SOLO con JSON válido con esta estructura exacta:',
      `{"language":"en|fr|de|it|pt|ja|ar|es","confidence":0.95,"suggestedLevel":"A1|A2|B1|B2|C1|C2","suggestedTitle":"título breve en el idioma del texto o null","summaryEs":"resumen de 1 a 2 frases en español","keywords":["palabra1","palabra2"],${
        canFormat
          ? '"formattedText":"el texto original con saltos de línea/espacios limpios y párrafos naturales, SIN traducir ni resumir ni cambiar palabras"'
          : '"formattedText":null'
      }}`,
      'Incluye entre 5 y 8 keywords relevantes (no stop words).',
      canFormat
        ? 'En formattedText conserva el 100% del contenido e idioma original; solo corrige saltos de línea rotos típicos de .srt, PDF o copiar/pegar.'
        : '',
      'TEXTO:',
      '"""',
      sampleForAi,
      '"""',
    ]
      .filter(Boolean)
      .join('\n');

    const aiConfig = await resolveUserAiConfig(auth.user.id, auth.user.email);
    const ai = await generateAiJson(
      {
        prompt,
        schema: geminiAnalyzeSchema,
        temperature: 0.2,
        maxOutputTokens: canFormat ? 1_800 : 512,
        timeoutMs: canFormat ? 6_500 : 4_500,
      },
      aiConfig
    );

    if (!ai.ok) {
      const local = detectLanguageLocal({
        text: payload.text,
        htmlLang: payload.htmlLang ?? null,
        activeLanguageCode: activeLanguage.code,
      });
      const langRow = languages.find(
        (l) => l.code.toLowerCase() === local.code
      );
      return NextResponse.json({
        detectedLanguage: {
          ...local,
          languageId: langRow?.id ?? null,
        },
        differsFromActive: local.code !== activeLanguage.code.toLowerCase(),
        suggestedLevel: estimateLevelHeuristic(payload.text),
        suggestedTitle: null,
        summaryEs: null,
        keywords: [],
        formattedText: null,
        source: 'fallback',
      });
    }

    const langInfo = LANGUAGE_INFO[ai.data.language];
    const langRow = languages.find(
      (l) => l.code.toLowerCase() === langInfo.code
    );

    // Guardrail: only accept formattedText if length is close to original
    let safeFormattedText: string | null = null;
    if (canFormat && ai.data.formattedText) {
      const origLen = payload.text.length;
      const fmtLen = ai.data.formattedText.trim().length;
      if (fmtLen >= origLen * 0.7 && fmtLen <= origLen * 1.35) {
        const normalizedOrig = payload.text.trim();
        const normalizedFmt = ai.data.formattedText.trim();
        if (normalizedFmt !== normalizedOrig) {
          safeFormattedText = normalizedFmt;
        }
      }
    }

    return NextResponse.json({
      detectedLanguage: {
        ...langInfo,
        confidence: ai.data.confidence ?? 0.9,
        source: 'gemini' as const,
        languageId: langRow?.id ?? null,
      },
      differsFromActive: langInfo.code !== activeLanguage.code.toLowerCase(),
      suggestedLevel: ai.data.suggestedLevel ?? null,
      suggestedTitle: ai.data.suggestedTitle ?? null,
      summaryEs: ai.data.summaryEs ?? null,
      keywords: (ai.data.keywords ?? []).slice(0, 8),
      formattedText: safeFormattedText,
      source: 'gemini',
    });
  } catch (error) {
    return handleApiError(error, 'No se pudo analizar el texto con Google AI Studio.');
  }
}
