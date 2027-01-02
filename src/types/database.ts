export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];

export const TEXT_SOURCES = ["url", "file", "manual"] as const;
export type TextSource = (typeof TEXT_SOURCES)[number];

export const AUDIO_STATUSES = ["none", "generating", "ready", "failed"] as const;
export type AudioStatus = (typeof AUDIO_STATUSES)[number];

export const VOCAB_STATUSES = ["new", "learning", "known"] as const;
export type VocabStatus = (typeof VOCAB_STATUSES)[number];

export const VOCABULARY_SOURCES = ["mymemory", "freedict", "manual"] as const;
export type VocabularySource = (typeof VOCABULARY_SOURCES)[number];

export const THEME_MODES = ["light", "dark"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export type Sm2Quality = 1 | 2 | 3 | 4;

/** 1. public.profiles */
export interface ProfileRow {
  id: string;
  name: string;
  native_language_code: string;
  preferred_tts_voice: string;
  theme: ThemeMode;
  timezone: string;
  created_at: string;
  updated_at: string;
}

/** 2. public.languages */
export interface LanguageRow {
  id: number;
  code: string;
  name: string;
  native_name: string;
  is_rtl: boolean;
  default_tts_voice: string;
  created_at?: string;
}

/** 3. public.user_languages */
export interface UserLanguageRow {
  id: string;
  user_id: string;
  language_id: number;
  level: CefrLevel;
  reading_level_min?: CefrLevel | null;
  reading_level_max?: CefrLevel | null;
  daily_goal_minutes: number;
  streak_days: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** Serialized sentence & word audio timings stored on texts.audio_timings */
export interface StoredAudioTimings {
  timings: Array<{
    index: number;
    text: string;
    startMs: number;
    endMs: number;
  }>;
  timingsSource: "exact" | "estimated";
  wordTimings?: Array<{
    index: number;
    text: string;
    startMs: number;
    endMs: number;
  }>;
  wordTimingsSource?: "exact" | "estimated";
}

/** 4. public.texts */
export interface TextRow {
  id: string;
  user_id: string;
  language_id: number;
  title: string;
  body: string;
  level: CefrLevel;
  source: TextSource;
  source_url: string | null;
  word_count: number;
  audio_path: string | null;
  audio_status: AudioStatus;
  audio_duration_seconds: number | null;
  audio_timings?: StoredAudioTimings | null;
  is_suggested?: boolean;
  topics?: string[];
  user_rating?: -1 | 1 | null;
  rated_at?: string | null;
  last_read_progress: number;
  last_read_at: string | null;
  created_at: string;
  updated_at: string;
}

export type SuggestedReadingStatus = "suggested" | "imported" | "dismissed";

export type KrashenBandType =
  | "ideal_i_plus_1"
  | "comfort"
  | "stretch"
  | "too_easy"
  | "too_hard";

/** 4b. public.suggested_readings */
export interface SuggestedReadingRow {
  id: string;
  user_id: string;
  language_id: number;
  source_url: string;
  source_domain: string;
  title: string;
  excerpt: string;
  body: string;
  estimated_level: CefrLevel;
  word_count: number;
  topics: string[];
  keywords: string[];
  krashen_score: number;
  affinity_score: number;
  overall_score: number;
  known_word_ratio: number;
  krashen_band: KrashenBandType;
  reason_es: string;
  status: SuggestedReadingStatus;
  user_rating: -1 | 1 | null;
  imported_text_id: string | null;
  created_at: string;
  updated_at: string;
}

/** 5. public.vocabulary_terms */
export interface VocabularyTermRow {
  id: string;
  language_id: number;
  normalized_term: string;
  display_term: string;
  target_lang_code: string;
  phonetic: string | null;
  part_of_speech: string | null;
  cached_translation: string;
  cached_explanation: string | null;
  cached_example: string | null;
  source: VocabularySource;
  created_at: string;
  updated_at: string;
}

/** 6. public.user_vocabulary */
export interface UserVocabularyRow {
  id: string;
  user_id: string;
  vocabulary_term_id: string;
  status: VocabStatus;
  mastery_level?: number | null;
  custom_translation?: string | null;
  custom_note: string | null;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  next_review_at: string;
  learned_at: string | null;
  created_at: string;
  updated_at: string;
}

/** 7. public.daily_study_logs */
export interface DailyStudyLogRow {
  id: string;
  user_id: string;
  language_id: number;
  studied_on: string; // YYYY-MM-DD (día local del estudiante)
  reading_seconds: number;
  review_seconds: number;
  words_marked_known: number;
  words_marked_learning: number;
  reviews_completed: number;
  reviews_correct: number;
  created_at: string;
  updated_at: string;
}

/** 8. public.review_logs */
export interface ReviewLogRow {
  id: string;
  user_id: string;
  user_vocabulary_id: string;
  quality: Sm2Quality;
  previous_interval_days: number;
  new_interval_days: number;
  reviewed_at: string;
  created_at?: string;
}

/** 9. public.api_usage_logs */
export interface ApiUsageLogRow {
  id: string;
  user_id: string;
  usage_date: string; // YYYY-MM-DD (día local del estudiante)
  translation_lookups: number;
  url_imports: number;
  tts_syntheses: number;
  live_teacher_sessions: number;
  created_at: string;
  updated_at: string;
}

/** 9b. public.text_terms (términos normalizados por lectura) */
export interface TextTermRow {
  text_id: string;
  normalized_term: string;
}

/** Canonical PROJECT.md aliases */
export type Profile = ProfileRow;
export type Language = LanguageRow;
export type UserLanguage = UserLanguageRow;
export type TextRecord = TextRow;
export type VocabularyTerm = VocabularyTermRow;
export type UserVocabulary = UserVocabularyRow;
export type DailyStudyLog = DailyStudyLogRow;
export type ReviewLog = ReviewLogRow;
export type ApiUsageLog = ApiUsageLogRow;
