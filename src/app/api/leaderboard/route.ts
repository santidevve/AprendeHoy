import { NextResponse } from 'next/server';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { getLeaderboard } from '@/lib/data/gamification';

export async function GET(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const { searchParams } = new URL(request.url);
    const periodParam = searchParams.get('period');
    const period = periodParam === 'all' ? 'all' : 'weekly';

    const data = await getLeaderboard(auth.user.id, period);
    return NextResponse.json(data);
  } catch (error) {
    return handleApiError(error, 'No se pudo cargar el ranking.');
  }
}
