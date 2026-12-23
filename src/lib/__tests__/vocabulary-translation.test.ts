import { describe, expect, it } from 'vitest';
import {
  listDueReviewCards,
  upsertUserVocabularyStatus,
} from '@/lib/data/repository';
import { DEMO_USER_ID } from '@/lib/data/demoStore';

describe('Teacher phrase translation persistence', () => {
  it('persists incoming translation when saving a new learning phrase and exposes it in due review cards', async () => {
    const phrase = `on my way test ${Date.now()}`;
    const saved = await upsertUserVocabularyStatus(DEMO_USER_ID, {
      term: phrase,
      languageId: 1,
      targetLangCode: 'es',
      translation: 'en camino',
      status: 'learning',
    });

    expect(saved?.term.cached_translation).toBe('en camino');

    const due = await listDueReviewCards(DEMO_USER_ID, 1, 100);
    const card = due.find((c) => c.displayTerm === phrase);
    expect(card?.translation).toBe('en camino');
  });

  it('fills an empty cached_translation without overwriting a valid existing one', async () => {
    const phrase = `break a leg test ${Date.now()}`;
    const first = await upsertUserVocabularyStatus(DEMO_USER_ID, {
      term: phrase,
      languageId: 1,
      targetLangCode: 'es',
      status: 'learning',
    });
    expect(first?.term.cached_translation).toBe('');

    const filled = await upsertUserVocabularyStatus(DEMO_USER_ID, {
      term: phrase,
      languageId: 1,
      targetLangCode: 'es',
      translation: 'mucha suerte',
      status: 'learning',
    });
    expect(filled?.term.cached_translation).toBe('mucha suerte');

    const attemptedOverwrite = await upsertUserVocabularyStatus(DEMO_USER_ID, {
      term: phrase,
      languageId: 1,
      targetLangCode: 'es',
      translation: 'otra traduccion',
      status: 'learning',
    });
    expect(attemptedOverwrite?.term.cached_translation).toBe('mucha suerte');
  });
});
