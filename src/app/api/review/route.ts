import { NextResponse } from 'next/server';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  getProfileAndActiveLanguage,
  listDueReviewCards,
  lookupOrCacheTerm,
} from '@/lib/data/repository';
import { fetchExternalDictionary } from '@/lib/dictionary';
import { sortDueCardsByPriority } from '@/lib/wordPriority';

const MAX_BACKFILL_PER_REQUEST = 5;

export async function GET(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const url = new URL(request.url);
    const limitRaw = Number(url.searchParams.get('limit') ?? '50');
    const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, Math.floor(limitRaw))) : 50;
    const sort = url.searchParams.get('sort') === 'due' ? 'due' : 'priority';

    const { profile, activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);
    const targetLangCode = profile.native_language_code || 'es';
    const rawCards = await listDueReviewCards(auth.user.id, activeLanguage.languageId, limit);

    // Best-effort backfill for legacy cards saved without a translation (e.g. older Teacher phrases)
    const missing = rawCards
      .filter((card) => !card.translation.trim() && card.displayTerm.trim())
      .slice(0, MAX_BACKFILL_PER_REQUEST);

    if (missing.length > 0) {
      await Promise.allSettled(
        missing.map(async (card) => {
          const lookedUp = await lookupOrCacheTerm({
            userId: auth.user.id,
            languageId: card.languageId,
            normalizedTerm: card.normalizedTerm,
            displayTerm: card.displayTerm,
            targetLangCode,
            onCacheMiss: () =>
              fetchExternalDictionary({
                term: card.displayTerm,
                sourceLangCode: card.languageCode,
                targetLangCode,
              }),
          });
          if (lookedUp.term.cached_translation.trim()) {
            card.translation = lookedUp.term.cached_translation;
            card.phonetic = card.phonetic ?? lookedUp.term.phonetic;
            card.example = card.example ?? lookedUp.term.cached_example;
          }
        })
      );
    }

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
