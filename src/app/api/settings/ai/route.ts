import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  deleteUserAiSettings,
  getUserAiSettingsMasked,
  saveUserAiSettings,
} from '@/lib/userAiConfig';

const saveAiSettingsSchema = z.object({
  provider: z.enum(['gemini', 'openai_compatible']).default('gemini'),
  apiKey: z.string().trim().min(8, 'La API key es demasiado corta.').max(300),
  baseUrl: z.string().trim().max(260).optional().nullable(),
  model: z.string().trim().max(120).optional().nullable(),
});

export async function GET() {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const settings = await getUserAiSettingsMasked(auth.user.id, auth.user.email);
    return NextResponse.json(settings);
  } catch (error) {
    return handleApiError(error, 'No se pudo cargar tu configuración de IA.');
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = saveAiSettingsSchema.parse(await request.json());
    const result = await saveUserAiSettings({
      userId: auth.user.id,
      userEmail: auth.user.email,
      provider: payload.provider,
      apiKey: payload.apiKey,
      baseUrl: payload.baseUrl,
      model: payload.model,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(result.settings);
  } catch (error) {
    return handleApiError(error, 'No se pudo guardar tu API key.');
  }
}

export async function DELETE() {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const settings = await deleteUserAiSettings(auth.user.id, auth.user.email);
    return NextResponse.json(settings);
  } catch (error) {
    return handleApiError(error, 'No se pudo eliminar tu API key.');
  }
}
