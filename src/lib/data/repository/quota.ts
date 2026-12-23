/* Daily API usage quotas */

import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type {
  ConsumeQuotaResult,
  RateLimitBucket,
} from "@/types/domain";
import {
  getDemoStore,
} from "../demoStore";
import {
  getUserStudyDayString,
} from "./shared";

/* -------------------------------------------------------------------------- */
/* 8. Daily API Usage Rate Limiting                                            */
/* -------------------------------------------------------------------------- */

declare global {
  var __vocaversoLiveTeacherQuota: Map<string, number> | undefined;
}

function consumeInMemoryQuota(
  userId: string,
  bucket: RateLimitBucket,
  limit: number,
  usageDate: string
): ConsumeQuotaResult {
  const store = (globalThis.__vocaversoLiveTeacherQuota ??= new Map<string, number>());
  const key = `${userId}:${usageDate}:${bucket}`;
  const current = store.get(key) ?? 0;
  if (current >= limit) {
    return { allowed: false, bucket, used: current, limit, remaining: 0, usageDate };
  }
  const used = current + 1;
  store.set(key, used);
  return { allowed: true, bucket, used, limit, remaining: Math.max(0, limit - used), usageDate };
}

export async function consumeDailyQuota(
  userId: string,
  bucket: RateLimitBucket,
  limit: number,
  now = new Date()
): Promise<ConsumeQuotaResult> {
  const usageDate = await getUserStudyDayString(userId, now);

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const key = `${userId}:${usageDate}`;
    const nowIso = now.toISOString();
    let row = store.apiUsageLogs.get(key);

    if (!row) {
      row = {
        id: crypto.randomUUID(),
        user_id: userId,
        usage_date: usageDate,
        translation_lookups: 0,
        url_imports: 0,
        tts_syntheses: 0,
        live_teacher_sessions: 0,
        created_at: nowIso,
        updated_at: nowIso,
      };
      store.apiUsageLogs.set(key, row);
    }

    const current = row[bucket];
    if (current >= limit) {
      return {
        allowed: false,
        bucket,
        used: current,
        limit,
        remaining: 0,
        usageDate,
      };
    }

    row[bucket] = current + 1;
    row.updated_at = nowIso;
    const used = row[bucket];

    return {
      allowed: true,
      bucket,
      used,
      limit,
      remaining: Math.max(0, limit - used),
      usageDate,
    };
  }

  const rpcClient = isSupabaseAdminConfigured()
    ? createAdminClient()
    : await createClient();

  const { data, error } = await rpcClient.rpc("increment_api_usage", {
    p_user_id: userId,
    p_usage_date: usageDate,
    p_column: bucket,
    p_limit: limit,
  });

  if (error) {
    if (bucket === "live_teacher_sessions") {
      return consumeInMemoryQuota(userId, bucket, limit, usageDate);
    }
    throw new Error(`Error al verificar cuota diaria: ${error.message}`);
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | { allowed: boolean; current_count: number }
    | undefined;

  const allowed = Boolean(row?.allowed);
  const used = typeof row?.current_count === "number" ? row.current_count : limit;

  return {
    allowed,
    bucket,
    used,
    limit,
    remaining: Math.max(0, limit - used),
    usageDate,
  };
}
