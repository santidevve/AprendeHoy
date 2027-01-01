import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { crawlAndStoreSuggestedReadings } from '@/lib/data/repository';
import { TOPIC_CATALOG } from '@/lib/krashen';
import { enforceDailyRateLimit } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const maxDuration = 30;

const validTopics = new Set(TOPIC_CATALOG.map((t) => t.id));

const crawlSchema = z
  .object({
    topic: z
      .string()
      .trim()
      .refine((v) => validTopics.has(v), 'Tema no soportado.')
      .optional()
      .nullable(),
    seedUrl: z.string().trim().url('Ingresa una URL válida (https://...).').optional().nullable(),
    maxResults: z.number().int().min(2).max(10).optional(),
  })
  .optional();

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    let rawBody: unknown = undefined;
    try {
      const txt = await request.text();
      if (txt.trim()) rawBody = JSON.parse(txt);
    } catch {
      rawBody = undefined;
    }

    const payload = crawlSchema.parse(rawBody);

    // Rate-limit custom URL crawls to prevent abuse
    if (payload?.seedUrl) {
      await enforceDailyRateLimit(auth.user.id, 'url_imports');
    }

    const crawled = await crawlAndStoreSuggestedReadings(auth.user.id, {
      preferredTopic: payload?.topic ?? null,
      customSeedUrl: payload?.seedUrl ?? null,
      maxResults: payload?.maxResults ?? 6,
    });

    return NextResponse.json({
      suggestions: crawled.suggestions,
      tasteSummary: crawled.tasteSummary,
      newlyAddedCount: crawled.newlyAddedCount,
      crawledLive: crawled.crawledLive,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudo ejecutar el crawler de lecturas sugeridas.');
  }
}
