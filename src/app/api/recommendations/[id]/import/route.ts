import { NextResponse } from 'next/server';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { importSuggestedReadingToLibrary } from '@/lib/data/repository';

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await context.params;
    const result = await importSuggestedReadingToLibrary(auth.user.id, id);
    if (!result) {
      return NextResponse.json(
        { error: 'Lectura sugerida no encontrada.' },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        text: result.text,
        suggestionId: result.suggestionId,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error, 'No se pudo añadir la lectura sugerida a tu biblioteca.');
  }
}
