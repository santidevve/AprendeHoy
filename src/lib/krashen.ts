/* Stephen Krashen's Input Hypothesis (i+1) & Affective Filter Recommendation Engine.
   Evaluates candidate readings against the learner's CEFR level, known vocabulary,
   and liked/disliked reading history to surface compelling, comprehensible input. */

import { CEFR_LEVELS, type CefrLevel, type VocabStatus } from '@/types/database';
import { isNoSpaceLanguage, normalizeTerm, tokenizeParagraph } from '@/lib/tokenizer';

export type KrashenBand =
  | 'ideal_i_plus_1'
  | 'comfort'
  | 'stretch'
  | 'too_easy'
  | 'too_hard';

export interface TopicDefinition {
  id: string;
  labelEs: string;
  keywords: string[];
}

export const TOPIC_CATALOG: readonly TopicDefinition[] = [
  {
    id: 'science',
    labelEs: 'Ciencia',
    keywords: [
      'science', 'physics', 'biology', 'chemistry', 'astronomy', 'space', 'planet', 'universe',
      'evolution', 'cell', 'quantum', 'research', 'experiment', 'scientific', 'scientist',
      'ciencia', 'física', 'biología', 'astronomía', 'universo', 'investigación',
      'wissenschaft', 'physik', 'biologie', 'forschung', 'weltraum',
      'scienza', 'fisica', 'biologia', 'ricerca', 'spazio',
      'ciência', 'pesquisa', 'espaço',
      '科学', '宇宙', '物理', '生物', '研究',
      'علوم', 'الفضاء', 'الفيزياء', 'بحث',
    ],
  },
  {
    id: 'technology',
    labelEs: 'Tecnología',
    keywords: [
      'technology', 'computer', 'software', 'internet', 'algorithm', 'digital', 'robot',
      'artificial', 'intelligence', 'data', 'engineering', 'network', 'programming', 'machine',
      'tecnología', 'informática', 'digital', 'algoritmo', 'inteligencia', 'ingeniería',
      'technologie', 'informatik', 'daten', 'netzwerk',
      'tecnologia', 'informatica', 'digitale', 'algoritmo',
      '技術', 'コンピュータ', 'インターネット', '人工知能',
      'تكنولوجيا', 'الحاسوب', 'الإنترنت', 'الذكاء',
    ],
  },
  {
    id: 'psychology',
    labelEs: 'Psicología y Aprendizaje',
    keywords: [
      'psychology', 'memory', 'brain', 'mind', 'habit', 'learning', 'attention', 'emotion',
      'behavior', 'sleep', 'cognitive', 'focus', 'reading', 'language', 'motivation',
      'psicología', 'memoria', 'cerebro', 'mente', 'hábito', 'aprendizaje', 'atención',
      'psychologie', 'gedächtnis', 'gehirn', 'lernen', 'aufmerksamkeit',
      'psicologia', 'cervello', 'apprendimento', 'abitudine',
      '心理', '記憶', '脳', '学習', '習慣',
      'علم النفس', 'الذاكرة', 'الدماغ', 'التعلم',
    ],
  },
  {
    id: 'culture',
    labelEs: 'Cultura y Sociedad',
    keywords: [
      'culture', 'society', 'tradition', 'community', 'city', 'urban', 'festival', 'food',
      'cuisine', 'coffee', 'tea', 'architecture', 'design', 'cinema', 'film', 'music',
      'cultura', 'sociedad', 'tradición', 'ciudad', 'gastronomía', 'arquitectura', 'música',
      'kultur', 'gesellschaft', 'tradition', 'stadt', 'musik', 'küche',
      'cultura', 'società', 'città', 'cucina', 'musica',
      '文化', '社会', '伝統', '料理', '音楽', '都市',
      'ثقافة', 'مجتمع', 'تقاليد', 'مدينة', 'موسيقى',
    ],
  },
  {
    id: 'history',
    labelEs: 'Historia',
    keywords: [
      'history', 'ancient', 'century', 'empire', 'civilization', 'revolution', 'war',
      'archaeology', 'dynasty', 'renaissance', 'medieval', 'museum', 'heritage', 'historical',
      'historia', 'antiguo', 'siglo', 'imperio', 'civilización', 'arqueología', 'museo',
      'geschichte', 'jahrhundert', 'antike', 'reich', 'museum',
      'storia', 'secolo', 'impero', 'civiltà', 'rinascimento',
      '歴史', '古代', '世紀', '帝国', '博物館',
      'تاريخ', 'حضارة', 'قديم', 'قرن', 'متحف',
    ],
  },
  {
    id: 'nature',
    labelEs: 'Naturaleza y Clima',
    keywords: [
      'nature', 'forest', 'ocean', 'climate', 'wildlife', 'animal', 'plant', 'mountain',
      'river', 'ecosystem', 'environment', 'bird', 'whale', 'earth', 'ecology', 'tree',
      'naturaleza', 'bosque', 'océano', 'clima', 'animal', 'montaña', 'ecosistema', 'medio ambiente',
      'natur', 'wald', 'ozean', 'klima', 'tier', 'berg', 'umwelt',
      'natura', 'foresta', 'oceano', 'clima', 'ambiente', 'montagna',
      '自然', '森', '海', '気候', '動物', '環境',
      'طبيعة', 'غابة', 'محيط', 'مناخ', 'بيئة',
    ],
  },
  {
    id: 'travel',
    labelEs: 'Viajes y Lugares',
    keywords: [
      'travel', 'journey', 'train', 'island', 'coast', 'village', 'capital', 'geography',
      'tourism', 'explore', 'route', 'adventure', 'country', 'region', 'neighborhood',
      'viaje', 'isla', 'costa', 'pueblo', 'geografía', 'turismo', 'aventura', 'región',
      'reise', 'insel', 'küste', 'dorf', 'geographie', 'abenteuer',
      'viaggio', 'isola', 'costa', 'paese', 'geografia', 'avventura',
      '旅行', '旅', '島', '駅', '電車', '地理',
      'سفر', 'رحلة', 'جزيرة', 'جغرافيا', 'سياحة',
    ],
  },
  {
    id: 'health',
    labelEs: 'Salud y Bienestar',
    keywords: [
      'health', 'medicine', 'nutrition', 'exercise', 'walk', 'sport', 'fitness', 'wellness',
      'diet', 'heart', 'longevity', 'stress', 'meditation', 'doctor', 'hospital',
      'salud', 'medicina', 'nutrición', 'ejercicio', 'deporte', 'bienestar', 'estrés',
      'gesundheit', 'medizin', 'ernährung', 'bewegung', 'sport',
      'salute', 'medicina', 'nutrizione', 'sport', 'benessere',
      '健康', '医学', '運動', '栄養', 'スポーツ',
      'صحة', 'طب', 'رياضة', 'تغذية',
    ],
  },
  {
    id: 'literature',
    labelEs: 'Literatura y Arte',
    keywords: [
      'literature', 'novel', 'book', 'author', 'poet', 'poetry', 'story', 'painting',
      'artist', 'sculpture', 'theater', 'library', 'writer', 'philosophy', 'essay',
      'literatura', 'novela', 'libro', 'autor', 'poesía', 'pintura', 'biblioteca', 'filosofía',
      'literatur', 'roman', 'buch', 'autor', 'kunst', 'philosophie',
      'letteratura', 'romanzo', 'libro', 'arte', 'poesia', 'filosofia',
      '文学', '小説', '本', '芸術', '詩', '図書館',
      'أدب', 'رواية', 'كتاب', 'شعر', 'فن', 'فلسفة',
    ],
  },
  {
    id: 'daily_life',
    labelEs: 'Vida cotidiana',
    keywords: [
      'morning', 'daily', 'routine', 'family', 'friend', 'home', 'work', 'market',
      'breakfast', 'evening', 'weekend', 'hobby', 'conversation', 'commute', 'kitchen',
      'mañana', 'rutina', 'familia', 'amigo', 'hogar', 'trabajo', 'mercado', 'desayuno',
      'morgen', 'alltag', 'familie', 'freund', 'arbeit', 'frühstück',
      'mattina', 'famiglia', 'amico', 'lavoro', 'mercato', 'colazione',
      '朝', '日常', '家族', '友達', '仕事', '散歩',
      'صباح', 'يومي', 'عائلة', 'صديق', 'عمل',
    ],
  },
] as const;

export const TOPIC_LABEL_MAP: Record<string, string> = Object.fromEntries(
  TOPIC_CATALOG.map((t) => [t.id, t.labelEs])
);

export function getTopicLabel(topicId: string): string {
  return TOPIC_LABEL_MAP[topicId] ?? topicId;
}

export function cefrToIndex(level: CefrLevel): number {
  const idx = CEFR_LEVELS.indexOf(level);
  return idx >= 0 ? idx : 2; // Default B1
}

export function indexToCefr(index: number): CefrLevel {
  const clamped = Math.max(0, Math.min(CEFR_LEVELS.length - 1, Math.round(index)));
  return CEFR_LEVELS[clamped];
}

export interface ReadingLevelRange {
  min: CefrLevel;
  max: CefrLevel;
}

export function normalizeReadingRange(
  min?: CefrLevel | null,
  max?: CefrLevel | null
): ReadingLevelRange | null {
  if (!min && !max) return null;
  const resolvedMin = min ?? max!;
  const resolvedMax = max ?? min!;
  if (cefrToIndex(resolvedMin) <= cefrToIndex(resolvedMax)) {
    return { min: resolvedMin, max: resolvedMax };
  }
  return { min: resolvedMax, max: resolvedMin };
}

export function isLevelInRange(
  level: CefrLevel,
  range: ReadingLevelRange | null | undefined
): boolean {
  if (!range) return true;
  const idx = cefrToIndex(level);
  return idx >= cefrToIndex(range.min) && idx <= cefrToIndex(range.max);
}

export function formatReadingRangeLabel(
  range: ReadingLevelRange | null | undefined
): string {
  if (!range) return 'Automático (i+1)';
  if (range.min === range.max) return `Solo ${range.min}`;
  return `${range.min}–${range.max}`;
}

/**
 * Deterministic multilingual topic classifier (zero LLM cost).
 * Returns 1 to 3 topic IDs ranked by match strength, plus top topical keywords.
 */
export function classifyArticleTopics(
  title: string,
  body: string,
  languageCode: string
): { topics: string[]; keywords: string[] } {
  const titleLower = title.toLowerCase();
  const sampleBody = body.slice(0, 6000).toLowerCase();
  const scores: Array<{ id: string; score: number }> = [];

  for (const topic of TOPIC_CATALOG) {
    let score = 0;
    for (const kw of topic.keywords) {
      if (titleLower.includes(kw)) score += 4;
      if (sampleBody.includes(kw)) score += 1;
    }
    if (score > 0) {
      scores.push({ id: topic.id, score });
    }
  }

  scores.sort((a, b) => b.score - a.score);
  const topics = scores.slice(0, 3).map((s) => s.id);
  if (topics.length === 0) {
    topics.push('culture');
  }

  // Extract top content words for fine-grained similarity matching
  const tokens = tokenizeParagraph(`${title} ${body.slice(0, 3000)}`, languageCode);
  const freq = new Map<string, number>();
  const isCjk = isNoSpaceLanguage(languageCode);
  const minLen = isCjk ? 2 : 5;

  for (const tok of tokens) {
    if (!tok.isWord) continue;
    const norm = tok.normalized || normalizeTerm(tok.text, languageCode);
    if (!norm || norm.length < minLen || /^\d+$/.test(norm)) continue;
    freq.set(norm, (freq.get(norm) ?? 0) + 1);
  }

  const keywords = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, 12)
    .map(([word]) => word);

  return { topics, keywords };
}

/**
 * Estimates the CEFR readability level (A1..C2) of a text using sentence length,
 * word length, and lexical diversity heuristics (works for Latin, Japanese, and Arabic).
 */
export function estimateTextCefrLevel(
  body: string,
  languageCode: string,
  sourceHint?: { isSimpleWiki?: boolean; declaredLevel?: CefrLevel | null }
): { level: CefrLevel; wordCount: number; uniqueWords: string[]; avgSentenceLength: number } {
  const clean = body.trim();
  const tokens = tokenizeParagraph(clean, languageCode);
  const wordTokens = tokens.filter((t) => t.isWord);
  const wordCount = wordTokens.length;
  const uniqueSet = new Set<string>();
  let totalChars = 0;

  for (const tok of wordTokens) {
    const norm = tok.normalized || normalizeTerm(tok.text, languageCode);
    if (norm) uniqueSet.add(norm);
    totalChars += tok.text.length;
  }

  const uniqueWords = Array.from(uniqueSet);
  const sentences = clean
    .split(/[.!?。！？؟]+/u)
    .map((s) => s.trim())
    .filter((s) => s.length > 4);
  const sentenceCount = Math.max(1, sentences.length);
  const avgSentenceLength = wordCount / sentenceCount;
  const avgWordLen = wordCount > 0 ? totalChars / wordCount : 4.5;
  const lexicalDiversity =
    wordCount > 0 ? uniqueWords.length / Math.sqrt(Math.max(1, wordCount)) : 4;

  if (sourceHint?.declaredLevel) {
    return {
      level: sourceHint.declaredLevel,
      wordCount,
      uniqueWords,
      avgSentenceLength,
    };
  }

  const isCjk = isNoSpaceLanguage(languageCode);
  let complexityScore: number;

  if (isCjk) {
    // Japanese/CJK: kanji ratio + sentence length
    const kanjiCount = (clean.match(/[\u4E00-\u9FFF]/g) ?? []).length;
    const kanjiRatio = clean.length > 0 ? kanjiCount / clean.length : 0.15;
    complexityScore =
      avgSentenceLength * 0.12 + kanjiRatio * 14 + lexicalDiversity * 0.25;
  } else {
    // Space-delimited languages (EN, FR, DE, IT, PT, ES, AR)
    complexityScore =
      avgSentenceLength * 0.18 + avgWordLen * 0.72 + lexicalDiversity * 0.22;
  }

  if (sourceHint?.isSimpleWiki) {
    complexityScore -= 1.3;
  }

  let level: CefrLevel;
  if (complexityScore < 5.6) level = 'A1';
  else if (complexityScore < 7.2) level = 'A2';
  else if (complexityScore < 8.8) level = 'B1';
  else if (complexityScore < 10.6) level = 'B2';
  else if (complexityScore < 12.4) level = 'C1';
  else level = 'C2';

  return { level, wordCount, uniqueWords, avgSentenceLength };
}

export interface AffectiveTasteProfile {
  topicWeights: Record<string, number>;
  likedKeywords: Set<string>;
  dislikedKeywords: Set<string>;
  likedCount: number;
  dislikedCount: number;
  topLikedTopics: string[];
  topDislikedTopics: string[];
}

export interface RatedReadingSignal {
  rating: -1 | 1;
  topics: string[];
  keywords?: string[];
  title?: string;
}

/**
 * Builds the learner's Affective Taste Profile from rated texts & suggested readings.
 * Directly implements Krashen's Affective Filter Hypothesis: positive emotional
 * connection with compelling topics lowers anxiety and increases acquisition.
 */
export function buildAffectiveTasteProfile(
  signals: RatedReadingSignal[],
  languageCode: string
): AffectiveTasteProfile {
  const topicWeights: Record<string, number> = {};
  const likedKeywords = new Set<string>();
  const dislikedKeywords = new Set<string>();
  let likedCount = 0;
  let dislikedCount = 0;

  for (const sig of signals) {
    const delta = sig.rating === 1 ? 1.0 : -0.85;
    if (sig.rating === 1) likedCount += 1;
    else dislikedCount += 1;

    for (const topic of sig.topics) {
      topicWeights[topic] = (topicWeights[topic] ?? 0) + delta;
    }

    const kws = sig.keywords ?? [];
    for (const kw of kws) {
      const clean = normalizeTerm(kw, languageCode);
      if (!clean) continue;
      if (sig.rating === 1) likedKeywords.add(clean);
      else dislikedKeywords.add(clean);
    }

    if (sig.title) {
      for (const tok of tokenizeParagraph(sig.title, languageCode)) {
        if (!tok.isWord || tok.normalized.length < 4) continue;
        if (sig.rating === 1) likedKeywords.add(tok.normalized);
        else dislikedKeywords.add(tok.normalized);
      }
    }
  }

  const sortedTopics = Object.entries(topicWeights).sort((a, b) => b[1] - a[1]);
  const topLikedTopics = sortedTopics
    .filter(([, w]) => w > 0.2)
    .slice(0, 4)
    .map(([id]) => id);
  const topDislikedTopics = sortedTopics
    .filter(([, w]) => w < -0.2)
    .reverse()
    .slice(0, 3)
    .map(([id]) => id);

  return {
    topicWeights,
    likedKeywords,
    dislikedKeywords,
    likedCount,
    dislikedCount,
    topLikedTopics,
    topDislikedTopics,
  };
}

export interface KrashenEvaluationResult {
  estimatedLevel: CefrLevel;
  wordCount: number;
  knownWordRatio: number; // 0..1
  krashenBand: KrashenBand;
  krashenScore: number; // 0..100
  affinityScore: number; // 0..100
  overallScore: number; // 0..100
  topics: string[];
  keywords: string[];
  reasonEs: string;
}

/**
 * Evaluates an article using Stephen Krashen's Input Hypothesis (i+1) AND
 * the learner's Affective Taste Profile.
 */
export function evaluateReadingForLearner(input: {
  title: string;
  body: string;
  languageCode: string;
  userLevel: CefrLevel;
  knownWords: Map<string, VocabStatus>;
  tasteProfile: AffectiveTasteProfile;
  sourceHint?: { isSimpleWiki?: boolean; declaredLevel?: CefrLevel | null };
  preferredRange?: ReadingLevelRange | null;
}): KrashenEvaluationResult {
  const { level: estimatedLevel, wordCount, uniqueWords } = estimateTextCefrLevel(
    input.body,
    input.languageCode,
    input.sourceHint
  );
  const { topics, keywords } = classifyArticleTopics(
    input.title,
    input.body,
    input.languageCode
  );

  // 1. Vocabulary coverage against the learner's real known/learning bank
  let knownOrLearningCount = 0;
  let knownOnlyCount = 0;
  for (const w of uniqueWords) {
    const status = input.knownWords.get(w);
    if (status === 'known') {
      knownOnlyCount += 1;
      knownOrLearningCount += 1;
    } else if (status === 'learning') {
      knownOrLearningCount += 0.6;
    }
  }
  const knownWordRatio =
    uniqueWords.length > 0 ? knownOrLearningCount / uniqueWords.length : 0;

  // 2. CEFR fit: either explicit user-chosen reading range OR automatic Krashen i+1
  const userIdx = cefrToIndex(input.userLevel);
  const textIdx = cefrToIndex(estimatedLevel);
  const delta = textIdx - userIdx;
  const range = input.preferredRange ?? null;

  let cefrFitScore: number;
  if (range) {
    const minIdx = cefrToIndex(range.min);
    const maxIdx = cefrToIndex(range.max);
    if (textIdx >= minIdx && textIdx <= maxIdx) {
      // Exact match inside the learner's chosen range; slight bonus for upper edge (i+1 within range)
      cefrFitScore = textIdx === maxIdx ? 98 : 94;
    } else {
      const dist = textIdx < minIdx ? minIdx - textIdx : textIdx - maxIdx;
      cefrFitScore = dist === 1 ? 28 : 16;
    }
  } else {
    if (delta === 1) cefrFitScore = 98; // Classic i+1 sweet spot!
    else if (delta === 0) cefrFitScore = 86; // Comfortable i (slightly challenging with new vocab)
    else if (delta === -1) cefrFitScore = 62; // Slightly below level
    else if (delta === 2) cefrFitScore = 54; // Noticeable stretch (i+2)
    else if (delta < -1) cefrFitScore = 30; // Too easy
    else cefrFitScore = 24; // Too hard (i+3+)
  }

  // When learner has enough saved vocabulary (>= 30 known words), blend real lexical coverage!
  // Ideal Krashen comprehensible input has ~78%–94% known vocabulary (6%–22% new words).
  let lexicalFitScore = cefrFitScore;
  const hasRichVocabBank = knownOnlyCount >= 3 || input.knownWords.size >= 30;
  if (hasRichVocabBank && uniqueWords.length > 0) {
    if (knownWordRatio >= 0.78 && knownWordRatio <= 0.94) {
      lexicalFitScore = 96;
    } else if (knownWordRatio > 0.94) {
      lexicalFitScore = Math.max(48, 96 - (knownWordRatio - 0.94) * 600);
    } else if (knownWordRatio >= 0.62) {
      lexicalFitScore = 72 + ((knownWordRatio - 0.62) / 0.16) * 20;
    } else {
      lexicalFitScore = Math.max(30, 50 + knownWordRatio * 35);
    }
  }

  // Length sweet spot for immersive reading sessions (120..1800 words)
  let lengthBonus = 0;
  if (wordCount >= 140 && wordCount <= 1400) lengthBonus = 4;
  else if (wordCount < 70 || wordCount > 3500) lengthBonus = -12;

  const krashenScore = Math.max(
    10,
    Math.min(
      100,
      Math.round(
        (hasRichVocabBank ? cefrFitScore * 0.58 + lexicalFitScore * 0.42 : cefrFitScore) +
          lengthBonus
      )
    )
  );

  let krashenBand: KrashenBand;
  if (range) {
    const minIdx = cefrToIndex(range.min);
    const maxIdx = cefrToIndex(range.max);
    if (textIdx >= minIdx && textIdx <= maxIdx) {
      krashenBand = 'ideal_i_plus_1';
    } else if (textIdx < minIdx) {
      krashenBand = 'too_easy';
    } else {
      krashenBand = 'too_hard';
    }
  } else if (delta === 1 || (delta === 0 && krashenScore >= 82)) {
    krashenBand = 'ideal_i_plus_1';
  } else if (delta <= 0 && delta >= -1) {
    krashenBand = 'comfort';
  } else if (delta === 2) {
    krashenBand = 'stretch';
  } else if (delta < -1) {
    krashenBand = 'too_easy';
  } else {
    krashenBand = 'too_hard';
  }

  // 3. Affective Affinity Score (0..100, baseline 55 when no ratings yet)
  let affinityRaw = 55;
  const matchedLikedTopics: string[] = [];

  if (input.tasteProfile.likedCount > 0 || input.tasteProfile.dislikedCount > 0) {
    let topicSignal = 0;
    for (const t of topics) {
      const w = input.tasteProfile.topicWeights[t] ?? 0;
      topicSignal += w;
      if (w > 0.2) matchedLikedTopics.push(t);
    }

    let keywordMatches = 0;
    let keywordPenalties = 0;
    for (const kw of keywords) {
      if (input.tasteProfile.likedKeywords.has(kw)) keywordMatches += 1;
      if (input.tasteProfile.dislikedKeywords.has(kw)) keywordPenalties += 1;
    }

    affinityRaw =
      55 +
      Math.max(-35, Math.min(35, topicSignal * 16)) +
      Math.min(15, keywordMatches * 5) -
      Math.min(20, keywordPenalties * 6);
  }

  const affinityScore = Math.max(5, Math.min(100, Math.round(affinityRaw)));

  // 4. Overall recommendation score: Krashen i+1 (62%) + Affective affinity (38%)
  const overallScore = Math.max(
    1,
    Math.min(100, Math.round(krashenScore * 0.62 + affinityScore * 0.38))
  );

  // 5. Clear, encouraging Spanish explanation
  let bandText: string;
  if (range) {
    const inRange = isLevelInRange(estimatedLevel, range);
    if (inRange) {
      bandText =
        range.min === range.max
          ? `Nivel ${range.min} elegido por ti`
          : `Dentro de tu rango ${range.min}–${range.max} (texto ${estimatedLevel})`;
    } else {
      bandText = `Nivel estimado ${estimatedLevel} (fuera de ${formatReadingRangeLabel(range)})`;
    }
  } else {
    bandText =
      krashenBand === 'ideal_i_plus_1'
        ? `Ideal i+1 para tu nivel ${input.userLevel} (texto ${estimatedLevel})`
        : krashenBand === 'comfort'
          ? `Lectura fluida para consolidar tu ${input.userLevel} (texto ${estimatedLevel})`
          : krashenBand === 'stretch'
            ? `Reto estimulante ${estimatedLevel} sobre tu ${input.userLevel}`
            : `Nivel estimado ${estimatedLevel}`;
  }

  let reasonEs = bandText;
  if (matchedLikedTopics.length > 0) {
    const labels = matchedLikedTopics
      .slice(0, 2)
      .map(getTopicLabel)
      .join(' y ');
    reasonEs = `${bandText} · Similar a lecturas de ${labels} que te gustaron`;
  } else if (hasRichVocabBank && knownWordRatio > 0) {
    const newPct = Math.max(1, Math.round((1 - knownWordRatio) * 100));
    reasonEs = `${bandText} · ~${newPct}% vocabulario nuevo`;
  }

  return {
    estimatedLevel,
    wordCount,
    knownWordRatio: Number(knownWordRatio.toFixed(3)),
    krashenBand,
    krashenScore,
    affinityScore,
    overallScore,
    topics,
    keywords,
    reasonEs,
  };
}
