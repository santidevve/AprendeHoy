import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  deleteText,
  getProfileAndActiveLanguage,
  getTextById,
  getVocabularyMapForLanguage,
  listSuggestedReadings,
  rescoreSuggestedReadings,
  updateText,
} from '@/lib/data/repository';
import { normalizeReadingRange } from '@/lib/krashen';
import { CEFR_LEVELS } from '@/types/domain';

const patchTextSchema = z.object({
  title: z.string().trim().min(2).max(180).optional(),
  level: z.enum(CEFR_LEVELS).optional(),
  lastReadProgress: z.number().int().min(0).max(100).optional(),
  userRating: z.union([z.literal(1), z.literal(-1), z.null()]).optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await context.params;
    const text = await getTextById(auth.user.id, id);
    if (!text) {
      return NextResponse.json({ error: 'Lectura no encontrada.' }, { status: 404 });
    }

    const vocabMap = await getVocabularyMapForLanguage(auth.user.id, text.language_id);
    return NextResponse.json({ text, vocabMap });
  } catch (error) {
    return handleApiError(error, 'No se pudo cargar la lectura.');
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await context.params;
    const payload = patchTextSchema.parse(await request.json());

    const updated = await updateText(auth.user.id, id, {
      ...payload,
      ...(payload.userRating === undefined
        ? { lastReadAt: new Date().toISOString() }
        : {}),
    });
    if (!updated) {
      return NextResponse.json({ error: 'Lectura no encontrada.' }, { status: 404 });
    }

    // When the learner rates a reading (like / dislike), immediately re-score
    // their suggested readings to adapt to their affective taste profile.
    if (payload.userRating !== undefined) {
      const { activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);
      const preferredRange = normalizeReadingRange(
        activeLanguage.readingLevelMin,
        activeLanguage.readingLevelMax
      );
      await rescoreSuggestedReadings(
        auth.user.id,
        activeLanguage.languageId,
        activeLanguage.code,
        activeLanguage.level,
        preferredRange
      );
      const { suggestions, tasteSummary } = await listSuggestedReadings(
        auth.user.id,
        activeLanguage.languageId,
        activeLanguage.code,
        12,
        preferredRange
      );
      return NextResponse.json({ text: updated, suggestions, tasteSummary });
    }

    return NextResponse.json({ text: updated });
  } catch (error) {
    return handleApiError(error, 'No se pudo actualizar la lectura.');
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await context.params;
    const res = await deleteText(auth.user.id, id);
    if (!res.deleted) {
      return NextResponse.json({ error: 'Lectura no encontrada.' }, { status: 404 });
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    return handleApiError(error, 'No se pudo eliminar la lectura.');
  }
}
