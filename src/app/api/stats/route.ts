import { NextResponse } from 'next/server';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  getDashboardStatsData,
  getProfileAndActiveLanguage,
} from '@/lib/data/repository';
import { computeDashboardStats } from '@/lib/stats';
import { STATS_RANGES, type StatsRange } from '@/types/domain';

export async function GET(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const url = new URL(request.url);
    const rangeParam = url.searchParams.get('range') ?? '30d';
    const range: StatsRange = STATS_RANGES.includes(rangeParam as StatsRange)
      ? (rangeParam as StatsRange)
      : '30d';

    const { activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);
    const raw = await getDashboardStatsData(auth.user.id, activeLanguage.languageId, range);
    const stats = computeDashboardStats(raw);

    return NextResponse.json({
      stats,
      recentText: raw.recentText,
      activeLanguage,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudieron calcular las estadísticas.');
  }
}
