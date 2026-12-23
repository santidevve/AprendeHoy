/* Teacher practice minutes and dashboard statistics */

import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type {
  DailyStudyLogRow,
  ReviewLogRow,
  UserVocabularyRow,
  VocabularyTermRow,
} from "@/types/database";
import type {
  DashboardRawData,
  StatsRange,
  UserVocabularyWithTerm,
} from "@/types/domain";
import {
  getDemoStore,
} from "../demoStore";
import {
  getZonedDayStartIso,
  getZonedDayString,
  shiftIsoDate,
} from "@/lib/studyDay";
import {
  computeStreakFromLogs,
  getUserStudyDayString,
  getUserTimezone,
  incrementDailyStudyLogDemo,
  incrementDailyStudyLogSupabase,
  recomputeAndPersistStreakDemo,
  recomputeAndPersistStreakSupabase,
  unwrapRelation,
} from "./shared";
import { listTexts } from "./texts";

/* -------------------------------------------------------------------------- */
/* 4b. Teacher Virtual practice minutes                                        */
/* -------------------------------------------------------------------------- */

export async function recordTeacherPractice(
  userId: string,
  languageId: number,
  seconds: number
): Promise<{ recordedSeconds: number; totalTodaySeconds: number; streakDays: number }> {
  const recordedSeconds = Math.max(0, Math.min(900, Math.round(seconds)));
  const todayIso = await getUserStudyDayString(userId);

  if (!isSupabaseConfigured()) {
    const log = incrementDailyStudyLogDemo(userId, languageId, todayIso, {
      readingSeconds: recordedSeconds,
    });
    const streakDays = recomputeAndPersistStreakDemo(userId, languageId, todayIso);
    return {
      recordedSeconds,
      totalTodaySeconds: log.reading_seconds + log.review_seconds,
      streakDays,
    };
  }

  const supabase = await createClient();
  const log = await incrementDailyStudyLogSupabase(
    supabase,
    userId,
    languageId,
    todayIso,
    { readingSeconds: recordedSeconds }
  );
  const streakDays = await recomputeAndPersistStreakSupabase(
    supabase,
    userId,
    languageId,
    todayIso
  );

  return {
    recordedSeconds,
    totalTodaySeconds: log
      ? log.reading_seconds + log.review_seconds
      : recordedSeconds,
    streakDays,
  };
}
/* -------------------------------------------------------------------------- */
/* 7. Dashboard Stats Raw Data                                                 */
/* -------------------------------------------------------------------------- */

export async function getDashboardStatsData(
  userId: string,
  languageId: number,
  range: StatsRange
): Promise<DashboardRawData> {
  const days = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  const fetchDays = Math.max(days, 90);
  const timezone = await getUserTimezone(userId);
  const todayIso = getZonedDayString(timezone);
  const logsStartDate = shiftIsoDate(todayIso, -(fetchDays - 1));
  const reviewsStartIso = getZonedDayStartIso(days - 1, timezone);

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const termsById = new Map(store.vocabularyTerms.map((t) => [t.id, t]));

    const dailyLogs = store.dailyStudyLogs
      .filter(
        (l) =>
          l.user_id === userId &&
          l.language_id === languageId &&
          l.studied_on >= logsStartDate
      )
      .map((l) => ({ ...l }));

    const userVocabulary: UserVocabularyWithTerm[] = [];
    const vocabIdSet = new Set<string>();
    for (const uv of store.userVocabulary) {
      if (uv.user_id !== userId) continue;
      const term = termsById.get(uv.vocabulary_term_id);
      if (!term || term.language_id !== languageId) continue;
      vocabIdSet.add(uv.id);
      userVocabulary.push({ ...uv, term: { ...term } });
    }

    const reviewLogs = store.reviewLogs
      .filter(
        (rl) =>
          rl.user_id === userId &&
          vocabIdSet.has(rl.user_vocabulary_id) &&
          rl.reviewed_at >= reviewsStartIso
      )
      .map((rl) => ({ ...rl }));

    const userLang = store.userLanguages.find(
      (ul) => ul.user_id === userId && ul.language_id === languageId
    );
    const dailyGoalMinutes = userLang?.daily_goal_minutes ?? 20;
    const streakDays = computeStreakFromLogs(dailyLogs, todayIso);

    const langTexts = await listTexts(userId, { languageId });
    const recentText =
      langTexts[0] ?? (await listTexts(userId))[0] ?? null;

    return {
      range,
      todayIso,
      dailyGoalMinutes,
      dailyLogs,
      userVocabulary,
      reviewLogs,
      recentText,
      streakDays,
    };
  }

  const supabase = await createClient();
  const [logsRes, vocabRes, reviewsRes, userLangRes, langTexts] =
    await Promise.all([
      supabase
        .from("daily_study_logs")
        .select("*")
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .gte("studied_on", logsStartDate)
        .order("studied_on", { ascending: true }),
      supabase
        .from("user_vocabulary")
        .select("*, vocabulary_terms!inner(*)")
        .eq("user_id", userId)
        .eq("vocabulary_terms.language_id", languageId),
      supabase
        .from("review_logs")
        .select("*")
        .eq("user_id", userId)
        .gte("reviewed_at", reviewsStartIso)
        .order("reviewed_at", { ascending: true }),
      supabase
        .from("user_languages")
        .select("daily_goal_minutes, streak_days")
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .maybeSingle(),
      listTexts(userId, { languageId }),
    ]);

  const dailyLogs = (logsRes.data ?? []) as DailyStudyLogRow[];

  interface JoinedVocab extends UserVocabularyRow {
    vocabulary_terms: VocabularyTermRow | VocabularyTermRow[];
  }
  const userVocabulary: UserVocabularyWithTerm[] = [];
  const vocabIdSet = new Set<string>();
  for (const row of (vocabRes.data ?? []) as JoinedVocab[]) {
    const term = unwrapRelation(row.vocabulary_terms);
    if (!term) continue;
    vocabIdSet.add(row.id);
    const { vocabulary_terms: _discarded, ...uvOnly } = row;
    void _discarded;
    userVocabulary.push({
      ...uvOnly,
      term,
    });
  }

  const reviewLogs = ((reviewsRes.data ?? []) as ReviewLogRow[]).filter((rl) =>
    vocabIdSet.has(rl.user_vocabulary_id)
  );

  const userLangRow = userLangRes.data as {
    daily_goal_minutes: number;
    streak_days: number;
  } | null;

  const dailyGoalMinutes = userLangRow?.daily_goal_minutes ?? 20;
  const streakDays = computeStreakFromLogs(dailyLogs, todayIso);
  const recentText = langTexts[0] ?? (await listTexts(userId))[0] ?? null;

  return {
    range,
    todayIso,
    dailyGoalMinutes,
    dailyLogs,
    userVocabulary,
    reviewLogs,
    recentText,
    streakDays,
  };
}
