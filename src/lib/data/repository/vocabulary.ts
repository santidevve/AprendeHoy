/* Vocabulary lookup cache, statuses, notes and export */

import crypto from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured, isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type {
  UserVocabularyRow,
  VocabularyTermRow,
} from "@/types/database";
import type {
  ExportVocabRow,
  LookupOrCacheTermInput,
  LookupOrCacheTermResult,
  UpdateVocabNoteInput,
  UpsertVocabStatusInput,
  VocabMapEntry,
} from "@/types/domain";
import {
  deriveMasteryLevel,
  statusToDefaultMasteryLevel,
  type MasteryLevel,
} from "@/lib/mastery";
import {
  getDemoStore,
} from "../demoStore";
import {
  getLanguages,
  getUserStudyDayString,
  incrementDailyStudyLogDemo,
  incrementDailyStudyLogSupabase,
  normalizeTermInternal,
  unwrapRelation,
} from "./shared";

/* -------------------------------------------------------------------------- */
/* 5. Vocabulary Lookup, Status, Notes & Export                                */
/* -------------------------------------------------------------------------- */

function resolveEffectiveTranslation(
  userVocab: Pick<UserVocabularyRow, "custom_translation"> | null | undefined,
  term: Pick<VocabularyTermRow, "cached_translation">
): string {
  const custom = userVocab?.custom_translation?.trim();
  return custom || term.cached_translation;
}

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
      const masteryLevel = deriveMasteryLevel({
        mastery_level: uv.mastery_level,
        status: uv.status,
        repetitions: uv.repetitions,
        interval_days: uv.interval_days,
      });
      result[term.normalized_term] = {
        userVocabularyId: uv.id,
        vocabularyTermId: term.id,
        normalizedTerm: term.normalized_term,
        displayTerm: term.display_term,
        status: uv.status,
        masteryLevel,
        customTranslation: uv.custom_translation ?? null,
        customNote: uv.custom_note,
        translation: resolveEffectiveTranslation(uv, term),
        phonetic: term.phonetic,
        partOfSpeech: term.part_of_speech,
        explanation: term.cached_explanation,
        example: term.cached_example,
        source: uv.custom_translation?.trim() ? "manual" : term.source,
        easeFactor: uv.ease_factor,
        intervalDays: uv.interval_days,
        repetitions: uv.repetitions,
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
    const masteryLevel = deriveMasteryLevel({
      mastery_level: row.mastery_level,
      status: row.status,
      repetitions: row.repetitions,
      interval_days: row.interval_days,
    });
    result[term.normalized_term] = {
      userVocabularyId: row.id,
      vocabularyTermId: term.id,
      normalizedTerm: term.normalized_term,
      displayTerm: term.display_term,
      status: row.status,
      masteryLevel,
      customTranslation: row.custom_translation ?? null,
      customNote: row.custom_note,
      translation: resolveEffectiveTranslation(row, term),
      phonetic: term.phonetic,
      partOfSpeech: term.part_of_speech,
      explanation: term.cached_explanation,
      example: term.cached_example,
      source: row.custom_translation?.trim() ? "manual" : term.source,
      easeFactor: row.ease_factor,
      intervalDays: row.interval_days,
      repetitions: row.repetitions,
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
  const todayIso = await getUserStudyDayString(userId);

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
      const incomingTranslation = input.translation?.trim() ?? "";
      if (!term && normalized) {
        term = {
          id: crypto.randomUUID(),
          language_id: input.languageId,
          normalized_term: normalized,
          display_term: input.term.trim(),
          target_lang_code: targetLangCode,
          phonetic: null,
          part_of_speech: null,
          cached_translation: incomingTranslation,
          cached_explanation: null,
          cached_example: null,
          source: incomingTranslation ? "manual" : "manual",
          created_at: nowIso,
          updated_at: nowIso,
        };
        store.vocabularyTerms.push(term);
      } else if (term && !term.cached_translation.trim() && incomingTranslation) {
        term.cached_translation = incomingTranslation;
        term.updated_at = nowIso;
      }
    }

    if (!term) return null;

    let existing = store.userVocabulary.find(
      (uv) => uv.user_id === userId && uv.vocabulary_term_id === term.id
    );
    const prevStatus = existing?.status ?? null;
    const resolvedMastery: MasteryLevel =
      input.masteryLevel ?? statusToDefaultMasteryLevel(input.status);

    if (!existing) {
      existing = {
        id: crypto.randomUUID(),
        user_id: userId,
        vocabulary_term_id: term.id,
        status: input.status,
        mastery_level: resolvedMastery,
        custom_translation: null,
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
      existing.mastery_level = resolvedMastery;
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
      const incomingTranslation = input.translation?.trim();
      const lookup = await lookupOrCacheTerm({
        userId,
        languageId: input.languageId,
        normalizedTerm: normalized,
        displayTerm: input.term.trim(),
        targetLangCode,
        ...(incomingTranslation
          ? {
              onCacheMiss: async () => ({
                phonetic: null,
                partOfSpeech: null,
                translation: incomingTranslation,
                explanation: null,
                example: null,
                source: "manual" as const,
              }),
            }
          : {}),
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
  const resolvedMastery: MasteryLevel =
    input.masteryLevel ?? statusToDefaultMasteryLevel(input.status);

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
        mastery_level: resolvedMastery,
        custom_translation: existing?.custom_translation ?? null,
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
  const cleanedManual = input.manualTranslation?.trim() || null;

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const term = store.vocabularyTerms.find(
      (t) => t.id === input.vocabularyTermId
    );
    if (!term) return null;

    if (cleanedManual && term.cached_translation === "" && term.source === "manual") {
      term.cached_translation = cleanedManual;
      term.updated_at = nowIso;
    }

    let existing = store.userVocabulary.find(
      (uv) => uv.user_id === userId && uv.vocabulary_term_id === term.id
    );
    const nextCustomTranslation =
      input.manualTranslation !== undefined
        ? cleanedManual && cleanedManual !== term.cached_translation
          ? cleanedManual
          : null
        : (existing?.custom_translation ?? null);

    if (!existing) {
      existing = {
        id: crypto.randomUUID(),
        user_id: userId,
        vocabulary_term_id: term.id,
        status: "new",
        mastery_level: 1,
        custom_translation: nextCustomTranslation,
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
      existing.custom_translation = nextCustomTranslation;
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

  // Store personalized translation on user_vocabulary so each learner owns their override
  // without mutating the shared vocabulary_terms dictionary cache.
  const nextCustomTranslation =
    input.manualTranslation !== undefined
      ? cleanedManual && cleanedManual !== term.cached_translation
        ? cleanedManual
        : null
      : (existing?.custom_translation ?? null);

  const { data: upserted, error } = await supabase
    .from("user_vocabulary")
    .upsert(
      {
        user_id: userId,
        vocabulary_term_id: term.id,
        status: existing?.status ?? "new",
        mastery_level:
          existing?.mastery_level ??
          statusToDefaultMasteryLevel(existing?.status ?? "new"),
        custom_translation: nextCustomTranslation,
        custom_note: cleanNote,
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
        translation: resolveEffectiveTranslation(uv, term),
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
      translation: resolveEffectiveTranslation(row, term),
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
