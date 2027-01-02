import type {
  AudioStatus,
  CefrLevel,
  DailyStudyLogRow,
  LanguageRow,
  ProfileRow,
  ReviewLogRow,
  Sm2Quality,
  StoredAudioTimings,
  TextRow,
  TextSource,
  ThemeMode,
  UserVocabularyRow,
  VocabStatus,
  VocabularySource,
  VocabularyTermRow,
} from "./database";

export {
  AUDIO_STATUSES,
  CEFR_LEVELS,
  TEXT_SOURCES,
  THEME_MODES,
  VOCAB_STATUSES,
  VOCABULARY_SOURCES,
} from "./database";

export type {
  AudioStatus,
  CefrLevel,
  Sm2Quality,
  TextSource,
  ThemeMode,
  VocabStatus,
  VocabularySource,
} from "./database";

export const STATS_RANGES = ["7d", "30d", "90d"] as const;
export type StatsRange = (typeof STATS_RANGES)[number];

export const RATE_LIMIT_BUCKETS = [
  "translation_lookups",
  "url_imports",
  "tts_syntheses",
  "live_teacher_sessions",
] as const;
export type RateLimitBucket = (typeof RATE_LIMIT_BUCKETS)[number];

export interface AppUser {
  id: string;
  email: string;
  name: string;
  isDemo: boolean;
}

export type ShellUser = AppUser;

export interface ActiveLanguageContext {
  id: number;
  userLanguageId: string;
  languageId: number;
  code: string;
  name: string;
  nativeName: string;
  isRtl: boolean;
  defaultTtsVoice: string;
  level: CefrLevel;
  readingLevelMin: CefrLevel | null;
  readingLevelMax: CefrLevel | null;
  dailyGoalMinutes: number;
  streakDays: number;
}

export type ShellActiveLanguage = ActiveLanguageContext;

export interface ProfileAndActiveLanguage {
  profile: ProfileRow;
  activeLanguage: ActiveLanguageContext;
  languages: LanguageRow[];
}

export interface ShellInitialData {
  user: AppUser;
  profile: ProfileRow;
  activeLanguage: ActiveLanguageContext;
  dueCount: number;
  streakDays: number;
  theme: ThemeMode;
  isDemoMode: boolean;
}

/**
 * Lectura de lista sin `body`: los conteos de palabras vienen de `text_terms`
 * y el cuerpo completo se carga solo en el lector (getTextById).
 */
export type TextListItem = Omit<TextWithStats, "body"> & { body?: string };

export interface TextWithStats extends TextRow {
  languageCode: string;
  languageName: string;
  isRtl: boolean;
  estimatedMinutes: number;
  knownPercentage: number;
  knownWordsCount: number;
  learningWordsCount: number;
  uniqueWordsCount: number;
}

export interface UserVocabularyWithTerm extends UserVocabularyRow {
  term: VocabularyTermRow;
}

export interface VocabMapEntry {
  userVocabularyId: string;
  vocabularyTermId: string;
  normalizedTerm: string;
  displayTerm: string;
  status: VocabStatus;
  masteryLevel?: 1 | 2 | 3 | 4 | 5;
  customTranslation?: string | null;
  customNote: string | null;
  translation: string;
  phonetic: string | null;
  partOfSpeech: string | null;
  explanation: string | null;
  example: string | null;
  source: VocabularySource;
  easeFactor?: number;
  intervalDays?: number;
  repetitions?: number;
}

export interface DueReviewCard {
  userVocabularyId: string;
  vocabularyTermId: string;
  languageId: number;
  languageCode: string;
  isRtl: boolean;
  displayTerm: string;
  normalizedTerm: string;
  phonetic: string | null;
  partOfSpeech: string | null;
  translation: string;
  explanation: string | null;
  example: string | null;
  customNote: string | null;
  status: VocabStatus;
  masteryLevel?: 1 | 2 | 3 | 4 | 5;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: string;
}

export interface DailyMinutePoint {
  date: string; // YYYY-MM-DD
  label: string;
  minutes: number;
  readingMinutes: number;
  reviewMinutes: number;
  metGoal: boolean;
}

export interface CumulativeWordPoint {
  date: string; // YYYY-MM-DD
  label: string;
  totalKnown: number;
}

export interface LearningWordItem {
  userVocabularyId: string;
  displayTerm: string;
  translation: string;
  nextReviewAt: string;
  repetitions: number;
}

export interface DashboardStats {
  range: StatsRange;
  knownTotal: number;
  knownDeltaInRange: number;
  learningTotal: number;
  dueTodayCount: number;
  estimatedReviewMinutes: number;
  retentionRate: number | null; // 0..100 integer or null when 0 reviews
  reviewsInRange: number;
  todayMinutes: number;
  dailyGoalMinutes: number;
  averageDailyMinutes: number;
  streakDays: number;
  dailyMinutesSeries: DailyMinutePoint[];
  cumulativeWordsSeries: CumulativeWordPoint[];
  learningNow: LearningWordItem[];
}

export interface DashboardRawData {
  range: StatsRange;
  todayIso: string; // YYYY-MM-DD UTC
  dailyGoalMinutes: number;
  dailyLogs: DailyStudyLogRow[];
  userVocabulary: UserVocabularyWithTerm[];
  reviewLogs: ReviewLogRow[];
  recentText: TextListItem | null;
  streakDays: number;
}

export interface ExportVocabRow {
  term: string;
  translation: string;
  phonetic: string | null;
  partOfSpeech: string | null;
  explanation: string | null;
  example: string | null;
  customNote: string | null;
  status: VocabStatus;
  languageCode: string;
  repetitions: number;
  intervalDays: number;
  nextReviewAt: string;
}

/* ---------- Repository DTOs ---------- */

export interface UpdateSettingsInput {
  name?: string;
  nativeLanguageCode?: string;
  targetLanguageCode?: string;
  level?: CefrLevel;
  readingLevelMin?: CefrLevel | null;
  readingLevelMax?: CefrLevel | null;
  dailyGoalMinutes?: number;
  preferredTtsVoice?: string;
  theme?: ThemeMode;
  timezone?: string;
}

export interface ListTextsFilter {
  languageId?: number;
  level?: CefrLevel;
  source?: TextSource;
  q?: string;
}

export interface SuggestedReadingItem {
  id: string;
  languageId: number;
  languageCode: string;
  languageName: string;
  isRtl: boolean;
  sourceUrl: string;
  sourceDomain: string;
  title: string;
  excerpt: string;
  estimatedLevel: CefrLevel;
  wordCount: number;
  estimatedMinutes: number;
  topics: string[];
  keywords: string[];
  krashenScore: number;
  affinityScore: number;
  overallScore: number;
  knownWordRatio: number;
  krashenBand: "ideal_i_plus_1" | "comfort" | "stretch" | "too_easy" | "too_hard";
  reasonEs: string;
  status: "suggested" | "imported" | "dismissed";
  userRating: -1 | 1 | null;
  importedTextId: string | null;
  createdAt: string;
}

export interface AffectiveTasteSummary {
  likedCount: number;
  dislikedCount: number;
  topLikedTopics: string[];
  topDislikedTopics: string[];
}

export interface CreateTextInput {
  languageId: number;
  title: string;
  body: string;
  level: CefrLevel;
  source: TextSource;
  sourceUrl?: string | null;
  wordCount?: number;
  isSuggested?: boolean;
  topics?: string[];
}

export interface UpdateTextInput {
  title?: string;
  level?: CefrLevel;
  lastReadProgress?: number;
  lastReadAt?: string | null;
  audioStatus?: AudioStatus;
  audioPath?: string | null;
  audioDurationSeconds?: number | null;
  audioTimings?: StoredAudioTimings | null;
  isSuggested?: boolean;
  topics?: string[];
  userRating?: -1 | 1 | null;
}

export interface ExternalTermPayload {
  phonetic: string | null;
  partOfSpeech: string | null;
  translation: string;
  explanation: string | null;
  example: string | null;
  source: VocabularySource;
}

export interface LookupOrCacheTermInput {
  userId: string;
  languageId: number;
  normalizedTerm: string;
  displayTerm: string;
  targetLangCode: string;
  onCacheMiss?: () => Promise<ExternalTermPayload | null>;
}

export interface LookupOrCacheTermResult {
  term: VocabularyTermRow;
  userVocabulary: UserVocabularyRow | null;
  cacheHit: boolean;
}

export interface UpsertVocabStatusInput {
  vocabularyTermId?: string;
  term?: string;
  normalizedTerm?: string;
  languageId?: number;
  targetLangCode?: string;
  translation?: string;
  status: VocabStatus;
  masteryLevel?: 1 | 2 | 3 | 4 | 5;
}

export interface UpdateVocabNoteInput {
  vocabularyTermId: string;
  customNote: string;
  manualTranslation?: string;
}

export interface RecordHeartbeatInput {
  seconds: number;
  progress?: number;
}

export interface RecordHeartbeatResult {
  recordedSeconds: number;
  totalTodaySeconds: number;
  progress: number;
  streakDays: number;
}

export interface SubmitReviewInput {
  quality: Sm2Quality;
  elapsedSeconds: number;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: string;
  isCorrect: boolean;
  newStatus?: VocabStatus;
  masteryLevel?: 1 | 2 | 3 | 4 | 5;
}

export interface SubmitReviewResult {
  card: UserVocabularyRow;
  reviewLog: ReviewLogRow;
  remainingDue: number;
  streakDays: number;
}

export interface ConsumeQuotaResult {
  allowed: boolean;
  bucket: RateLimitBucket;
  used: number;
  limit: number;
  remaining: number;
  usageDate: string; // YYYY-MM-DD UTC
}
