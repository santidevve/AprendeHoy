import { consumeDailyQuota } from '@/lib/data/repository';
import type { ConsumeQuotaResult, RateLimitBucket } from '@/types/domain';

export const DAILY_RATE_LIMITS: Record<RateLimitBucket, number> = {
  translation_lookups: 200,
  url_imports: 30,
  tts_syntheses: 25,
  live_teacher_sessions: 10,
};

export const BUCKET_LABELS: Record<RateLimitBucket, string> = {
  translation_lookups: 'búsquedas de diccionario',
  url_imports: 'importaciones desde URL',
  tts_syntheses: 'generaciones de audio TTS',
  live_teacher_sessions: 'sesiones de Teacher Virtual',
};

export class RateLimitError extends Error {
  readonly status = 429;
  readonly quota: ConsumeQuotaResult;

  constructor(quota: ConsumeQuotaResult) {
    const label = BUCKET_LABELS[quota.bucket] ?? quota.bucket;
    super(
      `Has alcanzado el límite diario de ${quota.limit} ${label}. Intenta nuevamente mañana (UTC).`
    );
    this.name = 'RateLimitError';
    this.quota = quota;
  }
}

export async function enforceDailyRateLimit(
  userId: string,
  bucket: RateLimitBucket,
  customLimit?: number
): Promise<ConsumeQuotaResult> {
  const limit = customLimit ?? DAILY_RATE_LIMITS[bucket];
  const result = await consumeDailyQuota(userId, bucket, limit);
  if (!result.allowed) {
    throw new RateLimitError(result);
  }
  return result;
}
