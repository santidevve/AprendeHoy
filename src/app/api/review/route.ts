import { NextResponse } from 'next/server';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  getProfileAndActiveLanguage,
  listDueReviewCards,
} from '@/lib/data/repository';

export async function GET(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const url = new URL(request.url);
    const limitRaw = Number(url.searchParams.get('limit') ?? '50');
    const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, Math.floor(limitRaw))) : 50;

    const { activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);
    const cards = await listDueReviewCards(auth.user.id, activeLanguage.languageId, limit);

    return NextResponse.json({
      cards,
      totalDue: cards.length,
      activeLanguage,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudieron cargar las tarjetas SRS.');
  }
}
