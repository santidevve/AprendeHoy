import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { claimRewardForUser } from '@/lib/data/gamification';

const claimSchema = z.object({
  rewardId: z.string().trim().min(1).max(60),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = claimSchema.parse(await request.json());
    const result = await claimRewardForUser(auth.user.id, payload.rewardId);

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      message: result.message,
      wallet: result.wallet,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudo canjear el premio.');
  }
}
