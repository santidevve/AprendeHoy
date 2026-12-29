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
  term: z.string().trim().min(1).max(500),
  languageId: z.number().int().positive().optional(),
  contextSentence: z.string().trim().max(600).optional(),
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
    const cleanDisplay = payload.term.trim();
    const normalized = normalizeTerm(cleanDisplay, sourceLangCode);

    if (!normalized) {
      return NextResponse.json(
        { error: 'Selecciona una palabra o frase válida.' },
        { status: 400 }
      );
    }

    // Long sentences (>160 chars) are translated directly without polluting
    // the vocabulary_terms word cache (which enforces <=200 chars).
    if (cleanDisplay.length > 160 || normalized.length > 160) {
      await enforceDailyRateLimit(auth.user.id, 'translation_lookups');
      const external = await fetchExternalDictionary({
        term: cleanDisplay,
        sourceLangCode,
        targetLangCode,
        contextSentence: payload.contextSentence,
      });
      const translation = external?.translation?.trim() || '';
      return NextResponse.json({
        translation,
        term: {
          id: '',
          language_id: languageId,
          normalized_term: normalized.slice(0, 160),
          display_term: cleanDisplay,
          target_lang_code: targetLangCode,
          phonetic: external?.phonetic ?? null,
          part_of_speech: external?.partOfSpeech ?? null,
          cached_translation: translation,
          cached_explanation: external?.explanation ?? null,
          cached_example: external?.example ?? null,
          source: external?.source ?? 'mymemory',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        userVocabulary: null,
        cacheHit: false,
        sentenceOnly: true,
      });
    }

    const result = await lookupOrCacheTerm({
      userId: auth.user.id,
      languageId,
      normalizedTerm: normalized,
      displayTerm: cleanDisplay,
      targetLangCode,
      onCacheMiss: async () => {
        await enforceDailyRateLimit(auth.user.id, 'translation_lookups');
        return fetchExternalDictionary({
          term: cleanDisplay,
          sourceLangCode,
          targetLangCode,
          contextSentence: payload.contextSentence,
        });
      },
    });

    const effectiveTranslation =
      result.userVocabulary?.custom_translation?.trim() ||
      result.term.cached_translation;

    return NextResponse.json({
      translation: effectiveTranslation,
      term: {
        ...result.term,
        cached_translation: effectiveTranslation,
      },
      userVocabulary: result.userVocabulary,
      cacheHit: result.cacheHit,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudo consultar el diccionario.');
  }
}
