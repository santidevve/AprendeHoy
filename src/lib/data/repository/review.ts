/* Due review cards and SM-2 review submission */

import crypto from "node:crypto";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type {
  ReviewLogRow,
  UserVocabularyRow,
  VocabularyTermRow,
} from "@/types/database";
import type {
  DueReviewCard,
  SubmitReviewInput,
  SubmitReviewResult,
} from "@/types/domain";
import {
  getDemoStore,
} from "../demoStore";
import {
  getLanguages,
  getUserStudyDayString,
  incrementDailyStudyLogDemo,
  incrementDailyStudyLogSupabase,
  recomputeAndPersistStreakDemo,
  recomputeAndPersistStreakSupabase,
  unwrapRelation,
} from "./shared";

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
  const todayIso = await getUserStudyDayString(userId);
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
