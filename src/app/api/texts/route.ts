import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  createText,
  getProfileAndActiveLanguage,
  listTexts,
} from '@/lib/data/repository';
import { detectLanguage } from '@/lib/languageDetector';
import { countWords } from '@/lib/tokenizer';
import { CEFR_LEVELS, TEXT_SOURCES, type CefrLevel, type TextSource } from '@/types/domain';

const createTextSchema = z.object({
  title: z.string().trim().min(2, 'El título debe tener al menos 2 caracteres.').max(180),
  body: z.string().trim().min(20, 'El texto debe tener al menos 20 caracteres.').max(120_000),
  level: z.enum(CEFR_LEVELS),
  source: z.enum(TEXT_SOURCES).default('manual'),
  sourceUrl: z.string().url().nullable().optional(),
  languageId: z.number().int().positive().optional(),
});

export async function GET(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const { activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);
    const url = new URL(request.url);
    const levelParam = url.searchParams.get('level');
    const sourceParam = url.searchParams.get('source');
    const q = url.searchParams.get('q')?.trim() || undefined;
    const allLanguages = url.searchParams.get('all') === '1';

    const level =
      levelParam && CEFR_LEVELS.includes(levelParam as CefrLevel)
        ? (levelParam as CefrLevel)
        : undefined;
    const source =
      sourceParam && TEXT_SOURCES.includes(sourceParam as TextSource)
        ? (sourceParam as TextSource)
        : undefined;

    const texts = await listTexts(auth.user.id, {
      languageId: allLanguages ? undefined : activeLanguage.languageId,
      level,
      source,
      q,
    });

    return NextResponse.json({ texts, activeLanguage });
  } catch (error) {
    return handleApiError(error, 'No se pudieron obtener las lecturas.');
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = createTextSchema.parse(await request.json());
    const { activeLanguage, languages } = await getProfileAndActiveLanguage(auth.user.id);
    const targetLang =
      (payload.languageId
        ? languages.find((l) => l.id === payload.languageId)
        : undefined) ??
      languages.find((l) => l.id === activeLanguage.languageId);

    const languageId = targetLang?.id ?? activeLanguage.languageId;
    const langCode = targetLang?.code ?? activeLanguage.code;
    const wordCount = countWords(payload.body, langCode);

    const detected = await detectLanguage({
      text: payload.body,
      activeLanguageCode: langCode,
    });
    const detectedRow = languages.find(
      (lang) => lang.code.toLowerCase() === detected.code
    );

    const created = await createText(auth.user.id, {
      languageId,
      title: payload.title,
      body: payload.body,
      level: payload.level,
      source: payload.source,
      sourceUrl: payload.sourceUrl ?? null,
      wordCount,
    });

    return NextResponse.json(
      {
        text: created,
        detectedLanguage: detected,
        detectedLanguageId: detectedRow?.id ?? null,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error, 'No se pudo guardar la lectura.');
  }
}
