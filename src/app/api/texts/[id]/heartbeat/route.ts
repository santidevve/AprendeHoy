import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { recordHeartbeat } from '@/lib/data/repository';

const heartbeatSchema = z.object({
  seconds: z.number().int().min(1).max(300),
  progress: z.number().int().min(0).max(100).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await context.params;
    const payload = heartbeatSchema.parse(await request.json());

    const result = await recordHeartbeat(auth.user.id, id, payload);
    if (!result) {
      return NextResponse.json({ error: 'Lectura no encontrada.' }, { status: 404 });
    }

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, 'No se pudo registrar el tiempo de lectura.');
  }
}
