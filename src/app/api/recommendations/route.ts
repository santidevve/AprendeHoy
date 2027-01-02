import { NextResponse } from 'next/server';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  crawlAndStoreSuggestedReadings,
  getProfileAndActiveLanguage,
  listSuggestedReadings,
} from '@/lib/data/repository';
import { normalizeReadingRange } from '@/lib/krashen';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const url = new URL(request.url);
    const autoBootstrap = url.searchParams.get('bootstrap') !== '0';
    const { activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);
    const preferredRange = normalizeReadingRange(
      activeLanguage.readingLevelMin,
      activeLanguage.readingLevelMax
    );

    let result = await listSuggestedReadings(
      auth.user.id,
      activeLanguage.languageId,
      activeLanguage.code,
      12,
      preferredRange
    );

    if (autoBootstrap && result.suggestions.length === 0) {
      const crawled = await crawlAndStoreSuggestedReadings(auth.user.id, {
        maxResults: 6,
      });
      result = {
        suggestions: crawled.suggestions,
        tasteSummary: crawled.tasteSummary,
      };
    }

    return NextResponse.json({
      suggestions: result.suggestions,
      tasteSummary: result.tasteSummary,
      activeLanguage,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudieron cargar las lecturas sugeridas.');
  }
}
