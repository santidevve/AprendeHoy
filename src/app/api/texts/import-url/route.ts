import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { createText, getProfileAndActiveLanguage } from '@/lib/data/repository';
import { enforceDailyRateLimit } from '@/lib/rateLimit';
import { countWords } from '@/lib/tokenizer';
import { importArticleFromUrl } from '@/lib/urlImporter';
import { CEFR_LEVELS } from '@/types/domain';

const importUrlSchema = z.object({
  url: z.string().trim().min(4, 'Ingresa una URL válida.'),
  save: z.boolean().optional().default(false),
  level: z.enum(CEFR_LEVELS).optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = importUrlSchema.parse(await request.json());
    await enforceDailyRateLimit(auth.user.id, 'url_imports');

    const article = await importArticleFromUrl(payload.url);
    const { activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);
    const wordCount = countWords(article.body, activeLanguage.code);

    if (payload.save) {
      const created = await createText(auth.user.id, {
        languageId: activeLanguage.languageId,
        title: article.title,
        body: article.body,
        level: payload.level ?? activeLanguage.level,
        source: 'url',
        sourceUrl: article.sourceUrl,
        wordCount,
      });
      return NextResponse.json({ article, text: created, wordCount }, { status: 201 });
    }

    return NextResponse.json({ article, wordCount });
  } catch (error) {
    return handleApiError(error, 'No se pudo importar el artículo desde la URL.');
  }
}
