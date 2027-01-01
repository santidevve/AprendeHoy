import type {
  ApiUsageLogRow,
  DailyStudyLogRow,
  LanguageRow,
  ProfileRow,
  ReviewLogRow,
  Sm2Quality,
  SuggestedReadingRow,
  TextRow,
  UserLanguageRow,
  UserVocabularyRow,
  VocabularyTermRow,
} from "@/types/database";

export const DEMO_USER_ID = "00000000-0000-4000-8000-000000000001";
export const DEMO_USER_EMAIL = "demo@vocaverso.app";
export const DEMO_USER_NAME = "Estudiante Demo";

export const DEMO_TEXT_IDS = {
  englishDeepReading: "11111111-1111-4111-8111-000000000001",
  englishSpacedRepetition: "11111111-1111-4111-8111-000000000002",
  japaneseMorning: "11111111-1111-4111-8111-000000000003",
  arabicReading: "11111111-1111-4111-8111-000000000004",
  frenchMorning: "11111111-1111-4111-8111-000000000005",
  italianMorning: "11111111-1111-4111-8111-000000000006",
} as const;

export interface DemoStoreState {
  profile: ProfileRow;
  languages: LanguageRow[];
  userLanguages: UserLanguageRow[];
  texts: TextRow[];
  suggestedReadings: SuggestedReadingRow[];
  vocabularyTerms: VocabularyTermRow[];
  userVocabulary: UserVocabularyRow[];
  dailyStudyLogs: DailyStudyLogRow[];
  reviewLogs: ReviewLogRow[];
  audioBuffers: Map<string, Buffer>;
  apiUsageLogs: Map<string, ApiUsageLogRow>; // key: `${userId}:${usageDate}`
}

declare global {
  var __vocaversoDemoStore: DemoStoreState | undefined;
}

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

function makeDeterministicUuid(group: string, seq: number): string {
  const padded = String(seq).padStart(12, "0");
  return `${group.repeat(8)}-${group.repeat(4)}-4${group.repeat(3)}-8${group.repeat(3)}-${padded}`;
}

function utcDateOffset(now: Date, daysAgo: number): string {
  const date = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo)
  );
  return date.toISOString().slice(0, 10);
}

function daysAgoIso(now: Date, daysAgo: number): string {
  return new Date(now.getTime() - daysAgo * MS_PER_DAY).toISOString();
}

function hoursAgoIso(now: Date, hoursAgo: number): string {
  return new Date(now.getTime() - hoursAgo * MS_PER_HOUR).toISOString();
}

function daysFromNowIso(now: Date, daysAhead: number): string {
  return new Date(now.getTime() + daysAhead * MS_PER_DAY).toISOString();
}

function countWordsInternal(body: string, langCode: string): number {
  const trimmed = body.trim();
  if (!trimmed) return 0;

  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    try {
      const segmenter = new Intl.Segmenter(langCode, { granularity: "word" });
      let count = 0;
      for (const segment of segmenter.segment(trimmed)) {
        if (segment.isWordLike) {
          count += 1;
        }
      }
      if (count > 0) return count;
    } catch {
      // Fall through to Unicode regex fallback
    }
  }

  const matches = trimmed.match(/[\p{L}\p{N}]+/gu);
  return matches ? matches.length : 0;
}

function createInitialLanguages(createdAt: string): LanguageRow[] {
  return [
    {
      id: 1,
      code: "en",
      name: "Inglés",
      native_name: "English",
      is_rtl: false,
      default_tts_voice: "en-US-AriaNeural",
      created_at: createdAt,
    },
    {
      id: 2,
      code: "fr",
      name: "Francés",
      native_name: "Français",
      is_rtl: false,
      default_tts_voice: "fr-FR-YvetteNeural",
      created_at: createdAt,
    },
    {
      id: 3,
      code: "de",
      name: "Alemán",
      native_name: "Deutsch",
      is_rtl: false,
      default_tts_voice: "de-DE-KatjaNeural",
      created_at: createdAt,
    },
    {
      id: 4,
      code: "it",
      name: "Italiano",
      native_name: "Italiano",
      is_rtl: false,
      default_tts_voice: "it-IT-IsabellaNeural",
      created_at: createdAt,
    },
    {
      id: 5,
      code: "pt",
      name: "Portugués",
      native_name: "Português",
      is_rtl: false,
      default_tts_voice: "pt-BR-FranciscaNeural",
      created_at: createdAt,
    },
    {
      id: 6,
      code: "ja",
      name: "Japonés",
      native_name: "日本語",
      is_rtl: false,
      default_tts_voice: "ja-JP-NanamiNeural",
      created_at: createdAt,
    },
    {
      id: 7,
      code: "ar",
      name: "Árabe",
      native_name: "العربية",
      is_rtl: true,
      default_tts_voice: "ar-SA-ZariyahNeural",
      created_at: createdAt,
    },
    {
      id: 8,
      code: "es",
      name: "Español",
      native_name: "Español",
      is_rtl: false,
      default_tts_voice: "es-ES-ElviraNeural",
      created_at: createdAt,
    },
  ];
}

function createInitialDemoStore(): DemoStoreState {
  const now = new Date();
  const nowIso = now.toISOString();
  const createdNinetyDaysAgo = daysAgoIso(now, 90);

  const languages = createInitialLanguages(createdNinetyDaysAgo);

  const profile: ProfileRow = {
    id: DEMO_USER_ID,
    name: DEMO_USER_NAME,
    native_language_code: "es",
    preferred_tts_voice: "en-US-AriaNeural",
    theme: "light",
    timezone: "America/Caracas",
    created_at: createdNinetyDaysAgo,
    updated_at: nowIso,
  };

  const userLanguages: UserLanguageRow[] = [
    {
      id: "22222222-2222-4222-8222-000000000001",
      user_id: DEMO_USER_ID,
      language_id: 1,
      level: "B1",
      daily_goal_minutes: 20,
      streak_days: 7,
      is_active: true,
      created_at: createdNinetyDaysAgo,
      updated_at: nowIso,
    },
    {
      id: "22222222-2222-4222-8222-000000000006",
      user_id: DEMO_USER_ID,
      language_id: 6,
      level: "A2",
      daily_goal_minutes: 15,
      streak_days: 0,
      is_active: false,
      created_at: daysAgoIso(now, 30),
      updated_at: daysAgoIso(now, 2),
    },
    {
      id: "22222222-2222-4222-8222-000000000007",
      user_id: DEMO_USER_ID,
      language_id: 7,
      level: "A2",
      daily_goal_minutes: 15,
      streak_days: 0,
      is_active: false,
      created_at: daysAgoIso(now, 15),
      updated_at: daysAgoIso(now, 4),
    },
  ];

  const englishDeepReadingBody = [
    "Every weekday morning, Clara turns her quiet commute into a small ritual of deep reading. While the train glides past bustling neighborhoods and neon storefronts, she opens a single article instead of scrolling through endless feeds. The warm aroma of coffee from her thermos signals to her brain that it is time for calm focus.",
    "At first, reading in a second language felt slow and demanding. Unfamiliar expressions interrupted the cadence of every paragraph, and she had to pause frequently to verify meaning. Over time, however, gentle daily immersion transformed that friction into a rewarding habit.",
    "By listening to natural narration while following each line, Clara noticed her comprehension grow week by week. Words that once seemed distant gradually gained clarity inside real sentences. Today she reads with steady confidence, moving closer to fluent understanding one quiet page at a time.",
  ].join("\n\n");

  const englishSpacedRepetitionBody = [
    "Human memory is not a static archive; it is a living network that adapts to what we revisit. When you encounter a useful word inside a story, a fragile connection forms across a synapse in your brain. Without timely review, that trace fades quickly within a few days.",
    "Spaced repetition works by scheduling active recall right before forgetting occurs. Each successful effort strengthens long-term retention far more effectively than passive rereading. Instead of cramming lists for an hour, a calm ten-minute daily habit protects your focus and keeps mental fatigue low.",
    "When paired with authentic reading, spaced flashcards accelerate comprehension and bring lasting clarity to subtle phrases. Gradually, effortful translation disappears and fluent recognition takes its place.",
  ].join("\n\n");

  const japaneseMorningBody = [
    "東京の朝はとても静かです。公園の近くにある小さな喫茶店で、温かいコーヒーを飲みながら本を読みます。",
    "毎朝二十分だけ読書を続けると、新しい言葉が自然に頭に残ります。わからない単語を見つけたら、すぐに意味を調べてメモを書きます。",
    "短い物語でも毎日読むことで、日本語のリズムに少しずつ慣れていきます。",
  ].join("\n\n");

  const arabicReadingBody = [
    "القراءة اليومية تفتح أبواب المعرفة وتساعد المتعلم على اكتساب مفردات جديدة بطريقة طبيعية وممتعة.",
    "عندما نقرأ مقالات قصيرة كل صباح، يصبح فهم الجمل أسهل وأكثر وضوحا مع مرور الوقت.",
    "المثابرة الهادئة والمراجعة المنتظمة هما المفتاح الحقيقي لإتقان أي لغة جديدة.",
  ].join("\n\n");

  const frenchMorningBody = [
    "Chaque matin, Claire prend l'habitude de lire un court article en français avec son café chaud. Dans le silence du salon, elle écoute la voix naturelle qui accompagne chaque phrase.",
    "Au début, certains mots lui semblent très rapides, mais c'est en répétant quelques minutes par jour que l'oreille s'adapte. Elle clique sur une expression nouvelle pour voir sa traduction et l'ajouter à sa révision.",
    "Petit à petit, la lecture devient un plaisir calme et régulier. L'apprentissage d'une langue étrangère avance vraiment quand on y revient chaque jour avec curiosité.",
  ].join("\n\n");

  const italianMorningBody = [
    "Ogni mattina, Marco prepara un buon caffè e apre una breve lettura in italiano prima che la città si svegli. Ascoltare la pronuncia naturale mentre segue il testo lo aiuta a ricordare il ritmo delle frasi.",
    "Quando incontra una parola nuova, la tocca subito per leggere la traduzione e scrivere una nota breve. Non serve studiare per ore: è la costanza quotidiana che trasforma la memoria.",
    "Con il tempo, le espressioni che sembravano difficili diventano familiari e leggere una storia intera diventa un'esperienza serena e piacevole.",
  ].join("\n\n");

  const texts: TextRow[] = [
    {
      id: DEMO_TEXT_IDS.englishDeepReading,
      user_id: DEMO_USER_ID,
      language_id: 1,
      title: "The Art of Deep Reading in a Noisy World",
      body: englishDeepReadingBody,
      level: "B1",
      source: "url",
      source_url: "https://example.org/articles/deep-reading-noisy-world",
      word_count: countWordsInternal(englishDeepReadingBody, "en"),
      audio_path: null,
      audio_status: "none",
      audio_duration_seconds: null,
      last_read_progress: 65,
      last_read_at: hoursAgoIso(now, 2),
      created_at: daysAgoIso(now, 10),
      updated_at: hoursAgoIso(now, 2),
    },
    {
      id: DEMO_TEXT_IDS.englishSpacedRepetition,
      user_id: DEMO_USER_ID,
      language_id: 1,
      title: "How Spaced Repetition Rewires Memory",
      body: englishSpacedRepetitionBody,
      level: "B2",
      source: "manual",
      source_url: null,
      word_count: countWordsInternal(englishSpacedRepetitionBody, "en"),
      audio_path: null,
      audio_status: "none",
      audio_duration_seconds: null,
      last_read_progress: 25,
      last_read_at: daysAgoIso(now, 1),
      created_at: daysAgoIso(now, 6),
      updated_at: daysAgoIso(now, 1),
    },
    {
      id: DEMO_TEXT_IDS.japaneseMorning,
      user_id: DEMO_USER_ID,
      language_id: 6,
      title: "東京の静かな朝 (Una mañana tranquila en Tokio)",
      body: japaneseMorningBody,
      level: "A2",
      source: "file",
      source_url: null,
      word_count: countWordsInternal(japaneseMorningBody, "ja"),
      audio_path: null,
      audio_status: "none",
      audio_duration_seconds: null,
      last_read_progress: 10,
      last_read_at: daysAgoIso(now, 2),
      created_at: daysAgoIso(now, 4),
      updated_at: daysAgoIso(now, 2),
    },
    {
      id: DEMO_TEXT_IDS.arabicReading,
      user_id: DEMO_USER_ID,
      language_id: 7,
      title: "رحلة القراءة اليومية (El viaje de la lectura diaria)",
      body: arabicReadingBody,
      level: "A2",
      source: "manual",
      source_url: null,
      word_count: countWordsInternal(arabicReadingBody, "ar"),
      audio_path: null,
      audio_status: "none",
      audio_duration_seconds: null,
      last_read_progress: 0,
      last_read_at: null,
      created_at: daysAgoIso(now, 3),
      updated_at: daysAgoIso(now, 3),
    },
    {
      id: DEMO_TEXT_IDS.frenchMorning,
      user_id: DEMO_USER_ID,
      language_id: 2,
      title: "Un café et une lecture tranquille le matin",
      body: frenchMorningBody,
      level: "B1",
      source: "manual",
      source_url: null,
      word_count: countWordsInternal(frenchMorningBody, "fr"),
      audio_path: null,
      audio_status: "none",
      audio_duration_seconds: null,
      last_read_progress: 0,
      last_read_at: null,
      created_at: daysAgoIso(now, 2),
      updated_at: daysAgoIso(now, 2),
    },
    {
      id: DEMO_TEXT_IDS.italianMorning,
      user_id: DEMO_USER_ID,
      language_id: 4,
      title: "Un caffè e una lettura serena al mattino",
      body: italianMorningBody,
      level: "A2",
      source: "manual",
      source_url: null,
      word_count: countWordsInternal(italianMorningBody, "it"),
      audio_path: null,
      audio_status: "none",
      audio_duration_seconds: null,
      last_read_progress: 0,
      last_read_at: null,
      created_at: daysAgoIso(now, 1),
      updated_at: daysAgoIso(now, 1),
    },
  ];

  // 14 seeded English vocabulary terms + 12 pre-cached multilingual terms (ja, ar, fr, it)
  const vocabularyTerms: VocabularyTermRow[] = [
    {
      id: makeDeterministicUuid("3", 1),
      language_id: 1,
      normalized_term: "commute",
      display_term: "commute",
      target_lang_code: "es",
      phonetic: "/kəˈmjuːt/",
      part_of_speech: "noun",
      cached_translation: "trayecto diario",
      cached_explanation: "A regular journey between home and work or school.",
      cached_example:
        "During her morning commute, she reads a short article instead of scrolling.",
      source: "freedict",
      created_at: daysAgoIso(now, 14),
      updated_at: daysAgoIso(now, 14),
    },
    {
      id: makeDeterministicUuid("3", 2),
      language_id: 1,
      normalized_term: "bustling",
      display_term: "bustling",
      target_lang_code: "es",
      phonetic: "/ˈbʌslɪŋ/",
      part_of_speech: "adjective",
      cached_translation: "bullicioso, lleno de actividad",
      cached_explanation: "Full of energetic and noisy activity.",
      cached_example:
        "Even in a bustling café, a good book creates a quiet space.",
      source: "freedict",
      created_at: daysAgoIso(now, 13),
      updated_at: daysAgoIso(now, 13),
    },
    {
      id: makeDeterministicUuid("3", 3),
      language_id: 1,
      normalized_term: "ritual",
      display_term: "ritual",
      target_lang_code: "es",
      phonetic: "/ˈrɪtʃuəl/",
      part_of_speech: "noun",
      cached_translation: "ritual, costumbre diaria",
      cached_explanation:
        "A regular set of actions performed as part of a routine.",
      cached_example:
        "Reading for twenty minutes became his favorite morning ritual.",
      source: "freedict",
      created_at: daysAgoIso(now, 12),
      updated_at: daysAgoIso(now, 12),
    },
    {
      id: makeDeterministicUuid("3", 4),
      language_id: 1,
      normalized_term: "cadence",
      display_term: "cadence",
      target_lang_code: "es",
      phonetic: "/ˈkeɪdəns/",
      part_of_speech: "noun",
      cached_translation: "cadencia, ritmo",
      cached_explanation:
        "A rhythmic flow or modulation of sounds and sentences.",
      cached_example:
        "Listening to audio helps you absorb the natural cadence of speech.",
      source: "freedict",
      created_at: daysAgoIso(now, 11),
      updated_at: daysAgoIso(now, 11),
    },
    {
      id: makeDeterministicUuid("3", 5),
      language_id: 1,
      normalized_term: "immersion",
      display_term: "immersion",
      target_lang_code: "es",
      phonetic: "/ɪˈmɜːrʒən/",
      part_of_speech: "noun",
      cached_translation: "inmersión",
      cached_explanation:
        "Deep mental involvement or surrounding yourself with a target language.",
      cached_example:
        "Daily reading provides gentle immersion without leaving home.",
      source: "freedict",
      created_at: daysAgoIso(now, 10),
      updated_at: daysAgoIso(now, 10),
    },
    {
      id: makeDeterministicUuid("3", 6),
      language_id: 1,
      normalized_term: "retention",
      display_term: "retention",
      target_lang_code: "es",
      phonetic: "/rɪˈtenʃən/",
      part_of_speech: "noun",
      cached_translation: "retención, conservación",
      cached_explanation:
        "The continued ability to remember and recall learned information.",
      cached_example:
        "Spaced repetition dramatically improves long-term vocabulary retention.",
      source: "freedict",
      created_at: daysAgoIso(now, 9),
      updated_at: daysAgoIso(now, 9),
    },
    {
      id: makeDeterministicUuid("3", 7),
      language_id: 1,
      normalized_term: "recall",
      display_term: "recall",
      target_lang_code: "es",
      phonetic: "/rɪˈkɔːl/",
      part_of_speech: "verb",
      cached_translation: "recordar, evocar",
      cached_explanation:
        "To bring a fact, word, or memory back into your mind actively.",
      cached_example:
        "Active recall strengthens neural connections far more than passive rereading.",
      source: "freedict",
      created_at: daysAgoIso(now, 8),
      updated_at: daysAgoIso(now, 8),
    },
    {
      id: makeDeterministicUuid("3", 8),
      language_id: 1,
      normalized_term: "aroma",
      display_term: "aroma",
      target_lang_code: "es",
      phonetic: "/əˈroʊmə/",
      part_of_speech: "noun",
      cached_translation: "aroma, fragancia",
      cached_explanation: "A distinctive, usually pleasant smell.",
      cached_example:
        "The warm aroma of coffee signaled the start of her reading session.",
      source: "freedict",
      created_at: daysAgoIso(now, 7),
      updated_at: daysAgoIso(now, 7),
    },
    {
      id: makeDeterministicUuid("3", 9),
      language_id: 1,
      normalized_term: "synapse",
      display_term: "synapse",
      target_lang_code: "es",
      phonetic: "/ˈsɪnæps/",
      part_of_speech: "noun",
      cached_translation: "sinapsis",
      cached_explanation:
        "A junction between two nerve cells where signals are transmitted.",
      cached_example:
        "Each timely review reinforces the synapse linked to a new word.",
      source: "freedict",
      created_at: daysAgoIso(now, 6),
      updated_at: daysAgoIso(now, 6),
    },
    {
      id: makeDeterministicUuid("3", 10),
      language_id: 1,
      normalized_term: "habit",
      display_term: "habit",
      target_lang_code: "es",
      phonetic: "/ˈhæbɪt/",
      part_of_speech: "noun",
      cached_translation: "hábito",
      cached_explanation: "A settled or regular tendency or practice.",
      cached_example: "A twenty-minute reading habit compounds every month.",
      source: "freedict",
      created_at: daysAgoIso(now, 65),
      updated_at: daysAgoIso(now, 58),
    },
    {
      id: makeDeterministicUuid("3", 11),
      language_id: 1,
      normalized_term: "focus",
      display_term: "focus",
      target_lang_code: "es",
      phonetic: "/ˈfoʊkəs/",
      part_of_speech: "noun",
      cached_translation: "enfoque, concentración",
      cached_explanation: "The center of interest or concentrated attention.",
      cached_example: "Focus mode removes distractions while you read.",
      source: "freedict",
      created_at: daysAgoIso(now, 45),
      updated_at: daysAgoIso(now, 36),
    },
    {
      id: makeDeterministicUuid("3", 12),
      language_id: 1,
      normalized_term: "comprehension",
      display_term: "comprehension",
      target_lang_code: "es",
      phonetic: "/ˌkɒmprɪˈhenʃən/",
      part_of_speech: "noun",
      cached_translation: "comprensión",
      cached_explanation: "The ability to understand something thoroughly.",
      cached_example:
        "Reading in context builds deeper comprehension than isolated lists.",
      source: "freedict",
      created_at: daysAgoIso(now, 28),
      updated_at: daysAgoIso(now, 19),
    },
    {
      id: makeDeterministicUuid("3", 13),
      language_id: 1,
      normalized_term: "fluent",
      display_term: "fluent",
      target_lang_code: "es",
      phonetic: "/ˈfluːənt/",
      part_of_speech: "adjective",
      cached_translation: "fluido, con soltura",
      cached_explanation:
        "Able to express oneself easily and accurately in a language.",
      cached_example:
        "Consistent exposure leads to fluent reading and listening.",
      source: "freedict",
      created_at: daysAgoIso(now, 15),
      updated_at: daysAgoIso(now, 5),
    },
    {
      id: makeDeterministicUuid("3", 14),
      language_id: 1,
      normalized_term: "clarity",
      display_term: "clarity",
      target_lang_code: "es",
      phonetic: "/ˈklærəti/",
      part_of_speech: "noun",
      cached_translation: "claridad",
      cached_explanation:
        "The quality of being coherent, clear, and easy to understand.",
      cached_example:
        "Re-reading the paragraph with audio brought immediate clarity.",
      source: "freedict",
      created_at: daysAgoIso(now, 9),
      updated_at: daysAgoIso(now, 2),
    },
    // Pre-cached multilingual terms (Japanese & Arabic) for instant offline demo lookup
    {
      id: makeDeterministicUuid("3", 15),
      language_id: 6,
      normalized_term: "東京",
      display_term: "東京",
      target_lang_code: "es",
      phonetic: "とうきょう",
      part_of_speech: "noun",
      cached_translation: "Tokio",
      cached_explanation: "Capital de Japón.",
      cached_example: "東京の朝はとても静かです。",
      source: "mymemory",
      created_at: daysAgoIso(now, 4),
      updated_at: daysAgoIso(now, 4),
    },
    {
      id: makeDeterministicUuid("3", 16),
      language_id: 6,
      normalized_term: "読書",
      display_term: "読書",
      target_lang_code: "es",
      phonetic: "どくしょ",
      part_of_speech: "noun",
      cached_translation: "lectura",
      cached_explanation: "Hábito o actividad de leer libros y textos.",
      cached_example: "毎朝二十分だけ読書を続けます。",
      source: "mymemory",
      created_at: daysAgoIso(now, 4),
      updated_at: daysAgoIso(now, 4),
    },
    {
      id: makeDeterministicUuid("3", 17),
      language_id: 6,
      normalized_term: "静か",
      display_term: "静か",
      target_lang_code: "es",
      phonetic: "しずか",
      part_of_speech: "adjective",
      cached_translation: "tranquilo, silencioso",
      cached_explanation: "Que carece de ruido o agitación.",
      cached_example: "東京の朝はとても静かです。",
      source: "mymemory",
      created_at: daysAgoIso(now, 4),
      updated_at: daysAgoIso(now, 4),
    },
    {
      id: makeDeterministicUuid("3", 18),
      language_id: 7,
      normalized_term: "القراءة",
      display_term: "القراءة",
      target_lang_code: "es",
      phonetic: "al-qirāʾa",
      part_of_speech: "noun",
      cached_translation: "la lectura",
      cached_explanation: "Acción y hábito de leer textos.",
      cached_example: "القراءة اليومية تفتح أبواب المعرفة.",
      source: "mymemory",
      created_at: daysAgoIso(now, 3),
      updated_at: daysAgoIso(now, 3),
    },
    {
      id: makeDeterministicUuid("3", 19),
      language_id: 7,
      normalized_term: "المعرفة",
      display_term: "المعرفة",
      target_lang_code: "es",
      phonetic: "al-maʿrifa",
      part_of_speech: "noun",
      cached_translation: "el conocimiento",
      cached_explanation: "Comprensión adquirida mediante el estudio o la experiencia.",
      cached_example: "القراءة اليومية تفتح أبواب المعرفة.",
      source: "mymemory",
      created_at: daysAgoIso(now, 3),
      updated_at: daysAgoIso(now, 3),
    },
    {
      id: makeDeterministicUuid("3", 20),
      language_id: 7,
      normalized_term: "مفردات",
      display_term: "مفردات",
      target_lang_code: "es",
      phonetic: "mufradāt",
      part_of_speech: "noun",
      cached_translation: "vocabulario",
      cached_explanation: "Conjunto de palabras de un idioma.",
      cached_example: "تساعد المتعلم على اكتساب مفردات جديدة.",
      source: "mymemory",
      created_at: daysAgoIso(now, 3),
      updated_at: daysAgoIso(now, 3),
    },
    {
      id: makeDeterministicUuid("3", 21),
      language_id: 2,
      normalized_term: "habitude",
      display_term: "habitude",
      target_lang_code: "es",
      phonetic: "/a.bi.tyd/",
      part_of_speech: "noun",
      cached_translation: "hábito / costumbre",
      cached_explanation: "Action que l'on fait régulièrement et presque naturellement.",
      cached_example: "Claire prend l'habitude de lire un court article chaque matin.",
      source: "mymemory",
      created_at: daysAgoIso(now, 2),
      updated_at: daysAgoIso(now, 2),
    },
    {
      id: makeDeterministicUuid("3", 22),
      language_id: 2,
      normalized_term: "café",
      display_term: "café",
      target_lang_code: "es",
      phonetic: "/ka.fe/",
      part_of_speech: "noun",
      cached_translation: "café",
      cached_explanation: "Boisson chaude préparée avec des grains de café torréfiés.",
      cached_example: "Elle lit en français avec son café chaud.",
      source: "mymemory",
      created_at: daysAgoIso(now, 2),
      updated_at: daysAgoIso(now, 2),
    },
    {
      id: makeDeterministicUuid("3", 23),
      language_id: 2,
      normalized_term: "apprentissage",
      display_term: "apprentissage",
      target_lang_code: "es",
      phonetic: "/a.pʁɑ̃.ti.saʒ/",
      part_of_speech: "noun",
      cached_translation: "aprendizaje",
      cached_explanation: "Processus d'acquisition d'une nouvelle compétence ou langue.",
      cached_example: "L'apprentissage d'une langue avance avec la pratique quotidienne.",
      source: "mymemory",
      created_at: daysAgoIso(now, 2),
      updated_at: daysAgoIso(now, 2),
    },
    {
      id: makeDeterministicUuid("3", 24),
      language_id: 4,
      normalized_term: "caffè",
      display_term: "caffè",
      target_lang_code: "es",
      phonetic: "/kafˈfɛ/",
      part_of_speech: "noun",
      cached_translation: "café",
      cached_explanation: "Bevanda calda e aromatica molto diffusa al mattino.",
      cached_example: "Marco prepara un buon caffè prima di leggere.",
      source: "mymemory",
      created_at: daysAgoIso(now, 1),
      updated_at: daysAgoIso(now, 1),
    },
    {
      id: makeDeterministicUuid("3", 25),
      language_id: 4,
      normalized_term: "mattina",
      display_term: "mattina",
      target_lang_code: "es",
      phonetic: "/matˈti.na/",
      part_of_speech: "noun",
      cached_translation: "mañana",
      cached_explanation: "La prima parte della giornata, dall'alba a mezzogiorno.",
      cached_example: "Ogni mattina apre una breve lettura in italiano.",
      source: "mymemory",
      created_at: daysAgoIso(now, 1),
      updated_at: daysAgoIso(now, 1),
    },
    {
      id: makeDeterministicUuid("3", 26),
      language_id: 4,
      normalized_term: "costanza",
      display_term: "costanza",
      target_lang_code: "es",
      phonetic: "/koˈstan.tsa/",
      part_of_speech: "noun",
      cached_translation: "constancia",
      cached_explanation: "Capacità di continuare con impegno e regolarità nel tempo.",
      cached_example: "È la costanza quotidiana che trasforma la memoria.",
      source: "mymemory",
      created_at: daysAgoIso(now, 1),
      updated_at: daysAgoIso(now, 1),
    },
  ];

  // 14 English user_vocabulary rows: 7 due SRS, 2 upcoming learning, 5 known
  const userVocabulary: UserVocabularyRow[] = [
    // 7 Due SRS cards (status: "learning", next_review_at <= now)
    {
      id: makeDeterministicUuid("4", 1),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 1),
      status: "learning",
      custom_note: "También se usa como verbo: desplazarse al trabajo",
      ease_factor: 2.5,
      interval_days: 3,
      repetitions: 2,
      next_review_at: hoursAgoIso(now, 4),
      learned_at: null,
      created_at: daysAgoIso(now, 14),
      updated_at: daysAgoIso(now, 3),
    },
    {
      id: makeDeterministicUuid("4", 2),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 2),
      status: "learning",
      custom_note: null,
      ease_factor: 2.36,
      interval_days: 1,
      repetitions: 1,
      next_review_at: hoursAgoIso(now, 8),
      learned_at: null,
      created_at: daysAgoIso(now, 13),
      updated_at: daysAgoIso(now, 2),
    },
    {
      id: makeDeterministicUuid("4", 3),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 3),
      status: "learning",
      custom_note: null,
      ease_factor: 2.6,
      interval_days: 6,
      repetitions: 2,
      next_review_at: hoursAgoIso(now, 12),
      learned_at: null,
      created_at: daysAgoIso(now, 12),
      updated_at: daysAgoIso(now, 6),
    },
    {
      id: makeDeterministicUuid("4", 4),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 4),
      status: "learning",
      custom_note: null,
      ease_factor: 2.5,
      interval_days: 0,
      repetitions: 0,
      next_review_at: hoursAgoIso(now, 2),
      learned_at: null,
      created_at: daysAgoIso(now, 1),
      updated_at: hoursAgoIso(now, 2),
    },
    {
      id: makeDeterministicUuid("4", 5),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 5),
      status: "learning",
      custom_note: null,
      ease_factor: 2.5,
      interval_days: 1,
      repetitions: 1,
      next_review_at: hoursAgoIso(now, 18),
      learned_at: null,
      created_at: daysAgoIso(now, 10),
      updated_at: daysAgoIso(now, 2),
    },
    {
      id: makeDeterministicUuid("4", 6),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 6),
      status: "learning",
      custom_note: null,
      ease_factor: 2.42,
      interval_days: 4,
      repetitions: 2,
      next_review_at: hoursAgoIso(now, 26),
      learned_at: null,
      created_at: daysAgoIso(now, 9),
      updated_at: daysAgoIso(now, 5),
    },
    {
      id: makeDeterministicUuid("4", 7),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 7),
      status: "learning",
      custom_note: null,
      ease_factor: 2.5,
      interval_days: 1,
      repetitions: 1,
      next_review_at: hoursAgoIso(now, 6),
      learned_at: null,
      created_at: daysAgoIso(now, 8),
      updated_at: daysAgoIso(now, 1),
    },
    // 2 Upcoming learning cards (next_review_at > now)
    {
      id: makeDeterministicUuid("4", 8),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 8),
      status: "learning",
      custom_note: null,
      ease_factor: 2.5,
      interval_days: 3,
      repetitions: 2,
      next_review_at: daysFromNowIso(now, 1),
      learned_at: null,
      created_at: daysAgoIso(now, 7),
      updated_at: hoursAgoIso(now, 10),
    },
    {
      id: makeDeterministicUuid("4", 9),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 9),
      status: "learning",
      custom_note: null,
      ease_factor: 2.6,
      interval_days: 6,
      repetitions: 3,
      next_review_at: daysFromNowIso(now, 3),
      learned_at: null,
      created_at: daysAgoIso(now, 6),
      updated_at: hoursAgoIso(now, 14),
    },
    // 5 Known words staggered across last 60 days
    {
      id: makeDeterministicUuid("4", 10),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 10),
      status: "known",
      custom_note: null,
      ease_factor: 2.7,
      interval_days: 30,
      repetitions: 5,
      next_review_at: daysFromNowIso(now, 25),
      learned_at: daysAgoIso(now, 58),
      created_at: daysAgoIso(now, 65),
      updated_at: daysAgoIso(now, 58),
    },
    {
      id: makeDeterministicUuid("4", 11),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 11),
      status: "known",
      custom_note: null,
      ease_factor: 2.65,
      interval_days: 21,
      repetitions: 4,
      next_review_at: daysFromNowIso(now, 18),
      learned_at: daysAgoIso(now, 36),
      created_at: daysAgoIso(now, 45),
      updated_at: daysAgoIso(now, 36),
    },
    {
      id: makeDeterministicUuid("4", 12),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 12),
      status: "known",
      custom_note: null,
      ease_factor: 2.6,
      interval_days: 18,
      repetitions: 4,
      next_review_at: daysFromNowIso(now, 14),
      learned_at: daysAgoIso(now, 19),
      created_at: daysAgoIso(now, 28),
      updated_at: daysAgoIso(now, 19),
    },
    {
      id: makeDeterministicUuid("4", 13),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 13),
      status: "known",
      custom_note: null,
      ease_factor: 2.55,
      interval_days: 14,
      repetitions: 3,
      next_review_at: daysFromNowIso(now, 9),
      learned_at: daysAgoIso(now, 5),
      created_at: daysAgoIso(now, 15),
      updated_at: daysAgoIso(now, 5),
    },
    {
      id: makeDeterministicUuid("4", 14),
      user_id: DEMO_USER_ID,
      vocabulary_term_id: makeDeterministicUuid("3", 14),
      status: "known",
      custom_note: null,
      ease_factor: 2.5,
      interval_days: 12,
      repetitions: 3,
      next_review_at: daysFromNowIso(now, 10),
      learned_at: daysAgoIso(now, 2),
      created_at: daysAgoIso(now, 9),
      updated_at: daysAgoIso(now, 2),
    },
  ];

  // 90 days of realistic daily_study_logs anchored to today's UTC date
  const dailyStudyLogs: DailyStudyLogRow[] = [];
  let logSeq = 1;
  const knownMilestones = new Set([58, 36, 19, 5, 2]);

  for (let daysAgo = 89; daysAgo >= 0; daysAgo -= 1) {
    const studiedOn = utcDateOffset(now, daysAgo);
    const stampIso = daysAgo === 0 ? nowIso : daysAgoIso(now, daysAgo);

    if (daysAgo === 0) {
      dailyStudyLogs.push({
        id: makeDeterministicUuid("5", logSeq++),
        user_id: DEMO_USER_ID,
        language_id: 1,
        studied_on: studiedOn,
        reading_seconds: 840, // 14 min
        review_seconds: 240, // 4 min -> 18 min total (goal 20 min)
        words_marked_known: 0,
        words_marked_learning: 1,
        reviews_completed: 5,
        reviews_correct: 4,
        created_at: stampIso,
        updated_at: stampIso,
      });
      continue;
    }

    if (daysAgo >= 1 && daysAgo <= 6) {
      // Active streak days (days 0..6 => streak = 7)
      const readingSeconds = 960 + ((daysAgo * 90) % 420); // 16-23 min
      const reviewSeconds = 240 + ((daysAgo * 60) % 180); // 4-7 min
      const reviewsCompleted = 5 + (daysAgo % 4);
      const reviewsCorrect = Math.max(1, reviewsCompleted - (daysAgo % 3 === 0 ? 1 : 0));
      dailyStudyLogs.push({
        id: makeDeterministicUuid("5", logSeq++),
        user_id: DEMO_USER_ID,
        language_id: 1,
        studied_on: studiedOn,
        reading_seconds: readingSeconds,
        review_seconds: reviewSeconds,
        words_marked_known: knownMilestones.has(daysAgo) ? 1 : 0,
        words_marked_learning: daysAgo % 2 === 0 ? 1 : 0,
        reviews_completed: reviewsCompleted,
        reviews_correct: reviewsCorrect,
        created_at: stampIso,
        updated_at: stampIso,
      });
      continue;
    }

    if (daysAgo === 7) {
      // Clean rest day so streak terminates at exactly 7
      continue;
    }

    const pattern = (daysAgo * 17 + 5) % 10;
    if (pattern === 0 || pattern === 1) {
      // Rest day omitted to exercise gap-filling in stats.ts
      continue;
    }

    const readingSeconds = 480 + pattern * 165; // ~10–30 min total with review
    const reviewSeconds = 180 + (pattern % 4) * 60;
    const reviewsCompleted = 3 + (pattern % 8);
    const reviewsCorrect = Math.max(
      1,
      Math.round(reviewsCompleted * (pattern % 5 === 0 ? 0.78 : 0.9))
    );

    dailyStudyLogs.push({
      id: makeDeterministicUuid("5", logSeq++),
      user_id: DEMO_USER_ID,
      language_id: 1,
      studied_on: studiedOn,
      reading_seconds: readingSeconds,
      review_seconds: reviewSeconds,
      words_marked_known: knownMilestones.has(daysAgo) ? 1 : 0,
      words_marked_learning: pattern % 4 === 0 ? 1 : 0,
      reviews_completed: reviewsCompleted,
      reviews_correct: reviewsCorrect,
      created_at: stampIso,
      updated_at: stampIso,
    });
  }

  // 54 realistic review_logs across the past 89 days (~88% retention rate)
  const qualityPattern: Sm2Quality[] = [
    3, 4, 3, 2, 3, 4, 3, 1, 3, 4, 2, 3, 3, 4, 3, 2, 3, 1,
  ];
  const reviewLogs: ReviewLogRow[] = [];
  for (let i = 0; i < 54; i += 1) {
    const daysAgo = Math.floor((i * 89) / 54);
    const vocabIndex = i % userVocabulary.length;
    const quality = qualityPattern[i % qualityPattern.length];
    const prevInterval = quality === 1 ? 3 : (i % 6) + 1;
    const newInterval =
      quality === 1 ? 1 : Math.max(1, Math.round(prevInterval * (quality === 4 ? 2.4 : 1.7)));
    const reviewedAt =
      daysAgo === 0 ? hoursAgoIso(now, 3 + (i % 4)) : daysAgoIso(now, daysAgo);

    reviewLogs.push({
      id: makeDeterministicUuid("6", i + 1),
      user_id: DEMO_USER_ID,
      user_vocabulary_id: userVocabulary[vocabIndex].id,
      quality,
      previous_interval_days: prevInterval,
      new_interval_days: newInterval,
      reviewed_at: reviewedAt,
      created_at: reviewedAt,
    });
  }

  return {
    profile,
    languages,
    userLanguages,
    texts,
    suggestedReadings: [],
    vocabularyTerms,
    userVocabulary,
    dailyStudyLogs,
    reviewLogs,
    audioBuffers: new Map<string, Buffer>(),
    apiUsageLogs: new Map<string, ApiUsageLogRow>(),
  };
}

export function getDemoStore(): DemoStoreState {
  if (!globalThis.__vocaversoDemoStore) {
    globalThis.__vocaversoDemoStore = createInitialDemoStore();
  }
  return globalThis.__vocaversoDemoStore;
}

export function resetDemoStore(): DemoStoreState {
  globalThis.__vocaversoDemoStore = createInitialDemoStore();
  return globalThis.__vocaversoDemoStore;
}
