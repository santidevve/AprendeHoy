import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { createText, getProfileAndActiveLanguage } from '@/lib/data/repository';
import { detectLanguage } from '@/lib/languageDetector';
import { enforceDailyRateLimit } from '@/lib/rateLimit';
import { countWords } from '@/lib/tokenizer';
import { importArticleFromUrl } from '@/lib/urlImporter';
import { CEFR_LEVELS } from '@/types/domain';

const importUrlSchema = z.object({
  url: z.string().trim().min(4, 'Ingresa una URL válida.'),
  save: z.boolean().optional().default(false),
  level: z.enum(CEFR_LEVELS).optional(),
  languageId: z.number().int().positive().optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = importUrlSchema.parse(await request.json());
    await enforceDailyRateLimit(auth.user.id, 'url_imports');

    const article = await importArticleFromUrl(payload.url);
    const { activeLanguage, languages } = await getProfileAndActiveLanguage(auth.user.id);
    const targetLang =
      (payload.languageId
        ? languages.find((l) => l.id === payload.languageId)
        : undefined) ??
      languages.find((l) => l.id === activeLanguage.languageId);
    const targetCode = targetLang?.code ?? activeLanguage.code;

    const detected = await detectLanguage({
      text: article.body,
      htmlLang: article.htmlLang ?? null,
      activeLanguageCode: targetCode,
    });
    const detectedRow = languages.find(
      (lang) => lang.code.toLowerCase() === detected.code
    );

    const wordCount = countWords(article.body, targetCode);

    if (payload.save) {
      const created = await createText(auth.user.id, {
        languageId: targetLang?.id ?? activeLanguage.languageId,
        title: article.title,
        body: article.body,
        level: payload.level ?? activeLanguage.level,
        source: 'url',
        sourceUrl: article.sourceUrl,
        wordCount,
      });
      return NextResponse.json(
        {
          article,
          text: created,
          wordCount,
          detectedLanguage: detected,
          detectedLanguageId: detectedRow?.id ?? null,
        },
        { status: 201 }
      );
    }

    return NextResponse.json({
      article,
      wordCount,
      detectedLanguage: detected,
      detectedLanguageId: detectedRow?.id ?? null,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudo importar el artículo desde la URL.');
  }
}
