import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DAILY_RATE_LIMITS } from "@/lib/rateLimit";
import { RATE_LIMIT_BUCKETS } from "@/types/domain";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(rootDir, "../../../supabase/migrations");

/**
 * The SQL RPC `increment_api_usage` clamps app-requested limits to hard
 * ceilings. If the app constant and the SQL ceiling ever diverge again, the
 * 429 message would promise a different quota than the one enforced (this
 * shipped once with tts_syntheses: app said 25, SQL cut at 15).
 */
describe("rate limits: app config matches SQL hard ceilings", () => {
  const files = [
    "0001_initial_schema.sql",
    "0002_live_teacher_sessions.sql",
    "0003_quotas_rls_timezone_search.sql",
    "0007_raise_teacher_sessions_limit.sql",
  ];
  const sql = files
    .map((file) => readFileSync(path.join(migrationsDir, file), "utf-8"))
    .join("\n");

  it.each([...RATE_LIMIT_BUCKETS])("aligns %s", (bucket) => {
    const appLimit = DAILY_RATE_LIMITS[bucket];
    expect(typeof appLimit).toBe("number");

    const matches = [
      ...sql.matchAll(
        new RegExp(`p_column = '${bucket}'[\\s\\S]{0,80}?v_hard_ceiling := (\\d+);`, "g")
      ),
    ];
    expect(matches.length, `missing hard ceiling for ${bucket}`).toBeGreaterThan(0);
    // Migrations re-define the RPC; the latest definition wins.
    const latestCeiling = Number(matches[matches.length - 1][1]);
    expect(latestCeiling).toBe(appLimit);
  });
});
