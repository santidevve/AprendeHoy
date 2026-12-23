import { NextResponse } from 'next/server';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { getCurriculumState } from '@/lib/data/gamification';
import { CURRENCY_NAME, CURRICULUM_UNITS, REWARD_CATALOG } from '@/lib/teacherCurriculum';

export async function GET() {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const state = await getCurriculumState(auth.user.id);

    return NextResponse.json({
      currencyName: CURRENCY_NAME,
      unlockMode: 'free',
      units: CURRICULUM_UNITS,
      rewards: REWARD_CATALOG,
      wallet: state.wallet,
      progress: state.progress,
      unlockedUnitBadges: state.unlockedUnitBadges,
      migrationPending: state.migrationPending,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudo cargar el currículo del Teacher.');
  }
}
