/* Shared helpers: time zones, tokenization, streaks, study logs */

import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type {
  DailyStudyLogRow,
  LanguageRow,
  TextRow,
  UserLanguageRow,
} from "@/types/database";
import type {
  ActiveLanguageContext,
  TextListItem,
} from "@/types/domain";
import {
  getDemoStore,
} from "../demoStore";
import {
  getZonedDayString,
  normalizeTimeZone,
  shiftIsoDate,
} from "@/lib/studyDay";

/* -------------------------------------------------------------------------- */
/* Internal Pure Helpers (zero forward dependency on M2 domain modules)        */
/* -------------------------------------------------------------------------- */

const TIMEZONE_CACHE_TTL_MS = 60_000;
const userTimezoneCache = new Map<string, { timezone: string; cachedAt: number }>();

/**
 * Resolves the learner's IANA time zone (profile.timezone with a safe default).
 * Cached briefly per process to avoid an extra query on every write path.
 */
export async function getUserTimezone(userId: string): Promise<string> {
  if (!isSupabaseConfigured()) {
    return normalizeTimeZone(getDemoStore().profile.timezone);
  }
  const cached = userTimezoneCache.get(userId);
  if (cached && Date.now() - cached.cachedAt < TIMEZONE_CACHE_TTL_MS) {
    return cached.timezone;
  }
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("timezone")
    .eq("id", userId)
    .maybeSingle();
  const timezone = normalizeTimeZone(
    (data as { timezone?: string } | null)?.timezone
  );
  userTimezoneCache.set(userId, { timezone, cachedAt: Date.now() });
  return timezone;
}

/** Local study day (YYYY-MM-DD) for a user, in their own time zone. */
export async function getUserStudyDayString(
  userId: string,
  now = new Date()
): Promise<string> {
  return getZonedDayString(await getUserTimezone(userId), now);
}

export function normalizeTermInternal(raw: string, langCode?: string): string {
  let text = raw.normalize("NFC");
  if (langCode === "ar") {
    text = text.replace(/[\u064B-\u065F\u0670]/g, "");
  }
  text = text
    .replace(/^[\p{P}\p{S}\s]+|[\p{P}\p{S}\s]+$/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return "";
  try {
    return langCode ? text.toLocaleLowerCase(langCode) : text.toLowerCase();
  } catch {
    return text.toLowerCase();
  }
}

export function extractWordsInternal(
  body: string,
  langCode?: string
): { totalWords: number; uniqueNormalized: string[] } {
  const trimmed = body.trim();
  if (!trimmed) {
    return { totalWords: 0, uniqueNormalized: [] };
  }

  let totalWords = 0;
  const uniqueSet = new Set<string>();

  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    try {
      const segmenter = new Intl.Segmenter(langCode, { granularity: "word" });
      for (const segment of segmenter.segment(trimmed)) {
        if (!segment.isWordLike) continue;
        totalWords += 1;
        const normalized = normalizeTermInternal(segment.segment, langCode);
        if (normalized) uniqueSet.add(normalized);
      }
      if (totalWords > 0) {
        return { totalWords, uniqueNormalized: Array.from(uniqueSet) };
      }
    } catch {
      // Fallback below
    }
  }

  const matches = trimmed.match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const match of matches) {
    totalWords += 1;
    const normalized = normalizeTermInternal(match, langCode);
    if (normalized) uniqueSet.add(normalized);
  }
  return { totalWords, uniqueNormalized: Array.from(uniqueSet) };
}

export function computeStreakFromLogs(
  logs: DailyStudyLogRow[],
  todayIso: string
): number {
  const activeDates = new Set<string>();
  for (const log of logs) {
    if (
      log.reading_seconds + log.review_seconds >= 60 ||
      log.reviews_completed > 0
    ) {
      activeDates.add(log.studied_on);
    }
  }

  const [year, month, day] = todayIso.split("-").map(Number);
  const cursor = new Date(Date.UTC(year, month - 1, day));
  const yesterdayIso = new Date(
    Date.UTC(year, month - 1, day - 1)
  ).toISOString().slice(0, 10);

  if (!activeDates.has(todayIso)) {
    if (!activeDates.has(yesterdayIso)) {
      return 0;
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  let streak = 0;
  while (true) {
    const key = cursor.toISOString().slice(0, 10);
    if (!activeDates.has(key)) break;
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export function unwrapRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export function buildActiveLanguageContext(
  userLang: UserLanguageRow,
  language: LanguageRow
): ActiveLanguageContext {
  return {
    id: language.id,
    userLanguageId: userLang.id,
    languageId: language.id,
    code: language.code,
    name: language.name,
    nativeName: language.native_name,
    isRtl: language.is_rtl,
    defaultTtsVoice: language.default_tts_voice,
    level: userLang.level,
    readingLevelMin: userLang.reading_level_min ?? null,
    readingLevelMax: userLang.reading_level_max ?? null,
    dailyGoalMinutes: userLang.daily_goal_minutes,
    streakDays: userLang.streak_days,
  };
}

export function enrichTextWithStats(
  text: TextRow | (Omit<TextRow, "body"> & { body?: string }),
  languageMap: Map<number, LanguageRow>,
  vocabStatusByLang: Map<number, Map<string, "known" | "learning">>,
  termSet?: Set<string>
): TextListItem {
  const language = languageMap.get(text.language_id);
  const languageCode = language?.code ?? "en";
  const languageName = language?.name ?? "Inglés";
  const isRtl = language?.is_rtl ?? false;

  // When the normalized term set is preloaded (text_terms), skip tokenizing
  // the body entirely; otherwise fall back to segmenting it.
  const words = termSet
    ? { totalWords: text.word_count, uniqueNormalized: Array.from(termSet) }
    : extractWordsInternal(text.body ?? "", languageCode);
  const wordCount = text.word_count > 0 ? text.word_count : words.totalWords;
  const estimatedMinutes = Math.max(1, Math.ceil(wordCount / 180));

  const statusMap = vocabStatusByLang.get(text.language_id);
  let knownWordsCount = 0;
  let learningWordsCount = 0;
  if (statusMap) {
    for (const word of words.uniqueNormalized) {
      const status = statusMap.get(word);
      if (status === "known") knownWordsCount += 1;
      else if (status === "learning") learningWordsCount += 1;
    }
  }

  const uniqueWordsCount = words.uniqueNormalized.length;
  const knownPercentage =
    uniqueWordsCount > 0
      ? Math.round((knownWordsCount / uniqueWordsCount) * 100)
      : 0;

  return {
    ...text,
    word_count: wordCount,
    languageCode,
    languageName,
    isRtl,
    estimatedMinutes,
    knownPercentage,
    knownWordsCount,
    learningWordsCount,
    uniqueWordsCount,
  } as TextListItem;
}

export function sortTextsRecentFirst(a: TextRow, b: TextRow): number {
  const aRead = a.last_read_at ? Date.parse(a.last_read_at) : -Infinity;
  const bRead = b.last_read_at ? Date.parse(b.last_read_at) : -Infinity;
  if (aRead !== bRead) return bRead - aRead;
  return Date.parse(b.created_at) - Date.parse(a.created_at);
}

export interface DailyLogDelta {
  readingSeconds?: number;
  reviewSeconds?: number;
  wordsMarkedKnown?: number;
  wordsMarkedLearning?: number;
  reviewsCompleted?: number;
  reviewsCorrect?: number;
}

export async function incrementDailyStudyLogSupabase(
  supabase: SupabaseClient,
  userId: string,
  languageId: number,
  studiedOn: string,
  delta: DailyLogDelta
): Promise<DailyStudyLogRow | null> {
  const { data, error } = await supabase.rpc("increment_daily_study_log", {
    p_user_id: userId,
    p_language_id: languageId,
    p_studied_on: studiedOn,
    p_reading_seconds: delta.readingSeconds ?? 0,
    p_review_seconds: delta.reviewSeconds ?? 0,
    p_words_marked_known: delta.wordsMarkedKnown ?? 0,
    p_words_marked_learning: delta.wordsMarkedLearning ?? 0,
    p_reviews_completed: delta.reviewsCompleted ?? 0,
    p_reviews_correct: delta.reviewsCorrect ?? 0,
  });

  if (!error && data) {
    return (Array.isArray(data) ? data[0] : data) as DailyStudyLogRow;
  }

  // Fallback read-modify-write if RPC is unavailable (e.g. PGRST202)
  const { data: existing } = await supabase
    .from("daily_study_logs")
    .select("*")
    .eq("user_id", userId)
    .eq("language_id", languageId)
    .eq("studied_on", studiedOn)
    .maybeSingle();

  const existingRow = existing as DailyStudyLogRow | null;
  if (existingRow) {
    const { data: updated } = await supabase
      .from("daily_study_logs")
      .update({
        reading_seconds:
          existingRow.reading_seconds + Math.max(0, delta.readingSeconds ?? 0),
        review_seconds:
          existingRow.review_seconds + Math.max(0, delta.reviewSeconds ?? 0),
        words_marked_known:
          existingRow.words_marked_known +
          Math.max(0, delta.wordsMarkedKnown ?? 0),
        words_marked_learning:
          existingRow.words_marked_learning +
          Math.max(0, delta.wordsMarkedLearning ?? 0),
        reviews_completed:
          existingRow.reviews_completed +
          Math.max(0, delta.reviewsCompleted ?? 0),
        reviews_correct:
          existingRow.reviews_correct + Math.max(0, delta.reviewsCorrect ?? 0),
      })
      .eq("id", existingRow.id)
      .select("*")
      .maybeSingle();
    return (updated as DailyStudyLogRow | null) ?? existingRow;
  }

  const { data: inserted } = await supabase
    .from("daily_study_logs")
    .insert({
      user_id: userId,
      language_id: languageId,
      studied_on: studiedOn,
      reading_seconds: Math.max(0, delta.readingSeconds ?? 0),
      review_seconds: Math.max(0, delta.reviewSeconds ?? 0),
      words_marked_known: Math.max(0, delta.wordsMarkedKnown ?? 0),
      words_marked_learning: Math.max(0, delta.wordsMarkedLearning ?? 0),
      reviews_completed: Math.max(0, delta.reviewsCompleted ?? 0),
      reviews_correct: Math.max(0, delta.reviewsCorrect ?? 0),
    })
    .select("*")
    .maybeSingle();

  return (inserted as DailyStudyLogRow | null) ?? null;
}

export function incrementDailyStudyLogDemo(
  userId: string,
  languageId: number,
  studiedOn: string,
  delta: DailyLogDelta
): DailyStudyLogRow {
  const store = getDemoStore();
  const nowIso = new Date().toISOString();
  let row = store.dailyStudyLogs.find(
    (log) =>
      log.user_id === userId &&
      log.language_id === languageId &&
      log.studied_on === studiedOn
  );

  if (!row) {
    row = {
      id: crypto.randomUUID(),
      user_id: userId,
      language_id: languageId,
      studied_on: studiedOn,
      reading_seconds: 0,
      review_seconds: 0,
      words_marked_known: 0,
      words_marked_learning: 0,
      reviews_completed: 0,
      reviews_correct: 0,
      created_at: nowIso,
      updated_at: nowIso,
    };
    store.dailyStudyLogs.push(row);
  }

  row.reading_seconds += Math.max(0, delta.readingSeconds ?? 0);
  row.review_seconds += Math.max(0, delta.reviewSeconds ?? 0);
  row.words_marked_known += Math.max(0, delta.wordsMarkedKnown ?? 0);
  row.words_marked_learning += Math.max(0, delta.wordsMarkedLearning ?? 0);
  row.reviews_completed += Math.max(0, delta.reviewsCompleted ?? 0);
  row.reviews_correct += Math.max(0, delta.reviewsCorrect ?? 0);
  row.updated_at = nowIso;

  return { ...row };
}

export async function recomputeAndPersistStreakSupabase(
  supabase: SupabaseClient,
  userId: string,
  languageId: number,
  todayIso: string
): Promise<number> {
  const startDate = shiftIsoDate(todayIso, -90);
  const { data } = await supabase
    .from("daily_study_logs")
    .select("*")
    .eq("user_id", userId)
    .eq("language_id", languageId)
    .gte("studied_on", startDate);

  const logs = (data ?? []) as DailyStudyLogRow[];
  const streak = computeStreakFromLogs(logs, todayIso);

  await supabase
    .from("user_languages")
    .update({ streak_days: streak })
    .eq("user_id", userId)
    .eq("language_id", languageId);

  return streak;
}

export function recomputeAndPersistStreakDemo(
  userId: string,
  languageId: number,
  todayIso: string
): number {
  const store = getDemoStore();
  const logs = store.dailyStudyLogs.filter(
    (log) => log.user_id === userId && log.language_id === languageId
  );
  const streak = computeStreakFromLogs(logs, todayIso);
  const userLang = store.userLanguages.find(
    (item) => item.user_id === userId && item.language_id === languageId
  );
  if (userLang) {
    userLang.streak_days = streak;
    userLang.updated_at = new Date().toISOString();
  }
  return streak;
}
/* -------------------------------------------------------------------------- */
/* 2. Languages, Profile & Settings                                            */
/* -------------------------------------------------------------------------- */

const LANGUAGES_CACHE_TTL_MS = 60_000;
let languagesCache: { rows: LanguageRow[]; cachedAt: number } | null = null;

export async function getLanguages(): Promise<LanguageRow[]> {
  if (!isSupabaseConfigured()) {
    return getDemoStore().languages.map((lang) => ({ ...lang }));
  }

  if (
    languagesCache &&
    Date.now() - languagesCache.cachedAt < LANGUAGES_CACHE_TTL_MS
  ) {
    return languagesCache.rows.map((lang) => ({ ...lang }));
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("languages")
    .select("id, code, name, native_name, is_rtl, default_tts_voice, created_at")
    .order("id", { ascending: true });

  if (error) {
    throw new Error(`Error al obtener idiomas: ${error.message}`);
  }
  const rows = (data ?? []) as LanguageRow[];
  languagesCache = { rows, cachedAt: Date.now() };
  return rows.map((lang) => ({ ...lang }));
}
