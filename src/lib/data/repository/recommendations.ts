/* Suggested readings (Krashen i+1 crawler) & Affective Taste Profile repository */

import crypto from "node:crypto";
import {
  buildAffectiveTasteProfile,
  classifyArticleTopics,
  evaluateReadingForLearner,
  isLevelInRange,
  normalizeReadingRange,
  type AffectiveTasteProfile,
  type RatedReadingSignal,
  type ReadingLevelRange,
} from "@/lib/krashen";
import { CEFR_LEVELS } from "@/types/database";
import { crawlRecommendedReadings } from "@/lib/readingCrawler";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type {
  CefrLevel,
  LanguageRow,
  SuggestedReadingRow,
  TextRow,
  VocabStatus,
} from "@/types/database";
import type {
  AffectiveTasteSummary,
  SuggestedReadingItem,
} from "@/types/domain";
import { getDemoStore } from "../demoStore";
import { getProfileAndActiveLanguage } from "./profile";
import { getLanguages } from "./shared";
import { createText } from "./texts";
import { getVocabularyMapForLanguage } from "./vocabulary";

function toSuggestedItem(
  row: SuggestedReadingRow,
  langMap: Map<number, LanguageRow>
): SuggestedReadingItem {
  const lang = langMap.get(row.language_id);
  return {
    id: row.id,
    languageId: row.language_id,
    languageCode: lang?.code ?? "en",
    languageName: lang?.name ?? "Inglés",
    isRtl: lang?.is_rtl ?? false,
    sourceUrl: row.source_url,
    sourceDomain: row.source_domain,
    title: row.title,
    excerpt: row.excerpt,
    estimatedLevel: row.estimated_level,
    wordCount: row.word_count,
    estimatedMinutes: Math.max(1, Math.ceil((row.word_count || 180) / 180)),
    topics: Array.isArray(row.topics) ? row.topics : [],
    keywords: Array.isArray(row.keywords) ? row.keywords : [],
    krashenScore: row.krashen_score,
    affinityScore: row.affinity_score,
    overallScore: row.overall_score,
    knownWordRatio: row.known_word_ratio,
    krashenBand: row.krashen_band,
    reasonEs: row.reason_es,
    status: row.status,
    userRating: row.user_rating,
    importedTextId: row.imported_text_id,
    createdAt: row.created_at,
  };
}

function summarizeTaste(profile: AffectiveTasteProfile): AffectiveTasteSummary {
  return {
    likedCount: profile.likedCount,
    dislikedCount: profile.dislikedCount,
    topLikedTopics: profile.topLikedTopics,
    topDislikedTopics: profile.topDislikedTopics,
  };
}

/**
 * Builds the learner's Affective Taste Profile from rated texts AND rated suggestions
 * for a given language.
 */
export async function getUserAffectiveTasteProfile(
  userId: string,
  languageId: number,
  languageCode: string
): Promise<AffectiveTasteProfile> {
  const signals: RatedReadingSignal[] = [];

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    for (const t of store.texts) {
      if (t.user_id !== userId || t.language_id !== languageId) continue;
      if (t.user_rating !== 1 && t.user_rating !== -1) continue;
      const topics =
        Array.isArray(t.topics) && t.topics.length > 0
          ? t.topics
          : classifyArticleTopics(t.title, t.body, languageCode).topics;
      signals.push({
        rating: t.user_rating,
        topics,
        title: t.title,
      });
    }
    for (const s of store.suggestedReadings) {
      if (s.user_id !== userId || s.language_id !== languageId) continue;
      if (s.user_rating !== 1 && s.user_rating !== -1) continue;
      signals.push({
        rating: s.user_rating,
        topics: s.topics,
        keywords: s.keywords,
        title: s.title,
      });
    }
    return buildAffectiveTasteProfile(signals, languageCode);
  }

  const supabase = await createClient();
  const [ratedTextsRes, ratedSuggestionsRes] = await Promise.all([
    supabase
      .from("texts")
      .select("title, body, topics, user_rating")
      .eq("user_id", userId)
      .eq("language_id", languageId)
      .not("user_rating", "is", null),
    supabase
      .from("suggested_readings")
      .select("title, topics, keywords, user_rating")
      .eq("user_id", userId)
      .eq("language_id", languageId)
      .not("user_rating", "is", null),
  ]);

  for (const row of (ratedTextsRes.data ?? []) as Array<{
    title: string;
    body: string;
    topics?: string[] | null;
    user_rating: -1 | 1;
  }>) {
    if (row.user_rating !== 1 && row.user_rating !== -1) continue;
    const topics =
      Array.isArray(row.topics) && row.topics.length > 0
        ? row.topics
        : classifyArticleTopics(row.title, row.body, languageCode).topics;
    signals.push({
      rating: row.user_rating,
      topics,
      title: row.title,
    });
  }

  for (const row of (ratedSuggestionsRes.data ?? []) as Array<{
    title: string;
    topics?: string[] | null;
    keywords?: string[] | null;
    user_rating: -1 | 1;
  }>) {
    if (row.user_rating !== 1 && row.user_rating !== -1) continue;
    signals.push({
      rating: row.user_rating,
      topics: Array.isArray(row.topics) ? row.topics : [],
      keywords: Array.isArray(row.keywords) ? row.keywords : [],
      title: row.title,
    });
  }

  return buildAffectiveTasteProfile(signals, languageCode);
}

/**
 * Lists active suggested readings for the user's target language along with
 * their Affective Taste Summary.
 */
export async function listSuggestedReadings(
  userId: string,
  languageId: number,
  languageCode: string,
  limit = 12,
  readingRange?: ReadingLevelRange | null
): Promise<{
  suggestions: SuggestedReadingItem[];
  tasteSummary: AffectiveTasteSummary;
}> {
  const [languages, tasteProfile] = await Promise.all([
    getLanguages(),
    getUserAffectiveTasteProfile(userId, languageId, languageCode),
  ]);
  const langMap = new Map(languages.map((l) => [l.id, l]));
  const allowedLevels = readingRange
    ? CEFR_LEVELS.filter((lvl) => isLevelInRange(lvl, readingRange))
    : null;

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const rows = store.suggestedReadings
      .filter(
        (r) =>
          r.user_id === userId &&
          r.language_id === languageId &&
          r.status === "suggested" &&
          (!readingRange || isLevelInRange(r.estimated_level, readingRange))
      )
      .sort((a, b) => b.overall_score - a.overall_score)
      .slice(0, limit);

    return {
      suggestions: rows.map((r) => toSuggestedItem(r, langMap)),
      tasteSummary: summarizeTaste(tasteProfile),
    };
  }

  const supabase = await createClient();
  let query = supabase
    .from("suggested_readings")
    .select("*")
    .eq("user_id", userId)
    .eq("language_id", languageId)
    .eq("status", "suggested");

  if (allowedLevels && allowedLevels.length > 0) {
    query = query.in("estimated_level", allowedLevels);
  }

  const { data, error } = await query
    .order("overall_score", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    // Graceful fallback if migration wasn't applied yet in another environment
    return {
      suggestions: [],
      tasteSummary: summarizeTaste(tasteProfile),
    };
  }

  const rows = (data ?? []) as SuggestedReadingRow[];
  return {
    suggestions: rows.map((r) => toSuggestedItem(r, langMap)),
    tasteSummary: summarizeTaste(tasteProfile),
  };
}

/**
 * Re-scores existing suggested readings when the learner likes/dislikes any text
 * or changes their level / reading range, so recommendations immediately reflect
 * their preferences.
 */
export async function rescoreSuggestedReadings(
  userId: string,
  languageId: number,
  languageCode: string,
  userLevel: CefrLevel,
  preferredRange?: ReadingLevelRange | null
): Promise<void> {
  const [vocabMap, tasteProfile] = await Promise.all([
    getVocabularyMapForLanguage(userId, languageId),
    getUserAffectiveTasteProfile(userId, languageId, languageCode),
  ]);
  const knownWords = new Map<string, VocabStatus>(
    Object.entries(vocabMap).map(([term, entry]) => [term, entry.status])
  );

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    for (const row of store.suggestedReadings) {
      if (
        row.user_id !== userId ||
        row.language_id !== languageId ||
        row.status !== "suggested"
      ) {
        continue;
      }
      const ev = evaluateReadingForLearner({
        title: row.title,
        body: row.body,
        languageCode,
        userLevel,
        knownWords,
        tasteProfile,
        preferredRange,
        sourceHint: { declaredLevel: row.estimated_level },
      });
      row.krashen_score = ev.krashenScore;
      row.affinity_score = ev.affinityScore;
      row.overall_score = ev.overallScore;
      row.known_word_ratio = ev.knownWordRatio;
      row.krashen_band = ev.krashenBand;
      row.reason_es = ev.reasonEs;
      row.updated_at = new Date().toISOString();
    }
    return;
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("suggested_readings")
    .select("*")
    .eq("user_id", userId)
    .eq("language_id", languageId)
    .eq("status", "suggested")
    .limit(24);

  const rows = (data ?? []) as SuggestedReadingRow[];
  await Promise.all(
    rows.map(async (row) => {
      const ev = evaluateReadingForLearner({
        title: row.title,
        body: row.body,
        languageCode,
        userLevel,
        knownWords,
        tasteProfile,
        preferredRange,
        sourceHint: { declaredLevel: row.estimated_level },
      });
      await supabase
        .from("suggested_readings")
        .update({
          krashen_score: ev.krashenScore,
          affinity_score: ev.affinityScore,
          overall_score: ev.overallScore,
          known_word_ratio: ev.knownWordRatio,
          krashen_band: ev.krashenBand,
          reason_es: ev.reasonEs,
        })
        .eq("id", row.id)
        .eq("user_id", userId);
    })
  );
}

/**
 * Runs the Krashen i+1 URL crawler for the learner's active language, persists
 * the top candidates into `suggested_readings`, and returns the updated list.
 */
export async function crawlAndStoreSuggestedReadings(
  userId: string,
  options?: {
    preferredTopic?: string | null;
    customSeedUrl?: string | null;
    maxResults?: number;
  }
): Promise<{
  suggestions: SuggestedReadingItem[];
  tasteSummary: AffectiveTasteSummary;
  newlyAddedCount: number;
  crawledLive: boolean;
}> {
  const { activeLanguage, languages } = await getProfileAndActiveLanguage(userId);
  const langMap = new Map(languages.map((l) => [l.id, l]));

  const [vocabMap, tasteProfile] = await Promise.all([
    getVocabularyMapForLanguage(userId, activeLanguage.languageId),
    getUserAffectiveTasteProfile(
      userId,
      activeLanguage.languageId,
      activeLanguage.code
    ),
  ]);

  const knownWords = new Map<string, VocabStatus>(
    Object.entries(vocabMap).map(([term, entry]) => [term, entry.status])
  );

  // Collect URLs already imported or dismissed so we don't repeat them
  const existingUrls = new Set<string>();
  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    for (const t of store.texts) {
      if (t.user_id === userId && t.source_url) existingUrls.add(t.source_url);
    }
    for (const s of store.suggestedReadings) {
      if (s.user_id === userId && s.status !== "suggested") {
        existingUrls.add(s.source_url);
      }
    }
  } else {
    const supabase = await createClient();
    const [textsRes, suggRes] = await Promise.all([
      supabase
        .from("texts")
        .select("source_url")
        .eq("user_id", userId)
        .not("source_url", "is", null),
      supabase
        .from("suggested_readings")
        .select("source_url, status")
        .eq("user_id", userId),
    ]);
    for (const row of (textsRes.data ?? []) as Array<{ source_url: string | null }>) {
      if (row.source_url) existingUrls.add(row.source_url);
    }
    for (const row of (suggRes.data ?? []) as Array<{
      source_url: string;
      status: string;
    }>) {
      if (row.status !== "suggested") existingUrls.add(row.source_url);
    }
  }

  const preferredRange = normalizeReadingRange(
    activeLanguage.readingLevelMin,
    activeLanguage.readingLevelMax
  );

  const { candidates, crawledLive } = await crawlRecommendedReadings({
    languageCode: activeLanguage.code,
    userLevel: activeLanguage.level,
    readingLevelMin: preferredRange?.min ?? null,
    readingLevelMax: preferredRange?.max ?? null,
    knownWords,
    tasteProfile,
    existingUrls,
    preferredTopic: options?.preferredTopic ?? null,
    customSeedUrl: options?.customSeedUrl ?? null,
    maxResults: options?.maxResults ?? 6,
  });

  const nowIso = new Date().toISOString();
  let newlyAddedCount = 0;

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    for (const c of candidates) {
      const existing = store.suggestedReadings.find(
        (r) =>
          r.user_id === userId &&
          r.source_url.toLowerCase() === c.sourceUrl.toLowerCase()
      );
      if (existing) {
        existing.title = c.title;
        existing.excerpt = c.excerpt;
        existing.body = c.body;
        existing.estimated_level = c.evaluation.estimatedLevel;
        existing.word_count = c.evaluation.wordCount;
        existing.topics = c.evaluation.topics;
        existing.keywords = c.evaluation.keywords;
        existing.krashen_score = c.evaluation.krashenScore;
        existing.affinity_score = c.evaluation.affinityScore;
        existing.overall_score = c.evaluation.overallScore;
        existing.known_word_ratio = c.evaluation.knownWordRatio;
        existing.krashen_band = c.evaluation.krashenBand;
        existing.reason_es = c.evaluation.reasonEs;
        existing.updated_at = nowIso;
      } else {
        store.suggestedReadings.unshift({
          id: crypto.randomUUID(),
          user_id: userId,
          language_id: activeLanguage.languageId,
          source_url: c.sourceUrl,
          source_domain: c.sourceDomain,
          title: c.title,
          excerpt: c.excerpt,
          body: c.body,
          estimated_level: c.evaluation.estimatedLevel,
          word_count: c.evaluation.wordCount,
          topics: c.evaluation.topics,
          keywords: c.evaluation.keywords,
          krashen_score: c.evaluation.krashenScore,
          affinity_score: c.evaluation.affinityScore,
          overall_score: c.evaluation.overallScore,
          known_word_ratio: c.evaluation.knownWordRatio,
          krashen_band: c.evaluation.krashenBand,
          reason_es: c.evaluation.reasonEs,
          status: "suggested",
          user_rating: null,
          imported_text_id: null,
          created_at: nowIso,
          updated_at: nowIso,
        });
        newlyAddedCount += 1;
      }
    }
  } else if (candidates.length > 0) {
    const supabase = await createClient();
    const upsertRows = candidates.map((c) => ({
      user_id: userId,
      language_id: activeLanguage.languageId,
      source_url: c.sourceUrl,
      source_domain: c.sourceDomain,
      title: c.title,
      excerpt: c.excerpt,
      body: c.body,
      estimated_level: c.evaluation.estimatedLevel,
      word_count: c.evaluation.wordCount,
      topics: c.evaluation.topics,
      keywords: c.evaluation.keywords,
      krashen_score: c.evaluation.krashenScore,
      affinity_score: c.evaluation.affinityScore,
      overall_score: c.evaluation.overallScore,
      known_word_ratio: c.evaluation.knownWordRatio,
      krashen_band: c.evaluation.krashenBand,
      reason_es: c.evaluation.reasonEs,
      status: "suggested" as const,
    }));

    const { data: upserted, error: upsertError } = await supabase
      .from("suggested_readings")
      .upsert(upsertRows, { onConflict: "user_id,source_url" })
      .select("id");
    if (upsertError) {
      throw new Error(
        `No se pudieron guardar las lecturas sugeridas: ${upsertError.message}`
      );
    }
    newlyAddedCount = upserted?.length ?? candidates.length;
  }

  let listed = await listSuggestedReadings(
    userId,
    activeLanguage.languageId,
    activeLanguage.code,
    12,
    preferredRange
  );

  // If even after crawling there are 0 exact matches for an extreme range (e.g. Solo C2),
  // surface the closest available suggestions instead of showing an empty state.
  if (listed.suggestions.length === 0 && preferredRange && candidates.length > 0) {
    listed = await listSuggestedReadings(
      userId,
      activeLanguage.languageId,
      activeLanguage.code,
      12,
      null
    );
  }

  const effectiveAddedCount =
    listed.suggestions.length > 0
      ? Math.min(newlyAddedCount, listed.suggestions.length)
      : 0;

  // Ensure language map used is consistent
  void langMap;

  return {
    suggestions: listed.suggestions,
    tasteSummary: listed.tasteSummary,
    newlyAddedCount: effectiveAddedCount,
    crawledLive,
  };
}

/**
 * Imports a suggested reading into the learner's library (`public.texts`) with
 * `is_suggested = true`, so it stays visibly marked as "Lectura sugerida".
 */
export async function importSuggestedReadingToLibrary(
  userId: string,
  suggestionId: string
): Promise<{ text: TextRow; suggestionId: string } | null> {
  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const sugg = store.suggestedReadings.find(
      (r) => r.id === suggestionId && r.user_id === userId
    );
    if (!sugg) return null;

    // If already imported, return existing text
    if (sugg.imported_text_id) {
      const existingText = store.texts.find(
        (t) => t.id === sugg.imported_text_id && t.user_id === userId
      );
      if (existingText) {
        return { text: { ...existingText }, suggestionId };
      }
    }

    const created = await createText(userId, {
      languageId: sugg.language_id,
      title: sugg.title,
      body: sugg.body,
      level: sugg.estimated_level,
      source: "url",
      sourceUrl: sugg.source_url,
      wordCount: sugg.word_count,
      isSuggested: true,
      topics: sugg.topics,
    });

    sugg.status = "imported";
    sugg.imported_text_id = created.id;
    sugg.updated_at = new Date().toISOString();

    return { text: created, suggestionId };
  }

  const supabase = await createClient();
  const { data } = await supabase
    .from("suggested_readings")
    .select("*")
    .eq("id", suggestionId)
    .eq("user_id", userId)
    .maybeSingle();

  const sugg = data as SuggestedReadingRow | null;
  if (!sugg) return null;

  if (sugg.imported_text_id) {
    const { data: existingText } = await supabase
      .from("texts")
      .select("*")
      .eq("id", sugg.imported_text_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (existingText) {
      return { text: existingText as TextRow, suggestionId };
    }
  }

  const created = await createText(userId, {
    languageId: sugg.language_id,
    title: sugg.title,
    body: sugg.body,
    level: sugg.estimated_level,
    source: "url",
    sourceUrl: sugg.source_url,
    wordCount: sugg.word_count,
    isSuggested: true,
    topics: sugg.topics,
  });

  await supabase
    .from("suggested_readings")
    .update({
      status: "imported",
      imported_text_id: created.id,
    })
    .eq("id", suggestionId)
    .eq("user_id", userId);

  return { text: created, suggestionId };
}

/**
 * Records affective feedback (like/dislike/dismiss) on a suggested reading and
 * immediately re-ranks remaining suggestions based on the updated taste profile.
 */
export async function rateOrDismissSuggestedReading(
  userId: string,
  suggestionId: string,
  input: { rating?: -1 | 1 | null; dismiss?: boolean }
): Promise<{
  suggestions: SuggestedReadingItem[];
  tasteSummary: AffectiveTasteSummary;
} | null> {
  const { activeLanguage } = await getProfileAndActiveLanguage(userId);
  const nowIso = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const sugg = store.suggestedReadings.find(
      (r) => r.id === suggestionId && r.user_id === userId
    );
    if (!sugg) return null;

    if (input.rating !== undefined) {
      sugg.user_rating = input.rating;
    }
    if (input.dismiss || input.rating === -1) {
      sugg.status = "dismissed";
    }
    sugg.updated_at = nowIso;
  } else {
    const supabase = await createClient();
    const patch: Partial<SuggestedReadingRow> = {};
    if (input.rating !== undefined) patch.user_rating = input.rating;
    if (input.dismiss || input.rating === -1) patch.status = "dismissed";

    const { data, error } = await supabase
      .from("suggested_readings")
      .update(patch)
      .eq("id", suggestionId)
      .eq("user_id", userId)
      .select("id")
      .maybeSingle();

    if (error || !data) return null;
  }

  const preferredRange = normalizeReadingRange(
    activeLanguage.readingLevelMin,
    activeLanguage.readingLevelMax
  );

  await rescoreSuggestedReadings(
    userId,
    activeLanguage.languageId,
    activeLanguage.code,
    activeLanguage.level,
    preferredRange
  );

  return listSuggestedReadings(
    userId,
    activeLanguage.languageId,
    activeLanguage.code,
    12,
    preferredRange
  );
}
