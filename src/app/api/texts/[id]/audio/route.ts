import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  getProfileAndActiveLanguage,
  getTextAudioBuffer,
  getTextAudioSignedUrl,
  getTextById,
  saveTextAudio,
  updateText,
} from '@/lib/data/repository';
import {
  isValidEdgeVoice,
  resolveVoiceForLanguage,
  synthesizeToMp3Buffer,
} from '@/lib/edgeTts';
import { enforceDailyRateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const maxDuration = 60;

const generateAudioSchema = z
  .object({
    voice: z.string().trim().optional(),
    force: z.boolean().optional().default(false),
  })
  .optional();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await context.params;
    const text = await getTextById(auth.user.id, id);
    if (!text) {
      return NextResponse.json({ error: 'Lectura no encontrada.' }, { status: 404 });
    }

    if (text.audio_status !== 'ready' || !text.audio_path) {
      return NextResponse.json({ error: 'Audio aún no generado.' }, { status: 404 });
    }

    // Demo mode streams MP3 buffer directly; Supabase mode redirects or serves signed URL
    const buffer = await getTextAudioBuffer(auth.user.id, id);
    if (buffer) {
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type': 'audio/mpeg',
          'Content-Length': String(buffer.byteLength),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'private, max-age=3600',
        },
      });
    }

    const signedUrl = await getTextAudioSignedUrl(auth.user.id, id, 3600);
    if (signedUrl && !signedUrl.startsWith('/api/')) {
      return NextResponse.redirect(signedUrl, 302);
    }

    return NextResponse.json({ error: 'No se pudo obtener el audio.' }, { status: 404 });
  } catch (error) {
    return handleApiError(error, 'Error al reproducir el audio.');
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let textIdForRollback: string | null = null;
  let userIdForRollback: string | null = null;

  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const { id } = await context.params;
    textIdForRollback = id;
    userIdForRollback = auth.user.id;

    let bodyRaw: unknown = undefined;
    try {
      const textBody = await request.text();
      if (textBody.trim()) bodyRaw = JSON.parse(textBody);
    } catch {
      bodyRaw = undefined;
    }
    const parsed = generateAudioSchema.parse(bodyRaw);

    const text = await getTextById(auth.user.id, id);
    if (!text) {
      return NextResponse.json({ error: 'Lectura no encontrada.' }, { status: 404 });
    }

    // Return cached MP3 immediately unless force retry requested
    if (text.audio_status === 'ready' && text.audio_path && !parsed?.force) {
      const signedUrl =
        (await getTextAudioSignedUrl(auth.user.id, id, 3600)) ??
        `/api/texts/${id}/audio`;
      return NextResponse.json({
        audioStatus: 'ready',
        audioUrl: signedUrl,
        durationSeconds: text.audio_duration_seconds,
        cached: true,
      });
    }

    await enforceDailyRateLimit(auth.user.id, 'tts_syntheses');

    const { profile } = await getProfileAndActiveLanguage(auth.user.id);
    const requestedVoice =
      parsed?.voice && isValidEdgeVoice(parsed.voice)
        ? parsed.voice
        : profile.preferred_tts_voice;
    const voice = resolveVoiceForLanguage(requestedVoice, text.languageCode);

    await updateText(auth.user.id, id, { audioStatus: 'generating' });

    const synthesized = await synthesizeToMp3Buffer(text.body, voice);
    const saved = await saveTextAudio(
      auth.user.id,
      id,
      synthesized.buffer,
      synthesized.durationSeconds
    );

    return NextResponse.json({
      audioStatus: 'ready',
      audioUrl: saved.signedUrl,
      durationSeconds: saved.durationSeconds,
      voice: synthesized.voice,
      cached: false,
    });
  } catch (error) {
    if (userIdForRollback && textIdForRollback) {
      await updateText(userIdForRollback, textIdForRollback, {
        audioStatus: 'failed',
      }).catch(() => {});
    }
    return handleApiError(
      error,
      'No se pudo generar el audio con MS Edge TTS. Puedes reintentar o usar el respaldo del navegador.'
    );
  }
}
