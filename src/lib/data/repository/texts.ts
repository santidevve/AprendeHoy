/* Texts CRUD, text_terms, audio storage and reading heartbeats */

import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { classifyArticleTopics } from "@/lib/krashen";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type {
  LanguageRow,
  TextRow,
  TextTermRow,
} from "@/types/database";
import type {
  TextListItem,
  CreateTextInput,
  ListTextsFilter,
  RecordHeartbeatInput,
  RecordHeartbeatResult,
  TextWithStats,
  UpdateTextInput,
} from "@/types/domain";
import {
  getDemoStore,
} from "../demoStore";
import {
  enrichTextWithStats,
  extractWordsInternal,
  getLanguages,
  getUserStudyDayString,
  incrementDailyStudyLogDemo,
  incrementDailyStudyLogSupabase,
  recomputeAndPersistStreakDemo,
  recomputeAndPersistStreakSupabase,
  sortTextsRecentFirst,
  unwrapRelation,
} from "./shared";

/* -------------------------------------------------------------------------- */
/* 3. Texts CRUD & Audio Storage                                               */
/* -------------------------------------------------------------------------- */

const TEXT_LIST_COLUMNS =
  "id, user_id, language_id, title, level, source, source_url, word_count, " +
  "audio_path, audio_status, audio_duration_seconds, is_suggested, topics, " +
  "user_rating, rated_at, last_read_progress, last_read_at, created_at, updated_at";

type TextListRow = Omit<TextRow, "body"> & { body?: string };

/**
 * Loads the normalized term set of each text from `text_terms`. Texts created
 * before the table existed are backfilled once from their body and persisted.
 */
async function loadTextTermSets(
  supabase: SupabaseClient,
  texts: Array<Pick<TextRow, "id" | "language_id" | "word_count">>,
  languageCodeById: Map<number, string>
): Promise<Map<string, Set<string>>> {
  const result = new Map<string, Set<string>>();
  if (texts.length === 0) return result;

  const { data } = await supabase
    .from("text_terms")
    .select("text_id, normalized_term")
    .in("text_id", texts.map((t) => t.id));

  for (const row of (data ?? []) as TextTermRow[]) {
    let set = result.get(row.text_id);
    if (!set) {
      set = new Set<string>();
      result.set(row.text_id, set);
    }
    set.add(row.normalized_term);
  }

  const missing = texts.filter((t) => !result.has(t.id) && t.word_count > 0);
  if (missing.length === 0) return result;

  const { data: bodies } = await supabase
    .from("texts")
    .select("id, language_id, body")
    .in("id", missing.map((t) => t.id));

  for (const row of (bodies ?? []) as Array<
    Pick<TextRow, "id" | "language_id" | "body">
  >) {
    const langCode = languageCodeById.get(row.language_id);
    const terms = extractWordsInternal(row.body, langCode).uniqueNormalized;
    result.set(row.id, new Set(terms));

    if (terms.length > 0) {
      const rows = terms.map((normalized_term) => ({
        text_id: row.id,
        normalized_term,
      }));
      const CHUNK = 500;
      for (let i = 0; i < rows.length; i += CHUNK) {
        await supabase
          .from("text_terms")
          .upsert(rows.slice(i, i + CHUNK), {
            onConflict: "text_id,normalized_term",
            ignoreDuplicates: true,
          })
          .then(null, () => {
            // Non-fatal: the set is already computed in memory for this run.
          });
      }
    }
  }

  return result;
}

export async function listTexts(
  userId: string,
  filters?: ListTextsFilter
): Promise<TextListItem[]> {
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
  let query = supabase
    .from("texts")
    .select(TEXT_LIST_COLUMNS)
    .eq("user_id", userId);
  if (filters?.languageId !== undefined) {
    query = query.eq("language_id", filters.languageId);
  }
  if (filters?.level) {
    query = query.eq("level", filters.level);
  }
  if (filters?.source) {
    query = query.eq("source", filters.source);
  }
  const searchTerm = filters?.q?.trim();
  if (searchTerm) {
    // PostgREST separates or() conditions with commas: strip commas, quotes
    // and parentheses so user input cannot inject extra filters.
    const safe = searchTerm.replace(/[,()"]/g, " ").trim();
    if (safe) {
      query = query.or(`title.ilike.%${safe}%,body.ilike.%${safe}%`);
    }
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
  const languageCodeById = new Map(languages.map((l) => [l.id, l.code]));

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

  const texts = (textsRes.data ?? []) as unknown as TextListRow[];
  const termsByText = await loadTextTermSets(
    supabase,
    texts.map((t) => ({ id: t.id, language_id: t.language_id, word_count: t.word_count })),
    languageCodeById
  );

  return texts.map((text) =>
    enrichTextWithStats(
      text,
      languageMap,
      vocabStatusByLang,
      termsByText.get(text.id)
    )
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

    return enrichTextWithStats(
      { ...found },
      languageMap,
      vocabStatusByLang
    ) as TextWithStats;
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

  return enrichTextWithStats(
    text,
    languageMap,
    vocabStatusByLang
  ) as TextWithStats;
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

  const computedTopics =
    input.topics && input.topics.length > 0
      ? input.topics
      : classifyArticleTopics(input.title, input.body, langCode).topics;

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
      is_suggested: input.isSuggested ?? false,
      topics: computedTopics,
      user_rating: null,
      rated_at: null,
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
      is_suggested: input.isSuggested ?? false,
      topics: computedTopics,
      last_read_progress: 0,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Error al crear la lectura: ${error?.message ?? "desconocido"}`);
  }
  const created = data as TextRow;
  await persistTextTerms(supabase, created.id, input.body, langCode);
  return created;
}

/** Persists the normalized term set of a text (best-effort, chunked). */
async function persistTextTerms(
  supabase: SupabaseClient,
  textId: string,
  body: string,
  langCode: string
): Promise<void> {
  const terms = extractWordsInternal(body, langCode).uniqueNormalized;
  if (terms.length === 0) return;
  const rows = terms.map((normalized_term) => ({
    text_id: textId,
    normalized_term,
  }));
  const CHUNK = 500;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error: termsError } = await supabase
      .from("text_terms")
      .upsert(rows.slice(i, i + CHUNK), {
        onConflict: "text_id,normalized_term",
        ignoreDuplicates: true,
      });
    if (termsError) {
      // Non-fatal: text_terms lazily backfills from the body when missing.
      return;
    }
  }
}

export async function updateText(
  userId: string,
  textId: string,
  input: UpdateTextInput
): Promise<TextRow | null> {
  const nowIso = new Date().toISOString();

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
    if (input.audioTimings !== undefined) {
      found.audio_timings = input.audioTimings;
    }
    if (input.isSuggested !== undefined) {
      found.is_suggested = input.isSuggested;
    }
    if (input.topics !== undefined) {
      found.topics = input.topics;
    }
    if (input.userRating !== undefined) {
      found.user_rating = input.userRating;
      found.rated_at = input.userRating === null ? null : nowIso;
    }
    found.updated_at = nowIso;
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
  if (input.audioTimings !== undefined) {
    patch.audio_timings = input.audioTimings;
  }
  if (input.isSuggested !== undefined) {
    patch.is_suggested = input.isSuggested;
  }
  if (input.topics !== undefined) {
    patch.topics = input.topics;
  }
  if (input.userRating !== undefined) {
    patch.user_rating = input.userRating;
    patch.rated_at = input.userRating === null ? null : nowIso;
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

  if (audioPath) {
    try {
      const storageClient = isSupabaseAdminConfigured()
        ? createAdminClient()
        : supabase;
      await storageClient.storage.from("tts-audio").remove([audioPath]);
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
  durationSeconds: number,
  audioTimings?: TextRow["audio_timings"]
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
      ...(audioTimings !== undefined ? { audioTimings } : {}),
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
    ...(audioTimings !== undefined ? { audioTimings } : {}),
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

  const storageClient = isSupabaseAdminConfigured()
    ? createAdminClient()
    : await createClient();
  const { data, error } = await storageClient.storage
    .from("tts-audio")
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

  const storageClient = isSupabaseAdminConfigured()
    ? createAdminClient()
    : await createClient();
  const { data, error } = await storageClient.storage
    .from("tts-audio")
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
  const todayIso = await getUserStudyDayString(userId);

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
