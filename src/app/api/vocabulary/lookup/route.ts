import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  getProfileAndActiveLanguage,
  lookupOrCacheTerm,
} from '@/lib/data/repository';
import { fetchExternalDictionary } from '@/lib/dictionary';
import { enforceDailyRateLimit } from '@/lib/rateLimit';
import { normalizeTerm } from '@/lib/tokenizer';

const lookupSchema = z.object({
  term: z.string().trim().min(1).max(160),
  languageId: z.number().int().positive().optional(),
  contextSentence: z.string().trim().max(400).optional(),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = lookupSchema.parse(await request.json());
    const { profile, activeLanguage, languages } = await getProfileAndActiveLanguage(auth.user.id);

    const sourceLang =
      (payload.languageId
        ? languages.find((l) => l.id === payload.languageId)
        : undefined) ??
      languages.find((l) => l.id === activeLanguage.languageId);

    const languageId = sourceLang?.id ?? activeLanguage.languageId;
    const sourceLangCode = sourceLang?.code ?? activeLanguage.code;
    const targetLangCode = profile.native_language_code || 'es';
    const normalized = normalizeTerm(payload.term, sourceLangCode);

    if (!normalized) {
      return NextResponse.json(
        { error: 'Selecciona una palabra o frase válida.' },
        { status: 400 }
      );
    }

    const result = await lookupOrCacheTerm({
      userId: auth.user.id,
      languageId,
      normalizedTerm: normalized,
      displayTerm: payload.term.trim(),
      targetLangCode,
      onCacheMiss: async () => {
        await enforceDailyRateLimit(auth.user.id, 'translation_lookups');
        return fetchExternalDictionary({
          term: payload.term.trim(),
          sourceLangCode,
          targetLangCode,
          contextSentence: payload.contextSentence,
        });
      },
    });

    return NextResponse.json({
      term: result.term,
      userVocabulary: result.userVocabulary,
      cacheHit: result.cacheHit,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudo consultar el diccionario.');
  }
}
