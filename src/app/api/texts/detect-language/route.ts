import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { getProfileAndActiveLanguage } from '@/lib/data/repository';
import { detectLanguage } from '@/lib/languageDetector';

const detectSchema = z.object({
  text: z.string().trim().min(1, 'El texto es demasiado corto para detectar el idioma.').max(5000),
  htmlLang: z.string().trim().max(35).nullable().optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = detectSchema.parse(await request.json());
    const { activeLanguage, languages } = await getProfileAndActiveLanguage(auth.user.id);

    const detected = await detectLanguage({
      text: payload.text,
      htmlLang: payload.htmlLang ?? null,
      activeLanguageCode: activeLanguage.code,
    });

    const languageRow = languages.find(
      (lang) => lang.code.toLowerCase() === detected.code
    );

    return NextResponse.json({
      detectedLanguage: {
        ...detected,
        languageId: languageRow?.id ?? null,
      },
      differsFromActive: detected.code !== activeLanguage.code.toLowerCase(),
      activeLanguageId: activeLanguage.languageId,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudo detectar el idioma del texto.');
  }
}
