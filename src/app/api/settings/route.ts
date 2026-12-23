import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  countDueReviewCards,
  getProfileAndActiveLanguage,
  updateSettings,
} from '@/lib/data/repository';
import { isValidEdgeVoice } from '@/lib/edgeTts';
import { CEFR_LEVELS, THEME_MODES } from '@/types/domain';

function isValidTimeZone(candidate: string): boolean {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: candidate });
    return true;
  } catch {
    return false;
  }
}

const updateSettingsSchema = z.object({
  name: z.string().trim().min(1, 'El nombre no puede estar vacío.').max(80).optional(),
  nativeLanguageCode: z.string().trim().min(2).max(10).optional(),
  targetLanguageCode: z.string().trim().min(2).max(10).optional(),
  level: z.enum(CEFR_LEVELS).optional(),
  dailyGoalMinutes: z.number().int().min(5).max(180).optional(),
  preferredTtsVoice: z
    .string()
    .trim()
    .refine((v) => isValidEdgeVoice(v), 'Voz MS Edge TTS no soportada.')
    .optional(),
  theme: z.enum(THEME_MODES).optional(),
  timezone: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .refine((tz) => isValidTimeZone(tz), 'Zona horaria no válida.')
    .optional(),
});

export async function GET() {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const data = await getProfileAndActiveLanguage(auth.user.id);
    const dueCount = await countDueReviewCards(auth.user.id, data.activeLanguage.languageId);
    return NextResponse.json({ ...data, dueCount });
  } catch (error) {
    return handleApiError(error, 'No se pudo cargar la configuración.');
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const body = await request.json();
    const parsed = updateSettingsSchema.parse(body);

    const updated = await updateSettings(auth.user.id, parsed);
    const dueCount = await countDueReviewCards(auth.user.id, updated.activeLanguage.languageId);

    return NextResponse.json({ ...updated, dueCount });
  } catch (error) {
    return handleApiError(error, 'No se pudo actualizar la configuración.');
  }
}
