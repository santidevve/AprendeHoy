import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type {
  DailyStudyLogRow,
  LanguageRow,
  ProfileRow,
  ReviewLogRow,
  TextRow,
  UserLanguageRow,
  UserVocabularyRow,
  VocabularyTermRow,
} from "@/types/database";
import type {
  ActiveLanguageContext,
  AppUser,
  ConsumeQuotaResult,
  CreateTextInput,
  DashboardRawData,
  DueReviewCard,
  ExportVocabRow,
  ListTextsFilter,
  LookupOrCacheTermInput,
  LookupOrCacheTermResult,
  ProfileAndActiveLanguage,
  RateLimitBucket,
  RecordHeartbeatInput,
  RecordHeartbeatResult,
  ShellInitialData,
  StatsRange,
  SubmitReviewInput,
  SubmitReviewResult,
  TextWithStats,
  UpdateSettingsInput,
  UpdateTextInput,
  UpdateVocabNoteInput,
  UpsertVocabStatusInput,
  UserVocabularyWithTerm,
  VocabMapEntry,
} from "@/types/domain";
import {
  DEMO_USER_EMAIL,
  DEMO_USER_ID,
  DEMO_USER_NAME,
  getDemoStore,
} from "./demoStore";

/* -------------------------------------------------------------------------- */
/* Internal Pure Helpers (zero forward dependency on M2 domain modules)        */
/* -------------------------------------------------------------------------- */

export function getUtcTodayString(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function getUtcDateDaysAgo(daysAgo: number, now = new Date()): string {
  const date = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo)
  );
  return date.toISOString().slice(0, 10);
}

function normalizeTermInternal(raw: string, langCode?: string): string {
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

function extractWordsInternal(
  body: string,
  langCode: string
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

function computeStreakFromLogs(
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

function unwrapRelation<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function buildActiveLanguageContext(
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
    dailyGoalMinutes: userLang.daily_goal_minutes,
    streakDays: userLang.streak_days,
  };
}

function enrichTextWithStats(
  text: TextRow,
  languageMap: Map<number, LanguageRow>,
  vocabStatusByLang: Map<number, Map<string, "known" | "learning">>
): TextWithStats {
  const language = languageMap.get(text.language_id);
  const languageCode = language?.code ?? "en";
  const languageName = language?.name ?? "Inglés";
  const isRtl = language?.is_rtl ?? false;

  const { totalWords, uniqueNormalized } = extractWordsInternal(
    text.body,
    languageCode
  );
  const wordCount = text.word_count > 0 ? text.word_count : totalWords;
  const estimatedMinutes = Math.max(1, Math.ceil(wordCount / 180));

  const statusMap = vocabStatusByLang.get(text.language_id);
  let knownWordsCount = 0;
  let learningWordsCount = 0;
  if (statusMap) {
    for (const word of uniqueNormalized) {
      const status = statusMap.get(word);
      if (status === "known") knownWordsCount += 1;
      else if (status === "learning") learningWordsCount += 1;
    }
  }

  const uniqueWordsCount = uniqueNormalized.length;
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
  };
}

function sortTextsRecentFirst(a: TextRow, b: TextRow): number {
  const aRead = a.last_read_at ? Date.parse(a.last_read_at) : -Infinity;
  const bRead = b.last_read_at ? Date.parse(b.last_read_at) : -Infinity;
  if (aRead !== bRead) return bRead - aRead;
  return Date.parse(b.created_at) - Date.parse(a.created_at);
}

interface DailyLogDelta {
  readingSeconds?: number;
  reviewSeconds?: number;
  wordsMarkedKnown?: number;
  wordsMarkedLearning?: number;
  reviewsCompleted?: number;
  reviewsCorrect?: number;
}

async function incrementDailyStudyLogSupabase(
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

function incrementDailyStudyLogDemo(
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

async function recomputeAndPersistStreakSupabase(
  supabase: SupabaseClient,
  userId: string,
  languageId: number,
  todayIso: string
): Promise<number> {
  const startDate = getUtcDateDaysAgo(90);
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

function recomputeAndPersistStreakDemo(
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
/* 1. Authentication & Shell                                                   */
/* -------------------------------------------------------------------------- */

export async function getCurrentUser(): Promise<AppUser | null> {
  if (!isSupabaseConfigured()) {
    return {
      id: DEMO_USER_ID,
      email: DEMO_USER_EMAIL,
      name: DEMO_USER_NAME,
      isDemo: true,
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const metaName =
    typeof user.user_metadata?.name === "string"
      ? user.user_metadata.name.trim()
      : "";
  const email = user.email ?? "";
  const fallbackName = email ? email.split("@")[0] : "Estudiante";

  return {
    id: user.id,
    email,
    name: metaName || fallbackName,
    isDemo: false,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Languages, Profile & Settings                                            */
/* -------------------------------------------------------------------------- */

export async function getLanguages(): Promise<LanguageRow[]> {
  if (!isSupabaseConfigured()) {
    return getDemoStore().languages.map((lang) => ({ ...lang }));
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("languages")
    .select("id, code, name, native_name, is_rtl, default_tts_voice, created_at")
    .order("id", { ascending: true });

  if (error) {
    throw new Error(`Error al obtener idiomas: ${error.message}`);
  }
  return (data ?? []) as LanguageRow[];
}

export async function getProfileAndActiveLanguage(
  userId: string
): Promise<ProfileAndActiveLanguage> {
  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const activeRow =
      store.userLanguages.find((row) => row.is_active) ??
      store.userLanguages[0];
    const langRow =
      store.languages.find((lang) => lang.id === activeRow.language_id) ??
      store.languages[0];

    return {
      profile: { ...store.profile },
      activeLanguage: buildActiveLanguageContext(activeRow, langRow),
      languages: store.languages.map((lang) => ({ ...lang })),
    };
  }

  const supabase = await createClient();
  const [profileRes, languagesRes, userLangsRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
    supabase
      .from("languages")
      .select("id, code, name, native_name, is_rtl, default_tts_voice, created_at")
      .order("id", { ascending: true }),
    supabase
      .from("user_languages")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
  ]);

  const languages = (languagesRes.data ?? []) as LanguageRow[];
  const defaultLanguage =
    languages.find((l) => l.code === "en") ?? languages[0];

  if (!defaultLanguage) {
    throw new Error(
      "Catálogo de idiomas vacío. Ejecuta la migración supabase/migrations/0001_initial_schema.sql."
    );
  }

  let profile = profileRes.data as ProfileRow | null;
  if (!profile) {
    const { data: createdProfile, error: profileInsertErr } = await supabase
      .from("profiles")
      .upsert(
        {
          id: userId,
          name: "Estudiante",
          native_language_code: "es",
          preferred_tts_voice: defaultLanguage.default_tts_voice,
          theme: "light",
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();

    if (profileInsertErr || !createdProfile) {
      throw new Error(
        `No se pudo inicializar el perfil del usuario: ${profileInsertErr?.message ?? "desconocido"}`
      );
    }
    profile = createdProfile as ProfileRow;
  }

  const userLanguages = (userLangsRes.data ?? []) as UserLanguageRow[];
  let activeRow = userLanguages.find((row) => row.is_active) ?? userLanguages[0];

  if (!activeRow) {
    const { data: insertedUserLang, error: ulErr } = await supabase
      .from("user_languages")
      .insert({
        user_id: userId,
        language_id: defaultLanguage.id,
        level: "B1",
        daily_goal_minutes: 20,
        streak_days: 0,
        is_active: true,
      })
      .select("*")
      .single();

    if (ulErr || !insertedUserLang) {
      throw new Error(
        `No se pudo inicializar el idioma activo: ${ulErr?.message ?? "desconocido"}`
      );
    }
    activeRow = insertedUserLang as UserLanguageRow;
  } else if (!activeRow.is_active) {
    const { data: activated } = await supabase
      .from("user_languages")
      .update({ is_active: true })
      .eq("id", activeRow.id)
      .select("*")
      .single();
    if (activated) {
      activeRow = activated as UserLanguageRow;
    }
  }

  const matchedLanguage =
    languages.find((l) => l.id === activeRow.language_id) ?? defaultLanguage;

  return {
    profile,
    activeLanguage: buildActiveLanguageContext(activeRow, matchedLanguage),
    languages,
  };
}

export async function getShellInitialData(): Promise<ShellInitialData | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const { profile, activeLanguage } = await getProfileAndActiveLanguage(user.id);
  const dueCount = await countDueReviewCards(user.id, activeLanguage.languageId);

  return {
    user: {
      ...user,
      name: profile.name.trim() || user.name,
    },
    profile,
    activeLanguage,
    dueCount,
    streakDays: activeLanguage.streakDays,
    theme: profile.theme,
    isDemoMode: user.isDemo,
  };
}

export async function updateSettings(
  userId: string,
  input: UpdateSettingsInput
): Promise<{ profile: ProfileRow; activeLanguage: ActiveLanguageContext }> {
  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const nowIso = new Date().toISOString();

    const targetLang =
      input.targetLanguageCode !== undefined
        ? store.languages.find((lang) => lang.code === input.targetLanguageCode)
        : undefined;
    if (input.targetLanguageCode !== undefined && !targetLang) {
      throw new Error("Idioma objetivo no soportado.");
    }

    if (input.name !== undefined) store.profile.name = input.name.trim();
    if (input.nativeLanguageCode !== undefined) {
      store.profile.native_language_code = input.nativeLanguageCode;
    }
    if (input.preferredTtsVoice !== undefined) {
      store.profile.preferred_tts_voice = input.preferredTtsVoice;
    }
    if (input.theme !== undefined) {
      store.profile.theme = input.theme;
    }
    store.profile.updated_at = nowIso;

    let activeRow =
      store.userLanguages.find((row) => row.is_active) ??
      store.userLanguages[0];

    if (targetLang) {
      for (const row of store.userLanguages) {
        row.is_active = false;
      }
      let targetRow = store.userLanguages.find(
        (row) => row.language_id === targetLang.id
      );
      if (!targetRow) {
        targetRow = {
          id: crypto.randomUUID(),
          user_id: userId,
          language_id: targetLang.id,
          level: input.level ?? activeRow.level,
          daily_goal_minutes:
            input.dailyGoalMinutes ?? activeRow.daily_goal_minutes,
          streak_days: 0,
          is_active: true,
          created_at: nowIso,
          updated_at: nowIso,
        };
        store.userLanguages.push(targetRow);
      } else {
        targetRow.is_active = true;
        targetRow.updated_at = nowIso;
      }
      activeRow = targetRow;
    }

    if (input.level !== undefined) {
      activeRow.level = input.level;
      activeRow.updated_at = nowIso;
    }
    if (input.dailyGoalMinutes !== undefined) {
      activeRow.daily_goal_minutes = input.dailyGoalMinutes;
      activeRow.updated_at = nowIso;
    }

    const activeLangRow =
      store.languages.find((l) => l.id === activeRow.language_id) ??
      store.languages[0];

    return {
      profile: { ...store.profile },
      activeLanguage: buildActiveLanguageContext(activeRow, activeLangRow),
    };
  }

  const supabase = await createClient();
  const profilePatch: Partial<ProfileRow> = {};
  if (input.name !== undefined) profilePatch.name = input.name.trim();
  if (input.nativeLanguageCode !== undefined) {
    profilePatch.native_language_code = input.nativeLanguageCode;
  }
  if (input.preferredTtsVoice !== undefined) {
    profilePatch.preferred_tts_voice = input.preferredTtsVoice;
  }
  if (input.theme !== undefined) {
    profilePatch.theme = input.theme;
  }

  if (Object.keys(profilePatch).length > 0) {
    const { error: profileError } = await supabase
      .from("profiles")
      .update(profilePatch)
      .eq("id", userId);
    if (profileError) {
      throw new Error(`Error al actualizar perfil: ${profileError.message}`);
    }
  }

  const needsLanguageUpdate =
    input.targetLanguageCode !== undefined ||
    input.level !== undefined ||
    input.dailyGoalMinutes !== undefined;

  if (needsLanguageUpdate) {
    const current = await getProfileAndActiveLanguage(userId);
    const targetLang = input.targetLanguageCode
      ? current.languages.find((l) => l.code === input.targetLanguageCode)
      : current.languages.find((l) => l.id === current.activeLanguage.languageId);

    if (!targetLang) {
      throw new Error("Idioma objetivo no soportado.");
    }

    const isSwitching = targetLang.id !== current.activeLanguage.languageId;
    if (isSwitching) {
      // Must deactivate current active row first due to uniq_user_active_language
      const { error: deactivateError } = await supabase
        .from("user_languages")
        .update({ is_active: false })
        .eq("user_id", userId)
        .eq("is_active", true);
      if (deactivateError) {
        throw new Error(
          `Error al cambiar idioma activo: ${deactivateError.message}`
        );
      }

      const { data: existingTarget } = await supabase
        .from("user_languages")
        .select("*")
        .eq("user_id", userId)
        .eq("language_id", targetLang.id)
        .maybeSingle();

      if (existingTarget) {
        const { error: activateError } = await supabase
          .from("user_languages")
          .update({
            is_active: true,
            ...(input.level !== undefined ? { level: input.level } : {}),
            ...(input.dailyGoalMinutes !== undefined
              ? { daily_goal_minutes: input.dailyGoalMinutes }
              : {}),
          })
          .eq("id", (existingTarget as UserLanguageRow).id);
        if (activateError) {
          throw new Error(
            `Error al activar idioma objetivo: ${activateError.message}`
          );
        }
      } else {
        const { error: insertLangError } = await supabase
          .from("user_languages")
          .insert({
            user_id: userId,
            language_id: targetLang.id,
            level: input.level ?? current.activeLanguage.level,
            daily_goal_minutes:
              input.dailyGoalMinutes ?? current.activeLanguage.dailyGoalMinutes,
            streak_days: 0,
            is_active: true,
          });
        if (insertLangError) {
          throw new Error(
            `Error al crear configuración del idioma: ${insertLangError.message}`
          );
        }
      }
    } else {
      const langPatch: Partial<UserLanguageRow> = {};
      if (input.level !== undefined) langPatch.level = input.level;
      if (input.dailyGoalMinutes !== undefined) {
        langPatch.daily_goal_minutes = input.dailyGoalMinutes;
      }
      if (Object.keys(langPatch).length > 0) {
        const { error: updateLangError } = await supabase
          .from("user_languages")
          .update(langPatch)
          .eq("id", current.activeLanguage.userLanguageId);
        if (updateLangError) {
          throw new Error(
            `Error al actualizar preferencias de idioma: ${updateLangError.message}`
          );
        }
      }
    }
  }

  const refreshed = await getProfileAndActiveLanguage(userId);
  return {
    profile: refreshed.profile,
    activeLanguage: refreshed.activeLanguage,
  };
}

/* -------------------------------------------------------------------------- */
/* 3. Texts CRUD & Audio Storage                                               */
/* -------------------------------------------------------------------------- */

export async function listTexts(
  userId: string,
  filters?: ListTextsFilter
): Promise<TextWithStats[]> {
  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const languageMap = new Map(store.languages.map((l) => [l.id, l]));
    const termsById = new Map(store.vocabularyTerms.map((t) => [t.id, t]));
    const vocabStatusByLang = new Map<number, Map<string, "known" | "learning">>();

    for (const uv of store.userVocabulary) {
      if (uv.user_id !== userId) continue;
      if (uv.status !== "known" && uv.status !== "learning") continue;
      const term = termsById.get(uv.vocabulary_term_id);
      if (!term) continue;
      let langMap = vocabStatusByLang.get(term.language_id);
      if (!langMap) {
        langMap = new Map();
        vocabStatusByLang.set(term.language_id, langMap);
      }
      langMap.set(term.normalized_term, uv.status);
    }

    const queryLower = filters?.q?.trim().toLowerCase() ?? "";
    const filtered = store.texts
      .filter((t) => t.user_id === userId)
      .filter((t) =>
        filters?.languageId !== undefined
          ? t.language_id === filters.languageId
          : true
      )
      .filter((t) => (filters?.level ? t.level === filters.level : true))
      .filter((t) => (filters?.source ? t.source === filters.source : true))
      .filter((t) =>
        queryLower
          ? t.title.toLowerCase().includes(queryLower) ||
            t.body.toLowerCase().includes(queryLower)
          : true
      )
      .sort(sortTextsRecentFirst);

    return filtered.map((text) =>
      enrichTextWithStats({ ...text }, languageMap, vocabStatusByLang)
    );
  }

  const supabase = await createClient();
  let query = supabase.from("texts").select("*").eq("user_id", userId);
  if (filters?.languageId !== undefined) {
    query = query.eq("language_id", filters.languageId);
  }
  if (filters?.level) {
    query = query.eq("level", filters.level);
  }
  if (filters?.source) {
    query = query.eq("source", filters.source);
  }
  if (filters?.q?.trim()) {
    query = query.ilike("title", `%${filters.q.trim()}%`);
  }

  const [textsRes, languagesRes, vocabRes] = await Promise.all([
    query
      .order("last_read_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("languages")
      .select("id, code, name, native_name, is_rtl, default_tts_voice, created_at"),
    supabase
      .from("user_vocabulary")
      .select(
        "status, vocabulary_terms!inner(language_id, normalized_term)"
      )
      .eq("user_id", userId)
      .in("status", ["known", "learning"]),
  ]);

  if (textsRes.error) {
    throw new Error(`Error al listar lecturas: ${textsRes.error.message}`);
  }

  const languages = (languagesRes.data ?? []) as LanguageRow[];
  const languageMap = new Map(languages.map((l) => [l.id, l]));

  const vocabStatusByLang = new Map<number, Map<string, "known" | "learning">>();
  interface JoinedStatusRow {
    status: "known" | "learning";
    vocabulary_terms:
      | { language_id: number; normalized_term: string }
      | { language_id: number; normalized_term: string }[];
  }
  for (const row of (vocabRes.data ?? []) as JoinedStatusRow[]) {
    const term = unwrapRelation(row.vocabulary_terms);
    if (!term) continue;
    let langMap = vocabStatusByLang.get(term.language_id);
    if (!langMap) {
      langMap = new Map();
      vocabStatusByLang.set(term.language_id, langMap);
    }
    langMap.set(term.normalized_term, row.status);
  }

  return ((textsRes.data ?? []) as TextRow[]).map((text) =>
    enrichTextWithStats(text, languageMap, vocabStatusByLang)
  );
}

export async function getTextById(
  userId: string,
  textId: string
): Promise<TextWithStats | null> {
  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const found = store.texts.find(
      (t) => t.id === textId && t.user_id === userId
    );
    if (!found) return null;

    const languageMap = new Map(store.languages.map((l) => [l.id, l]));
    const termsById = new Map(store.vocabularyTerms.map((t) => [t.id, t]));
    const vocabStatusByLang = new Map<number, Map<string, "known" | "learning">>();
    const langMap = new Map<string, "known" | "learning">();
    for (const uv of store.userVocabulary) {
      if (uv.user_id !== userId) continue;
      if (uv.status !== "known" && uv.status !== "learning") continue;
      const term = termsById.get(uv.vocabulary_term_id);
      if (term && term.language_id === found.language_id) {
        langMap.set(term.normalized_term, uv.status);
      }
    }
    vocabStatusByLang.set(found.language_id, langMap);

    return enrichTextWithStats({ ...found }, languageMap, vocabStatusByLang);
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("texts")
    .select("*")
    .eq("id", textId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) return null;
  const text = data as TextRow;

  const [languagesRes, vocabRes] = await Promise.all([
    supabase
      .from("languages")
      .select("id, code, name, native_name, is_rtl, default_tts_voice, created_at")
      .eq("id", text.language_id),
    supabase
      .from("user_vocabulary")
      .select("status, vocabulary_terms!inner(language_id, normalized_term)")
      .eq("user_id", userId)
      .eq("vocabulary_terms.language_id", text.language_id)
      .in("status", ["known", "learning"]),
  ]);

  const languages = (languagesRes.data ?? []) as LanguageRow[];
  const languageMap = new Map(languages.map((l) => [l.id, l]));
  const vocabStatusByLang = new Map<number, Map<string, "known" | "learning">>();
  const langMap = new Map<string, "known" | "learning">();
  interface JoinedStatusRow {
    status: "known" | "learning";
    vocabulary_terms:
      | { language_id: number; normalized_term: string }
      | { language_id: number; normalized_term: string }[];
  }
  for (const row of (vocabRes.data ?? []) as JoinedStatusRow[]) {
    const term = unwrapRelation(row.vocabulary_terms);
    if (term) langMap.set(term.normalized_term, row.status);
  }
  vocabStatusByLang.set(text.language_id, langMap);

  return enrichTextWithStats(text, languageMap, vocabStatusByLang);
}

export async function createText(
  userId: string,
  input: CreateTextInput
): Promise<TextRow> {
  const languages = await getLanguages();
  const lang = languages.find((l) => l.id === input.languageId);
  const langCode = lang?.code ?? "en";
  const computedWordCount =
    input.wordCount !== undefined
      ? input.wordCount
      : extractWordsInternal(input.body, langCode).totalWords;

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const nowIso = new Date().toISOString();
    const newRow: TextRow = {
      id: crypto.randomUUID(),
      user_id: userId,
      language_id: input.languageId,
      title: input.title.trim(),
      body: input.body.trim(),
      level: input.level,
      source: input.source,
      source_url: input.sourceUrl ?? null,
      word_count: computedWordCount,
      audio_path: null,
      audio_status: "none",
      audio_duration_seconds: null,
      last_read_progress: 0,
      last_read_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    store.texts.unshift(newRow);
    return { ...newRow };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("texts")
    .insert({
      user_id: userId,
      language_id: input.languageId,
      title: input.title.trim(),
      body: input.body.trim(),
      level: input.level,
      source: input.source,
      source_url: input.sourceUrl ?? null,
      word_count: computedWordCount,
      audio_status: "none",
      last_read_progress: 0,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Error al crear la lectura: ${error?.message ?? "desconocido"}`);
  }
  return data as TextRow;
}

export async function updateText(
  userId: string,
  textId: string,
  input: UpdateTextInput
): Promise<TextRow | null> {
  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const found = store.texts.find(
      (t) => t.id === textId && t.user_id === userId
    );
    if (!found) return null;

    if (input.title !== undefined) found.title = input.title.trim();
    if (input.level !== undefined) found.level = input.level;
    if (input.lastReadProgress !== undefined) {
      found.last_read_progress = Math.max(
        0,
        Math.min(100, Math.round(input.lastReadProgress))
      );
    }
    if (input.lastReadAt !== undefined) found.last_read_at = input.lastReadAt;
    if (input.audioStatus !== undefined) found.audio_status = input.audioStatus;
    if (input.audioPath !== undefined) found.audio_path = input.audioPath;
    if (input.audioDurationSeconds !== undefined) {
      found.audio_duration_seconds = input.audioDurationSeconds;
    }
    found.updated_at = new Date().toISOString();
    return { ...found };
  }

  const patch: Partial<TextRow> = {};
  if (input.title !== undefined) patch.title = input.title.trim();
  if (input.level !== undefined) patch.level = input.level;
  if (input.lastReadProgress !== undefined) {
    patch.last_read_progress = Math.max(
      0,
      Math.min(100, Math.round(input.lastReadProgress))
    );
  }
  if (input.lastReadAt !== undefined) patch.last_read_at = input.lastReadAt;
  if (input.audioStatus !== undefined) patch.audio_status = input.audioStatus;
  if (input.audioPath !== undefined) patch.audio_path = input.audioPath;
  if (input.audioDurationSeconds !== undefined) {
    patch.audio_duration_seconds = input.audioDurationSeconds;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("texts")
    .update(patch)
    .eq("id", textId)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();

  if (error || !data) return null;
  return data as TextRow;
}

export async function deleteText(
  userId: string,
  textId: string
): Promise<{ deleted: boolean; audioPath: string | null }> {
  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const index = store.texts.findIndex(
      (t) => t.id === textId && t.user_id === userId
    );
    if (index === -1) {
      return { deleted: false, audioPath: null };
    }
    const [removed] = store.texts.splice(index, 1);
    if (removed.audio_path) {
      store.audioBuffers.delete(removed.audio_path);
    }
    return { deleted: true, audioPath: removed.audio_path };
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("texts")
    .select("id, audio_path")
    .eq("id", textId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!existing) {
    return { deleted: false, audioPath: null };
  }

  const audioPath = (existing as { id: string; audio_path: string | null })
    .audio_path;

  if (audioPath && isSupabaseAdminConfigured()) {
    try {
      await createAdminClient().storage.from("tts-audio").remove([audioPath]);
    } catch {
      // Do not block DB row deletion if Storage cleanup fails
    }
  }

  const { error } = await supabase
    .from("texts")
    .delete()
    .eq("id", textId)
    .eq("user_id", userId);

  if (error) {
    throw new Error(`Error al eliminar la lectura: ${error.message}`);
  }

  return { deleted: true, audioPath };
}

export async function saveTextAudio(
  userId: string,
  textId: string,
  mp3Buffer: Buffer,
  durationSeconds: number
): Promise<{ audioPath: string; durationSeconds: number; signedUrl: string }> {
  const existing = await getTextById(userId, textId);
  if (!existing) {
    throw new Error("Lectura no encontrada o sin permiso.");
  }

  const audioPath = `${userId}/${textId}.mp3`;
  const roundedDuration = Math.max(1, Math.round(durationSeconds));

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    store.audioBuffers.set(audioPath, mp3Buffer);
    await updateText(userId, textId, {
      audioPath,
      audioStatus: "ready",
      audioDurationSeconds: roundedDuration,
    });
    return {
      audioPath,
      durationSeconds: roundedDuration,
      signedUrl: `/api/texts/${textId}/audio?t=${Date.now()}`,
    };
  }

  const storageClient = isSupabaseAdminConfigured()
    ? createAdminClient()
    : await createClient();
  const { error: uploadError } = await storageClient.storage
    .from("tts-audio")
    .upload(audioPath, mp3Buffer, {
      contentType: "audio/mpeg",
      upsert: true,
      cacheControl: "3600",
    });

  if (uploadError) {
    throw new Error(`Error al subir audio MP3: ${uploadError.message}`);
  }

  await updateText(userId, textId, {
    audioPath,
    audioStatus: "ready",
    audioDurationSeconds: roundedDuration,
  });

  const { data: signedData } = await storageClient.storage
    .from("tts-audio")
    .createSignedUrl(audioPath, 3600);

  return {
    audioPath,
    durationSeconds: roundedDuration,
    signedUrl:
      signedData?.signedUrl ?? `/api/texts/${textId}/audio?t=${Date.now()}`,
  };
}

export async function getTextAudioBuffer(
  userId: string,
  textId: string
): Promise<Buffer | null> {
  const text = await getTextById(userId, textId);
  if (!text || !text.audio_path) return null;

  if (!isSupabaseConfigured()) {
    return getDemoStore().audioBuffers.get(text.audio_path) ?? null;
  }

  if (!isSupabaseAdminConfigured()) return null;
  const { data, error } = await createAdminClient()
    .storage.from("tts-audio")
    .download(text.audio_path);

  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}

export async function getTextAudioSignedUrl(
  userId: string,
  textId: string,
  expiresInSeconds = 3600
): Promise<string | null> {
  const text = await getTextById(userId, textId);
  if (!text || text.audio_status !== "ready" || !text.audio_path) {
    return null;
  }

  if (!isSupabaseConfigured()) {
    if (!getDemoStore().audioBuffers.has(text.audio_path)) return null;
    return `/api/texts/${textId}/audio?t=${Date.now()}`;
  }

  if (!isSupabaseAdminConfigured()) return null;
  const { data, error } = await createAdminClient()
    .storage.from("tts-audio")
    .createSignedUrl(text.audio_path, expiresInSeconds);

  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

/* -------------------------------------------------------------------------- */
/* 4. Reading Heartbeat                                                        */
/* -------------------------------------------------------------------------- */

export async function recordHeartbeat(
  userId: string,
  textId: string,
  input: RecordHeartbeatInput
): Promise<RecordHeartbeatResult | null> {
  const recordedSeconds = Math.max(0, Math.min(300, Math.round(input.seconds)));
  const nowIso = new Date().toISOString();
  const todayIso = getUtcTodayString();

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const text = store.texts.find(
      (t) => t.id === textId && t.user_id === userId
    );
    if (!text) return null;

    text.last_read_at = nowIso;
    if (input.progress !== undefined) {
      text.last_read_progress = Math.max(
        0,
        Math.min(100, Math.round(input.progress))
      );
    }
    text.updated_at = nowIso;

    const updatedLog = incrementDailyStudyLogDemo(
      userId,
      text.language_id,
      todayIso,
      { readingSeconds: recordedSeconds }
    );
    const streakDays = recomputeAndPersistStreakDemo(
      userId,
      text.language_id,
      todayIso
    );

    return {
      recordedSeconds,
      totalTodaySeconds: updatedLog.reading_seconds + updatedLog.review_seconds,
      progress: text.last_read_progress,
      streakDays,
    };
  }

  const supabase = await createClient();
  const { data: textData } = await supabase
    .from("texts")
    .select("id, language_id, last_read_progress")
    .eq("id", textId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!textData) return null;
  const textRow = textData as {
    id: string;
    language_id: number;
    last_read_progress: number;
  };

  const nextProgress =
    input.progress !== undefined
      ? Math.max(0, Math.min(100, Math.round(input.progress)))
      : textRow.last_read_progress;

  await supabase
    .from("texts")
    .update({
      last_read_at: nowIso,
      last_read_progress: nextProgress,
    })
    .eq("id", textId)
    .eq("user_id", userId);

  const updatedLog = await incrementDailyStudyLogSupabase(
    supabase,
    userId,
    textRow.language_id,
    todayIso,
    { readingSeconds: recordedSeconds }
  );

  const streakDays = await recomputeAndPersistStreakSupabase(
    supabase,
    userId,
    textRow.language_id,
    todayIso
  );

  return {
    recordedSeconds,
    totalTodaySeconds: updatedLog
      ? updatedLog.reading_seconds + updatedLog.review_seconds
      : recordedSeconds,
    progress: nextProgress,
    streakDays,
  };
}

/* -------------------------------------------------------------------------- */
/* 4b. Teacher Virtual practice minutes                                        */
/* -------------------------------------------------------------------------- */

export async function recordTeacherPractice(
  userId: string,
  languageId: number,
  seconds: number
): Promise<{ recordedSeconds: number; totalTodaySeconds: number; streakDays: number }> {
  const recordedSeconds = Math.max(0, Math.min(900, Math.round(seconds)));
  const todayIso = getUtcTodayString();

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
/* 5. Vocabulary Lookup, Status, Notes & Export                                */
/* -------------------------------------------------------------------------- */

export async function getVocabularyMapForLanguage(
  userId: string,
  languageId: number
): Promise<Record<string, VocabMapEntry>> {
  const result: Record<string, VocabMapEntry> = {};

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const termsById = new Map(store.vocabularyTerms.map((t) => [t.id, t]));
    for (const uv of store.userVocabulary) {
      if (uv.user_id !== userId) continue;
      const term = termsById.get(uv.vocabulary_term_id);
      if (!term || term.language_id !== languageId) continue;
      result[term.normalized_term] = {
        userVocabularyId: uv.id,
        vocabularyTermId: term.id,
        normalizedTerm: term.normalized_term,
        displayTerm: term.display_term,
        status: uv.status,
        customNote: uv.custom_note,
        translation: term.cached_translation,
        phonetic: term.phonetic,
        partOfSpeech: term.part_of_speech,
        explanation: term.cached_explanation,
        example: term.cached_example,
        source: term.source,
        easeFactor: uv.ease_factor,
        intervalDays: uv.interval_days,
      };
    }
    return result;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_vocabulary")
    .select("*, vocabulary_terms!inner(*)")
    .eq("user_id", userId)
    .eq("vocabulary_terms.language_id", languageId);

  if (error) {
    throw new Error(`Error al cargar vocabulario: ${error.message}`);
  }

  interface JoinedUserVocab extends UserVocabularyRow {
    vocabulary_terms: VocabularyTermRow | VocabularyTermRow[];
  }

  for (const row of (data ?? []) as JoinedUserVocab[]) {
    const term = unwrapRelation(row.vocabulary_terms);
    if (!term) continue;
    result[term.normalized_term] = {
      userVocabularyId: row.id,
      vocabularyTermId: term.id,
      normalizedTerm: term.normalized_term,
      displayTerm: term.display_term,
      status: row.status,
      customNote: row.custom_note,
      translation: term.cached_translation,
      phonetic: term.phonetic,
      partOfSpeech: term.part_of_speech,
      explanation: term.cached_explanation,
      example: term.cached_example,
      source: term.source,
      easeFactor: row.ease_factor,
      intervalDays: row.interval_days,
    };
  }

  return result;
}

export async function lookupOrCacheTerm(
  input: LookupOrCacheTermInput
): Promise<LookupOrCacheTermResult> {
  const nowIso = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const existing = store.vocabularyTerms.find(
      (t) =>
        t.language_id === input.languageId &&
        t.normalized_term === input.normalizedTerm &&
        t.target_lang_code === input.targetLangCode
    );

    if (existing && (existing.cached_translation !== "" || !input.onCacheMiss)) {
      const userVocab =
        store.userVocabulary.find(
          (uv) =>
            uv.user_id === input.userId && uv.vocabulary_term_id === existing.id
        ) ?? null;
      return {
        term: { ...existing },
        userVocabulary: userVocab ? { ...userVocab } : null,
        cacheHit: true,
      };
    }

    const external = (await input.onCacheMiss?.()) ?? null;

    if (existing) {
      if (external) {
        existing.phonetic = external.phonetic;
        existing.part_of_speech = external.partOfSpeech;
        existing.cached_translation = external.translation;
        existing.cached_explanation = external.explanation;
        existing.cached_example = external.example;
        existing.source = external.source;
        existing.updated_at = nowIso;
      }
      const userVocab =
        store.userVocabulary.find(
          (uv) =>
            uv.user_id === input.userId && uv.vocabulary_term_id === existing.id
        ) ?? null;
      return {
        term: { ...existing },
        userVocabulary: userVocab ? { ...userVocab } : null,
        cacheHit: false,
      };
    }

    const createdTerm: VocabularyTermRow = {
      id: crypto.randomUUID(),
      language_id: input.languageId,
      normalized_term: input.normalizedTerm,
      display_term: input.displayTerm,
      target_lang_code: input.targetLangCode,
      phonetic: external?.phonetic ?? null,
      part_of_speech: external?.partOfSpeech ?? null,
      cached_translation: external?.translation ?? "",
      cached_explanation: external?.explanation ?? null,
      cached_example: external?.example ?? null,
      source: external?.source ?? "manual",
      created_at: nowIso,
      updated_at: nowIso,
    };
    store.vocabularyTerms.push(createdTerm);

    return {
      term: { ...createdTerm },
      userVocabulary: null,
      cacheHit: false,
    };
  }

  const supabase = await createClient();
  const { data: cached } = await supabase
    .from("vocabulary_terms")
    .select("*")
    .eq("language_id", input.languageId)
    .eq("normalized_term", input.normalizedTerm)
    .eq("target_lang_code", input.targetLangCode)
    .maybeSingle();

  const existingTerm = cached as VocabularyTermRow | null;
  if (
    existingTerm &&
    (existingTerm.cached_translation !== "" || !input.onCacheMiss)
  ) {
    const { data: uvData } = await supabase
      .from("user_vocabulary")
      .select("*")
      .eq("user_id", input.userId)
      .eq("vocabulary_term_id", existingTerm.id)
      .maybeSingle();

    return {
      term: existingTerm,
      userVocabulary: (uvData as UserVocabularyRow | null) ?? null,
      cacheHit: true,
    };
  }

  const external = (await input.onCacheMiss?.()) ?? null;
  const writer = isSupabaseAdminConfigured() ? createAdminClient() : supabase;

  const { data: upsertedTerm, error: upsertError } = await writer
    .from("vocabulary_terms")
    .upsert(
      {
        language_id: input.languageId,
        normalized_term: input.normalizedTerm,
        display_term: input.displayTerm,
        target_lang_code: input.targetLangCode,
        phonetic: external?.phonetic ?? existingTerm?.phonetic ?? null,
        part_of_speech:
          external?.partOfSpeech ?? existingTerm?.part_of_speech ?? null,
        cached_translation:
          external?.translation ?? existingTerm?.cached_translation ?? "",
        cached_explanation:
          external?.explanation ?? existingTerm?.cached_explanation ?? null,
        cached_example:
          external?.example ?? existingTerm?.cached_example ?? null,
        source: external?.source ?? existingTerm?.source ?? "manual",
      },
      { onConflict: "language_id,normalized_term,target_lang_code" }
    )
    .select("*")
    .single();

  if (upsertError || !upsertedTerm) {
    throw new Error(
      `Error al guardar término en caché: ${upsertError?.message ?? "desconocido"}`
    );
  }

  const term = upsertedTerm as VocabularyTermRow;
  const { data: uvData } = await supabase
    .from("user_vocabulary")
    .select("*")
    .eq("user_id", input.userId)
    .eq("vocabulary_term_id", term.id)
    .maybeSingle();

  return {
    term,
    userVocabulary: (uvData as UserVocabularyRow | null) ?? null,
    cacheHit: false,
  };
}

export async function upsertUserVocabularyStatus(
  userId: string,
  input: UpsertVocabStatusInput
): Promise<{ userVocabulary: UserVocabularyRow; term: VocabularyTermRow } | null> {
  const nowIso = new Date().toISOString();
  const todayIso = getUtcTodayString();

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    let term: VocabularyTermRow | undefined;

    if (input.vocabularyTermId) {
      term = store.vocabularyTerms.find((t) => t.id === input.vocabularyTermId);
    } else if (input.term && input.languageId !== undefined) {
      const lang = store.languages.find((l) => l.id === input.languageId);
      const normalized =
        input.normalizedTerm ??
        normalizeTermInternal(input.term, lang?.code ?? "en");
      const targetLangCode =
        input.targetLangCode ?? store.profile.native_language_code;

      term = store.vocabularyTerms.find(
        (t) =>
          t.language_id === input.languageId &&
          t.normalized_term === normalized &&
          t.target_lang_code === targetLangCode
      );
      if (!term && normalized) {
        term = {
          id: crypto.randomUUID(),
          language_id: input.languageId,
          normalized_term: normalized,
          display_term: input.term.trim(),
          target_lang_code: targetLangCode,
          phonetic: null,
          part_of_speech: null,
          cached_translation: "",
          cached_explanation: null,
          cached_example: null,
          source: "manual",
          created_at: nowIso,
          updated_at: nowIso,
        };
        store.vocabularyTerms.push(term);
      }
    }

    if (!term) return null;

    let existing = store.userVocabulary.find(
      (uv) => uv.user_id === userId && uv.vocabulary_term_id === term.id
    );
    const prevStatus = existing?.status ?? null;

    if (!existing) {
      existing = {
        id: crypto.randomUUID(),
        user_id: userId,
        vocabulary_term_id: term.id,
        status: input.status,
        custom_note: null,
        ease_factor: 2.5,
        interval_days: 0,
        repetitions: 0,
        next_review_at: nowIso,
        learned_at: input.status === "known" ? nowIso : null,
        created_at: nowIso,
        updated_at: nowIso,
      };
      store.userVocabulary.push(existing);
    } else {
      existing.status = input.status;
      if (input.status === "known") {
        existing.learned_at = existing.learned_at ?? nowIso;
      } else if (input.status === "learning") {
        if (prevStatus !== "learning") {
          existing.next_review_at = nowIso;
        }
        existing.learned_at = null;
      } else {
        existing.learned_at = null;
      }
      existing.updated_at = nowIso;
    }

    if (input.status === "known" && prevStatus !== "known") {
      incrementDailyStudyLogDemo(userId, term.language_id, todayIso, {
        wordsMarkedKnown: 1,
      });
    } else if (input.status === "learning" && prevStatus !== "learning") {
      incrementDailyStudyLogDemo(userId, term.language_id, todayIso, {
        wordsMarkedLearning: 1,
      });
    }

    return {
      userVocabulary: { ...existing },
      term: { ...term },
    };
  }

  const supabase = await createClient();
  let term: VocabularyTermRow | null = null;

  if (input.vocabularyTermId) {
    const { data } = await supabase
      .from("vocabulary_terms")
      .select("*")
      .eq("id", input.vocabularyTermId)
      .maybeSingle();
    term = (data as VocabularyTermRow | null) ?? null;
  } else if (input.term && input.languageId !== undefined) {
    const languages = await getLanguages();
    const lang = languages.find((l) => l.id === input.languageId);
    const normalized =
      input.normalizedTerm ??
      normalizeTermInternal(input.term, lang?.code ?? "en");
    const targetLangCode = input.targetLangCode ?? "es";

    if (normalized) {
      const lookup = await lookupOrCacheTerm({
        userId,
        languageId: input.languageId,
        normalizedTerm: normalized,
        displayTerm: input.term.trim(),
        targetLangCode,
      });
      term = lookup.term;
    }
  }

  if (!term) return null;

  const { data: existingData } = await supabase
    .from("user_vocabulary")
    .select("*")
    .eq("user_id", userId)
    .eq("vocabulary_term_id", term.id)
    .maybeSingle();

  const existing = (existingData as UserVocabularyRow | null) ?? null;
  const prevStatus = existing?.status ?? null;

  const nextLearnedAt =
    input.status === "known" ? (existing?.learned_at ?? nowIso) : null;
  const nextReviewAt =
    input.status === "learning" && prevStatus !== "learning"
      ? nowIso
      : (existing?.next_review_at ?? nowIso);

  const { data: upserted, error: upsertError } = await supabase
    .from("user_vocabulary")
    .upsert(
      {
        user_id: userId,
        vocabulary_term_id: term.id,
        status: input.status,
        custom_note: existing?.custom_note ?? null,
        ease_factor: existing?.ease_factor ?? 2.5,
        interval_days: existing?.interval_days ?? 0,
        repetitions: existing?.repetitions ?? 0,
        next_review_at: nextReviewAt,
        learned_at: nextLearnedAt,
      },
      { onConflict: "user_id,vocabulary_term_id" }
    )
    .select("*")
    .single();

  if (upsertError || !upserted) {
    throw new Error(
      `Error al actualizar estado de vocabulario: ${upsertError?.message ?? "desconocido"}`
    );
  }

  if (input.status === "known" && prevStatus !== "known") {
    await incrementDailyStudyLogSupabase(
      supabase,
      userId,
      term.language_id,
      todayIso,
      { wordsMarkedKnown: 1 }
    );
  } else if (input.status === "learning" && prevStatus !== "learning") {
    await incrementDailyStudyLogSupabase(
      supabase,
      userId,
      term.language_id,
      todayIso,
      { wordsMarkedLearning: 1 }
    );
  }

  return {
    userVocabulary: upserted as UserVocabularyRow,
    term,
  };
}

export async function updateUserVocabularyNote(
  userId: string,
  input: UpdateVocabNoteInput
): Promise<UserVocabularyRow | null> {
  const nowIso = new Date().toISOString();
  const cleanNote = input.customNote.trim() || null;

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const term = store.vocabularyTerms.find(
      (t) => t.id === input.vocabularyTermId
    );
    if (!term) return null;

    if (
      input.manualTranslation !== undefined &&
      term.cached_translation === "" &&
      term.source === "manual"
    ) {
      const cleanedManual = input.manualTranslation.trim();
      if (cleanedManual) {
        term.cached_translation = cleanedManual;
        term.updated_at = nowIso;
      }
    }

    let existing = store.userVocabulary.find(
      (uv) => uv.user_id === userId && uv.vocabulary_term_id === term.id
    );
    if (!existing) {
      existing = {
        id: crypto.randomUUID(),
        user_id: userId,
        vocabulary_term_id: term.id,
        status: "new",
        custom_note: cleanNote,
        ease_factor: 2.5,
        interval_days: 0,
        repetitions: 0,
        next_review_at: nowIso,
        learned_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };
      store.userVocabulary.push(existing);
    } else {
      existing.custom_note = cleanNote;
      existing.updated_at = nowIso;
    }

    return { ...existing };
  }

  const supabase = await createClient();
  const { data: termData } = await supabase
    .from("vocabulary_terms")
    .select("*")
    .eq("id", input.vocabularyTermId)
    .maybeSingle();

  const term = termData as VocabularyTermRow | null;
  if (!term) return null;

  const { data: existingData } = await supabase
    .from("user_vocabulary")
    .select("*")
    .eq("user_id", userId)
    .eq("vocabulary_term_id", term.id)
    .maybeSingle();

  const existing = (existingData as UserVocabularyRow | null) ?? null;

  const noteToPersist =
    cleanNote ??
    (input.manualTranslation?.trim() ? input.manualTranslation.trim() : null);

  const { data: upserted, error } = await supabase
    .from("user_vocabulary")
    .upsert(
      {
        user_id: userId,
        vocabulary_term_id: term.id,
        status: existing?.status ?? "new",
        custom_note: noteToPersist,
        ease_factor: existing?.ease_factor ?? 2.5,
        interval_days: existing?.interval_days ?? 0,
        repetitions: existing?.repetitions ?? 0,
        next_review_at: existing?.next_review_at ?? nowIso,
        learned_at: existing?.learned_at ?? null,
      },
      { onConflict: "user_id,vocabulary_term_id" }
    )
    .select("*")
    .single();

  if (error || !upserted) {
    throw new Error(
      `Error al guardar nota manual: ${error?.message ?? "desconocido"}`
    );
  }
  return upserted as UserVocabularyRow;
}

export async function listExportVocabulary(
  userId: string,
  languageId?: number
): Promise<ExportVocabRow[]> {
  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const termsById = new Map(store.vocabularyTerms.map((t) => [t.id, t]));
    const langsById = new Map(store.languages.map((l) => [l.id, l]));

    return store.userVocabulary
      .filter((uv) => uv.user_id === userId)
      .map((uv) => ({ uv, term: termsById.get(uv.vocabulary_term_id) }))
      .filter(
        (pair): pair is { uv: UserVocabularyRow; term: VocabularyTermRow } =>
          pair.term !== undefined &&
          (languageId === undefined || pair.term.language_id === languageId)
      )
      .sort((a, b) => Date.parse(b.uv.updated_at) - Date.parse(a.uv.updated_at))
      .map(({ uv, term }) => ({
        term: term.display_term,
        translation: term.cached_translation,
        phonetic: term.phonetic,
        partOfSpeech: term.part_of_speech,
        explanation: term.cached_explanation,
        example: term.cached_example,
        customNote: uv.custom_note,
        status: uv.status,
        languageCode: langsById.get(term.language_id)?.code ?? "en",
        repetitions: uv.repetitions,
        intervalDays: uv.interval_days,
        nextReviewAt: uv.next_review_at,
      }));
  }

  const supabase = await createClient();
  let query = supabase
    .from("user_vocabulary")
    .select("*, vocabulary_terms!inner(*)")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (languageId !== undefined) {
    query = query.eq("vocabulary_terms.language_id", languageId);
  }

  const [vocabRes, languages] = await Promise.all([query, getLanguages()]);
  if (vocabRes.error) {
    throw new Error(
      `Error al exportar vocabulario: ${vocabRes.error.message}`
    );
  }

  const langsById = new Map(languages.map((l) => [l.id, l]));
  interface JoinedRow extends UserVocabularyRow {
    vocabulary_terms: VocabularyTermRow | VocabularyTermRow[];
  }

  const rows: ExportVocabRow[] = [];
  for (const row of (vocabRes.data ?? []) as JoinedRow[]) {
    const term = unwrapRelation(row.vocabulary_terms);
    if (!term) continue;
    rows.push({
      term: term.display_term,
      translation: term.cached_translation,
      phonetic: term.phonetic,
      partOfSpeech: term.part_of_speech,
      explanation: term.cached_explanation,
      example: term.cached_example,
      customNote: row.custom_note,
      status: row.status,
      languageCode: langsById.get(term.language_id)?.code ?? "en",
      repetitions: row.repetitions,
      intervalDays: row.interval_days,
      nextReviewAt: row.next_review_at,
    });
  }
  return rows;
}

/* -------------------------------------------------------------------------- */
/* 6. SRS Review Queue & Submission                                            */
/* -------------------------------------------------------------------------- */

export async function countDueReviewCards(
  userId: string,
  languageId?: number
): Promise<number> {
  const nowIso = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const termsById = new Map(store.vocabularyTerms.map((t) => [t.id, t]));
    const nowMs = Date.now();
    let count = 0;
    for (const uv of store.userVocabulary) {
      if (uv.user_id !== userId || uv.status !== "learning") continue;
      if (Date.parse(uv.next_review_at) > nowMs) continue;
      if (languageId !== undefined) {
        const term = termsById.get(uv.vocabulary_term_id);
        if (!term || term.language_id !== languageId) continue;
      }
      count += 1;
    }
    return count;
  }

  const supabase = await createClient();
  let query = supabase
    .from("user_vocabulary")
    .select("id, vocabulary_terms!inner(language_id)", {
      count: "exact",
      head: true,
    })
    .eq("user_id", userId)
    .eq("status", "learning")
    .lte("next_review_at", nowIso);

  if (languageId !== undefined) {
    query = query.eq("vocabulary_terms.language_id", languageId);
  }

  const { count } = await query;
  return count ?? 0;
}

export async function listDueReviewCards(
  userId: string,
  languageId?: number,
  limit = 50
): Promise<DueReviewCard[]> {
  const nowIso = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const termsById = new Map(store.vocabularyTerms.map((t) => [t.id, t]));
    const langsById = new Map(store.languages.map((l) => [l.id, l]));
    const nowMs = Date.now();

    return store.userVocabulary
      .filter(
        (uv) =>
          uv.user_id === userId &&
          uv.status === "learning" &&
          Date.parse(uv.next_review_at) <= nowMs
      )
      .map((uv) => ({ uv, term: termsById.get(uv.vocabulary_term_id) }))
      .filter(
        (pair): pair is { uv: UserVocabularyRow; term: VocabularyTermRow } =>
          pair.term !== undefined &&
          (languageId === undefined || pair.term.language_id === languageId)
      )
      .sort(
        (a, b) =>
          Date.parse(a.uv.next_review_at) - Date.parse(b.uv.next_review_at)
      )
      .slice(0, limit)
      .map(({ uv, term }) => {
        const lang = langsById.get(term.language_id);
        return {
          userVocabularyId: uv.id,
          vocabularyTermId: term.id,
          languageId: term.language_id,
          languageCode: lang?.code ?? "en",
          isRtl: lang?.is_rtl ?? false,
          displayTerm: term.display_term,
          normalizedTerm: term.normalized_term,
          phonetic: term.phonetic,
          partOfSpeech: term.part_of_speech,
          translation: term.cached_translation,
          explanation: term.cached_explanation,
          example: term.cached_example,
          customNote: uv.custom_note,
          status: uv.status,
          easeFactor: uv.ease_factor,
          intervalDays: uv.interval_days,
          repetitions: uv.repetitions,
          nextReviewAt: uv.next_review_at,
        };
      });
  }

  const supabase = await createClient();
  let query = supabase
    .from("user_vocabulary")
    .select("*, vocabulary_terms!inner(*)")
    .eq("user_id", userId)
    .eq("status", "learning")
    .lte("next_review_at", nowIso)
    .order("next_review_at", { ascending: true })
    .limit(limit);

  if (languageId !== undefined) {
    query = query.eq("vocabulary_terms.language_id", languageId);
  }

  const [cardsRes, languages] = await Promise.all([query, getLanguages()]);
  if (cardsRes.error) {
    throw new Error(
      `Error al obtener tarjetas de repaso: ${cardsRes.error.message}`
    );
  }

  const langsById = new Map(languages.map((l) => [l.id, l]));
  interface JoinedCardRow extends UserVocabularyRow {
    vocabulary_terms: VocabularyTermRow | VocabularyTermRow[];
  }

  const cards: DueReviewCard[] = [];
  for (const row of (cardsRes.data ?? []) as JoinedCardRow[]) {
    const term = unwrapRelation(row.vocabulary_terms);
    if (!term) continue;
    const lang = langsById.get(term.language_id);
    cards.push({
      userVocabularyId: row.id,
      vocabularyTermId: term.id,
      languageId: term.language_id,
      languageCode: lang?.code ?? "en",
      isRtl: lang?.is_rtl ?? false,
      displayTerm: term.display_term,
      normalizedTerm: term.normalized_term,
      phonetic: term.phonetic,
      partOfSpeech: term.part_of_speech,
      translation: term.cached_translation,
      explanation: term.cached_explanation,
      example: term.cached_example,
      customNote: row.custom_note,
      status: row.status,
      easeFactor: row.ease_factor,
      intervalDays: row.interval_days,
      repetitions: row.repetitions,
      nextReviewAt: row.next_review_at,
    });
  }
  return cards;
}

export async function submitReview(
  userId: string,
  userVocabularyId: string,
  input: SubmitReviewInput
): Promise<SubmitReviewResult | null> {
  const nowIso = new Date().toISOString();
  const todayIso = getUtcTodayString();
  const safeElapsed = Math.max(0, Math.min(300, Math.round(input.elapsedSeconds)));

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const card = store.userVocabulary.find(
      (uv) => uv.id === userVocabularyId && uv.user_id === userId
    );
    if (!card) return null;

    const term = store.vocabularyTerms.find(
      (t) => t.id === card.vocabulary_term_id
    );
    if (!term) return null;

    const previousIntervalDays = card.interval_days;
    card.ease_factor = input.easeFactor;
    card.interval_days = input.intervalDays;
    card.repetitions = input.repetitions;
    card.next_review_at = input.nextReviewAt;
    if (input.newStatus) {
      card.status = input.newStatus;
      if (input.newStatus === "known" && !card.learned_at) {
        card.learned_at = nowIso;
      }
    }
    card.updated_at = nowIso;

    const reviewLog: ReviewLogRow = {
      id: crypto.randomUUID(),
      user_id: userId,
      user_vocabulary_id: card.id,
      quality: input.quality,
      previous_interval_days: previousIntervalDays,
      new_interval_days: input.intervalDays,
      reviewed_at: nowIso,
      created_at: nowIso,
    };
    store.reviewLogs.push(reviewLog);

    incrementDailyStudyLogDemo(userId, term.language_id, todayIso, {
      reviewSeconds: safeElapsed,
      reviewsCompleted: 1,
      reviewsCorrect: input.isCorrect ? 1 : 0,
      wordsMarkedKnown: input.newStatus === "known" ? 1 : 0,
    });

    const streakDays = recomputeAndPersistStreakDemo(
      userId,
      term.language_id,
      todayIso
    );
    const remainingDue = await countDueReviewCards(userId, term.language_id);

    return {
      card: { ...card },
      reviewLog: { ...reviewLog },
      remainingDue,
      streakDays,
    };
  }

  const supabase = await createClient();
  const { data: existingData } = await supabase
    .from("user_vocabulary")
    .select("*, vocabulary_terms!inner(language_id)")
    .eq("id", userVocabularyId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!existingData) return null;

  interface ExistingWithTerm extends UserVocabularyRow {
    vocabulary_terms: { language_id: number } | { language_id: number }[];
  }
  const existing = existingData as ExistingWithTerm;
  const termMeta = unwrapRelation(existing.vocabulary_terms);
  if (!termMeta) return null;

  const previousIntervalDays = existing.interval_days;
  const updatePayload: Partial<UserVocabularyRow> = {
    ease_factor: input.easeFactor,
    interval_days: input.intervalDays,
    repetitions: input.repetitions,
    next_review_at: input.nextReviewAt,
  };
  if (input.newStatus) {
    updatePayload.status = input.newStatus;
    if (input.newStatus === "known" && !existing.learned_at) {
      updatePayload.learned_at = nowIso;
    }
  }

  const { data: updatedCard, error: updateErr } = await supabase
    .from("user_vocabulary")
    .update(updatePayload)
    .eq("id", userVocabularyId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (updateErr || !updatedCard) {
    throw new Error(
      `Error al guardar repaso SRS: ${updateErr?.message ?? "desconocido"}`
    );
  }

  const { data: insertedLog, error: logErr } = await supabase
    .from("review_logs")
    .insert({
      user_id: userId,
      user_vocabulary_id: userVocabularyId,
      quality: input.quality,
      previous_interval_days: previousIntervalDays,
      new_interval_days: input.intervalDays,
      reviewed_at: nowIso,
    })
    .select("*")
    .single();

  if (logErr || !insertedLog) {
    throw new Error(
      `Error al registrar historial de repaso: ${logErr?.message ?? "desconocido"}`
    );
  }

  await incrementDailyStudyLogSupabase(
    supabase,
    userId,
    termMeta.language_id,
    todayIso,
    {
      reviewSeconds: safeElapsed,
      reviewsCompleted: 1,
      reviewsCorrect: input.isCorrect ? 1 : 0,
      wordsMarkedKnown: input.newStatus === "known" ? 1 : 0,
    }
  );

  const streakDays = await recomputeAndPersistStreakSupabase(
    supabase,
    userId,
    termMeta.language_id,
    todayIso
  );
  const remainingDue = await countDueReviewCards(userId, termMeta.language_id);

  return {
    card: updatedCard as UserVocabularyRow,
    reviewLog: insertedLog as ReviewLogRow,
    remainingDue,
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
  const todayIso = getUtcTodayString();
  const logsStartDate = getUtcDateDaysAgo(fetchDays - 1);
  const reviewsStartIso = `${getUtcDateDaysAgo(days - 1)}T00:00:00.000Z`;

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
  now: Date
): ConsumeQuotaResult {
  const usageDate = getUtcTodayString(now);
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
  const usageDate = getUtcTodayString(now);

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
      return consumeInMemoryQuota(userId, bucket, limit, now);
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
