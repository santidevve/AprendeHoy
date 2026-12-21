import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { updateUserVocabularyNote } from '@/lib/data/repository';

const noteSchema = z.object({
  vocabularyTermId: z.string().uuid('Identificador de palabra inválido.'),
  customNote: z.string().max(500).default(''),
  manualTranslation: z.string().trim().max(200).optional(),
});

export async function PATCH(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = noteSchema.parse(await request.json());
    const updated = await updateUserVocabularyNote(auth.user.id, payload);
    if (!updated) {
      return NextResponse.json(
        { error: 'No se pudo actualizar la nota o traducción.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ userVocabulary: updated });
  } catch (error) {
    return handleApiError(error, 'Error al guardar la edición manual.');
  }
}
