import { NextResponse } from 'next/server';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  getProfileAndActiveLanguage,
  listDueReviewCards,
} from '@/lib/data/repository';
import { sortDueCardsByPriority } from '@/lib/wordPriority';

export async function GET(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const url = new URL(request.url);
    const limitRaw = Number(url.searchParams.get('limit') ?? '50');
    const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, Math.floor(limitRaw))) : 50;
    const sort = url.searchParams.get('sort') === 'due' ? 'due' : 'priority';

    const { activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);
    const rawCards = await listDueReviewCards(auth.user.id, activeLanguage.languageId, limit);
    const cards = sort === 'priority' ? sortDueCardsByPriority(rawCards) : rawCards;

    return NextResponse.json({
      cards,
      totalDue: cards.length,
      sort,
      activeLanguage,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudieron cargar las tarjetas SRS.');
  }
}
