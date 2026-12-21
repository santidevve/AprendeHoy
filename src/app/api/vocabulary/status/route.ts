import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  countDueReviewCards,
  getProfileAndActiveLanguage,
  upsertUserVocabularyStatus,
} from '@/lib/data/repository';
import { normalizeTerm } from '@/lib/tokenizer';
import { VOCAB_STATUSES } from '@/types/domain';

const statusSchema = z.object({
  vocabularyTermId: z.string().uuid().optional(),
  term: z.string().trim().min(1).max(160).optional(),
  languageId: z.number().int().positive().optional(),
  status: z.enum(VOCAB_STATUSES),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = statusSchema.parse(await request.json());
    const { profile, activeLanguage, languages } = await getProfileAndActiveLanguage(auth.user.id);
    const sourceLang =
      (payload.languageId
        ? languages.find((l) => l.id === payload.languageId)
        : undefined) ??
      languages.find((l) => l.id === activeLanguage.languageId);

    const languageId = sourceLang?.id ?? activeLanguage.languageId;
    const langCode = sourceLang?.code ?? activeLanguage.code;

    const updated = await upsertUserVocabularyStatus(auth.user.id, {
      vocabularyTermId: payload.vocabularyTermId,
      term: payload.term,
      normalizedTerm: payload.term ? normalizeTerm(payload.term, langCode) : undefined,
      languageId,
      targetLangCode: profile.native_language_code || 'es',
      status: payload.status,
    });

    if (!updated) {
      return NextResponse.json(
        { error: 'No se encontró la palabra para actualizar su estado.' },
        { status: 404 }
      );
    }

    const dueCount = await countDueReviewCards(auth.user.id, activeLanguage.languageId);
    return NextResponse.json({ ...updated, dueCount });
  } catch (error) {
    return handleApiError(error, 'No se pudo actualizar el estado de la palabra.');
  }
}
