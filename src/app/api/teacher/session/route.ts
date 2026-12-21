import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  getProfileAndActiveLanguage,
  recordTeacherPractice,
} from '@/lib/data/repository';

const teacherSessionSchema = z.object({
  seconds: z.number().int().min(5).max(900),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = teacherSessionSchema.parse(await request.json());
    const { activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);
    const result = await recordTeacherPractice(
      auth.user.id,
      activeLanguage.languageId,
      payload.seconds
    );

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error, 'No se pudo registrar la práctica con el Teacher Virtual.');
  }
}
