import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  getProfileAndActiveLanguage,
  listDueReviewCards,
  submitReview,
} from '@/lib/data/repository';
import { calculateNextReview } from '@/lib/sm2';
import type { Sm2Quality } from '@/types/database';

const reviewSubmitSchema = z.object({
  quality: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  elapsedSeconds: z.number().int().min(1).max(300).optional().default(8),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await context.params;
    const payload = reviewSubmitSchema.parse(await request.json());

    const { activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);
    const dueCards = await listDueReviewCards(auth.user.id, activeLanguage.languageId, 200);
    const currentCard = dueCards.find((c) => c.userVocabularyId === id);

    const sm2 = calculateNextReview({
      easeFactor: currentCard?.easeFactor ?? 2.5,
      intervalDays: currentCard?.intervalDays ?? 0,
      repetitions: currentCard?.repetitions ?? 0,
      quality: payload.quality as Sm2Quality,
    });

    // Promote to "known" once interval reaches 21+ days with >= 4 successful repetitions
    const promotedStatus =
      sm2.isCorrect && sm2.intervalDays >= 21 && sm2.repetitions >= 4
        ? 'known'
        : 'learning';

    const result = await submitReview(auth.user.id, id, {
      quality: payload.quality as Sm2Quality,
      elapsedSeconds: payload.elapsedSeconds,
      easeFactor: sm2.easeFactor,
      intervalDays: sm2.intervalDays,
      repetitions: sm2.repetitions,
      nextReviewAt: sm2.nextReviewAt,
      isCorrect: sm2.isCorrect,
      newStatus: promotedStatus,
    });

    if (!result) {
      return NextResponse.json({ error: 'Tarjeta SRS no encontrada.' }, { status: 404 });
    }

    return NextResponse.json({
      ...result,
      sm2,
      promotedToKnown: promotedStatus === 'known',
    });
  } catch (error) {
    return handleApiError(error, 'No se pudo registrar el repaso SRS.');
  }
}
