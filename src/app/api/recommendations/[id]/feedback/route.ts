import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { rateOrDismissSuggestedReading } from '@/lib/data/repository';

const feedbackSchema = z
  .object({
    rating: z.union([z.literal(1), z.literal(-1), z.null()]).optional(),
    dismiss: z.boolean().optional(),
  })
  .refine((v) => v.rating !== undefined || v.dismiss !== undefined, {
    message: 'Debes enviar rating (1, -1, null) o dismiss.',
  });

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await context.params;
    const payload = feedbackSchema.parse(await request.json());
    const result = await rateOrDismissSuggestedReading(auth.user.id, id, payload);

    if (!result) {
      return NextResponse.json(
        { error: 'Lectura sugerida no encontrada.' },
        { status: 404 }
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, 'No se pudo guardar tu valoración.');
  }
}
