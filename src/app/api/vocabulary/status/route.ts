import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  countDueReviewCards,
  getProfileAndActiveLanguage,
  upsertUserVocabularyStatus,
} from '@/lib/data/repository';
import { normalizeTerm } from '@/lib/tokenizer';
import {
  MASTERY_LEVELS,
  masteryLevelToStatus,
  statusToDefaultMasteryLevel,
  type MasteryLevel,
} from '@/lib/mastery';
import { VOCAB_STATUSES } from '@/types/domain';

const statusSchema = z
  .object({
    vocabularyTermId: z.string().uuid().optional(),
    term: z.string().trim().min(1).max(160).optional(),
    languageId: z.number().int().positive().optional(),
    status: z.enum(VOCAB_STATUSES).optional(),
    masteryLevel: z
      .number()
      .int()
      .refine((v): v is MasteryLevel => (MASTERY_LEVELS as readonly number[]).includes(v), {
        message: 'El nivel de dominio debe estar entre 1 y 5.',
      })
      .optional(),
  })
  .refine((v) => v.status !== undefined || v.masteryLevel !== undefined, {
    message: 'Debes indicar status o masteryLevel (1–5).',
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

    const resolvedMasteryLevel: MasteryLevel =
      payload.masteryLevel ?? statusToDefaultMasteryLevel(payload.status!);
    const resolvedStatus =
      payload.masteryLevel !== undefined
        ? masteryLevelToStatus(payload.masteryLevel)
        : payload.status!;

    const updated = await upsertUserVocabularyStatus(auth.user.id, {
      vocabularyTermId: payload.vocabularyTermId,
      term: payload.term,
      normalizedTerm: payload.term ? normalizeTerm(payload.term, langCode) : undefined,
      languageId,
      targetLangCode: profile.native_language_code || 'es',
      status: resolvedStatus,
    });

    if (!updated) {
      return NextResponse.json(
        { error: 'No se encontró la palabra para actualizar su estado.' },
        { status: 404 }
      );
    }

    const dueCount = await countDueReviewCards(auth.user.id, activeLanguage.languageId);
    return NextResponse.json({
      ...updated,
      masteryLevel: resolvedMasteryLevel,
      dueCount,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudo actualizar el estado de la palabra.');
  }
}
