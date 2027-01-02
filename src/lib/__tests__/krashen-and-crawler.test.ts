import { describe, expect, it } from 'vitest';
import {
  buildAffectiveTasteProfile,
  classifyArticleTopics,
  estimateTextCefrLevel,
  evaluateReadingForLearner,
  normalizeReadingRange,
} from '@/lib/krashen';
import {
  crawlAndStoreSuggestedReadings,
  getCurrentUser,
  getProfileAndActiveLanguage,
  importSuggestedReadingToLibrary,
  listSuggestedReadings,
  listTexts,
  rateOrDismissSuggestedReading,
  rescoreSuggestedReadings,
  updateSettings,
  updateText,
} from '@/lib/data/repository';

describe('Krashen i+1 & Affective Recommendation Engine', () => {
  it('estimates CEFR levels proportionally to text complexity', () => {
    const simpleText =
      'I wake up at seven. I drink hot coffee. The sun is bright today. I walk to the park with my dog. We sit on a bench and watch the birds. It is a good morning.';
    const advancedText =
      'Contemporary neuroscientific investigations into neuroplasticity demonstrate that sustained cognitive engagement through multilingual literary immersion systematically reorganizes cortical connectivity, attenuating age-related executive decline while simultaneously enhancing metacognitive flexibility and pragmatic inference across heterogeneous communicative contexts.';

    const simpleLevel = estimateTextCefrLevel(simpleText, 'en', {
      isSimpleWiki: true,
    });
    const advancedLevel = estimateTextCefrLevel(advancedText, 'en');

    expect(['A1', 'A2']).toContain(simpleLevel.level);
    expect(['B2', 'C1', 'C2']).toContain(advancedLevel.level);
  });

  it('classifies multilingual articles into accurate topic buckets', () => {
    const res = classifyArticleTopics(
      'How Memory and Sleep Shape Language Learning',
      'Cognitive psychology research shows that sleep consolidates memory in the brain and strengthens reading attention and habit formation.',
      'en'
    );

    expect(res.topics).toContain('psychology');
    expect(res.keywords.length).toBeGreaterThan(0);
  });

  it('ranks Krashen i+1 readings above too-easy and too-hard readings', () => {
    const emptyTaste = buildAffectiveTasteProfile([], 'en');
    const knownWords = new Map();

    const idealIPlus1 = evaluateReadingForLearner({
      title: 'The Quiet Habit of Reading',
      body: 'Reading every day helps learners notice grammar naturally. When you read stories you enjoy, your brain connects words with real context. Over several weeks, sentences that once felt unfamiliar begin to flow smoothly and comfortably without constant translation.',
      languageCode: 'en',
      userLevel: 'A2',
      knownWords,
      tasteProfile: emptyTaste,
      sourceHint: { declaredLevel: 'B1' },
    });

    const tooHard = evaluateReadingForLearner({
      title: 'Epistemological Paradigms in Phenomenology',
      body: 'Notwithstanding the hermeneutic presuppositions embedded within post-structuralist historiography, methodological reconciliation necessitates an exhaustive interrogation of ontological premises.',
      languageCode: 'en',
      userLevel: 'A2',
      knownWords,
      tasteProfile: emptyTaste,
      sourceHint: { declaredLevel: 'C2' },
    });

    const tooEasy = evaluateReadingForLearner({
      title: 'My Cat',
      body: 'I have a cat. The cat is big. The cat likes milk. The cat sleeps on the bed.',
      languageCode: 'en',
      userLevel: 'B2',
      knownWords,
      tasteProfile: emptyTaste,
      sourceHint: { declaredLevel: 'A1' },
    });

    expect(idealIPlus1.krashenBand).toBe('ideal_i_plus_1');
    expect(idealIPlus1.krashenScore).toBeGreaterThan(tooHard.krashenScore);
    expect(idealIPlus1.krashenScore).toBeGreaterThan(tooEasy.krashenScore);
    expect(tooHard.krashenBand).toBe('too_hard');
    expect(tooEasy.krashenBand).toBe('too_easy');
  });

  it('adapts recommendations to affective ratings (likes boost similar topics, dislikes penalize)', () => {
    const taste = buildAffectiveTasteProfile(
      [
        {
          rating: 1,
          topics: ['science', 'psychology'],
          title: 'How the Brain Learns Through Space and Memory',
        },
        {
          rating: -1,
          topics: ['business'],
          title: 'Quarterly Corporate Finance Strategy',
        },
      ],
      'en'
    );

    expect(taste.likedCount).toBe(1);
    expect(taste.dislikedCount).toBe(1);
    expect(taste.topLikedTopics).toContain('science');

    const knownWords = new Map();

    const likedTopicArticle = evaluateReadingForLearner({
      title: 'How Astronomy and Physics Inspire Scientific Curiosity',
      body: 'Space exploration and astronomy experiments help scientists understand the universe and planets through careful observation and physics research.',
      languageCode: 'en',
      userLevel: 'B1',
      knownWords,
      tasteProfile: taste,
      sourceHint: { declaredLevel: 'B2' },
    });

    const dislikedTopicArticle = evaluateReadingForLearner({
      title: 'Global Market Economy and Startup Finance',
      body: 'Corporate finance leadership and business strategy shape investment decisions across modern global economy markets and startup companies.',
      languageCode: 'en',
      userLevel: 'B1',
      knownWords,
      tasteProfile: taste,
      sourceHint: { declaredLevel: 'B2' },
    });

    expect(likedTopicArticle.affinityScore).toBeGreaterThan(
      dislikedTopicArticle.affinityScore
    );
    expect(likedTopicArticle.overallScore).toBeGreaterThan(
      dislikedTopicArticle.overallScore
    );
    expect(likedTopicArticle.reasonEs).toContain('Similar a lecturas de');
  });

  it('runs end-to-end crawler -> import (is_suggested=true) -> affective rating -> rescore in demo mode', async () => {
    const user = await getCurrentUser();
    expect(user).not.toBeNull();
    const userId = user!.id;

    const { activeLanguage } = await getProfileAndActiveLanguage(userId);

    // 1. Crawl and store calibrated suggestions
    const crawled = await crawlAndStoreSuggestedReadings(userId, {
      maxResults: 4,
    });

    expect(crawled.suggestions.length).toBeGreaterThan(0);
    const firstSuggestion = crawled.suggestions[0];
    expect(firstSuggestion.title.length).toBeGreaterThan(3);
    expect(firstSuggestion.reasonEs.length).toBeGreaterThan(5);

    // 2. Import suggestion into user's library -> must be marked is_suggested = true
    const imported = await importSuggestedReadingToLibrary(
      userId,
      firstSuggestion.id
    );
    expect(imported).not.toBeNull();
    expect(imported!.text.is_suggested).toBe(true);
    expect(imported!.text.source).toBe('url');

    const library = await listTexts(userId);
    const foundInLibrary = library.find((t) => t.id === imported!.text.id);
    expect(foundInLibrary).toBeDefined();
    expect(foundInLibrary?.is_suggested).toBe(true);

    // 3. Rate the imported reading positively and rescore suggestions
    const ratedText = await updateText(userId, imported!.text.id, {
      userRating: 1,
    });
    expect(ratedText?.user_rating).toBe(1);

    await rescoreSuggestedReadings(
      userId,
      activeLanguage.languageId,
      activeLanguage.code,
      activeLanguage.level
    );

    const listed = await listSuggestedReadings(
      userId,
      activeLanguage.languageId,
      activeLanguage.code
    );
    expect(listed.tasteSummary.likedCount).toBeGreaterThanOrEqual(1);

    // 4. Dislike & dismiss a remaining suggestion
    if (listed.suggestions.length > 0) {
      const targetId = listed.suggestions[0].id;
      const afterDislike = await rateOrDismissSuggestedReading(
        userId,
        targetId,
        { rating: -1, dismiss: true }
      );
      expect(afterDislike).not.toBeNull();
      expect(
        afterDislike!.suggestions.some((s) => s.id === targetId)
      ).toBe(false);
      expect(afterDislike!.tasteSummary.dislikedCount).toBeGreaterThanOrEqual(1);
    }
  });

  it('strictly respects user-configured reading level ranges (A1–A2, Solo B1, Solo B2, and Automatic)', async () => {
    const user = await getCurrentUser();
    expect(user).not.toBeNull();
    const userId = user!.id;

    // 1. Configure A1–A2 range in settings
    const a1a2 = await updateSettings(userId, {
      readingLevelMin: 'A1',
      readingLevelMax: 'A2',
    });
    expect(a1a2.activeLanguage.readingLevelMin).toBe('A1');
    expect(a1a2.activeLanguage.readingLevelMax).toBe('A2');

    const crawledA1A2 = await crawlAndStoreSuggestedReadings(userId, {
      maxResults: 4,
    });
    expect(crawledA1A2.suggestions.length).toBeGreaterThan(0);
    for (const s of crawledA1A2.suggestions) {
      expect(['A1', 'A2']).toContain(s.estimatedLevel);
    }

    // 2. Configure Solo B1 (B1–B1)
    const soloB1 = await updateSettings(userId, {
      readingLevelMin: 'B1',
      readingLevelMax: 'B1',
    });
    expect(soloB1.activeLanguage.readingLevelMin).toBe('B1');
    expect(soloB1.activeLanguage.readingLevelMax).toBe('B1');

    const crawledB1 = await crawlAndStoreSuggestedReadings(userId, {
      maxResults: 4,
    });
    expect(crawledB1.suggestions.length).toBeGreaterThan(0);
    for (const s of crawledB1.suggestions) {
      expect(s.estimatedLevel).toBe('B1');
    }

    // 3. Configure Solo B2 (B2–B2)
    await updateSettings(userId, {
      readingLevelMin: 'B2',
      readingLevelMax: 'B2',
    });
    const crawledB2 = await crawlAndStoreSuggestedReadings(userId, {
      maxResults: 4,
    });
    expect(crawledB2.suggestions.length).toBeGreaterThan(0);
    for (const s of crawledB2.suggestions) {
      expect(s.estimatedLevel).toBe('B2');
    }

    // 3b. Configure Solo A1 in Italian (regression test: must return real A1 readings, never empty)
    await updateSettings(userId, {
      targetLanguageCode: 'it',
      readingLevelMin: 'A1',
      readingLevelMax: 'A1',
    });
    const crawledItA1 = await crawlAndStoreSuggestedReadings(userId, {
      maxResults: 4,
    });
    expect(crawledItA1.suggestions.length).toBeGreaterThan(0);
    for (const s of crawledItA1.suggestions) {
      expect(s.estimatedLevel).toBe('A1');
    }

    // 4. Reset to English + Automatic (Krashen i+1)
    const auto = await updateSettings(userId, {
      targetLanguageCode: 'en',
      readingLevelMin: null,
      readingLevelMax: null,
    });
    expect(auto.activeLanguage.readingLevelMin).toBeNull();
    expect(auto.activeLanguage.readingLevelMax).toBeNull();
    expect(
      normalizeReadingRange(
        auto.activeLanguage.readingLevelMin,
        auto.activeLanguage.readingLevelMax
      )
    ).toBeNull();
  });
});
