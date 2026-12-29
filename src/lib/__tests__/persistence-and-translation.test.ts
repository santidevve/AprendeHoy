import { describe, expect, it } from 'vitest';
import { parseMyMemoryTranslation } from '@/lib/dictionary';
import {
  getTextById,
  getVocabularyMapForLanguage,
  listDueReviewCards,
  listExportVocabulary,
  listSavedVocabularyCards,
  saveTextAudio,
  updateUserVocabularyNote,
  upsertUserVocabularyStatus,
} from '@/lib/data/repository';
import { DEMO_TEXT_IDS, DEMO_USER_ID } from '@/lib/data/demoStore';

describe('Dictionary HTML entity decoding', () => {
  it('decodes numeric and named HTML entities from MyMemory responses', () => {
    const decoded = parseMyMemoryTranslation(
      {
        responseStatus: 200,
        responseData: {
          translatedText: 'No es &quot;fácil&quot; &amp; eso&#39;s clave',
        },
      },
      'not easy'
    );
    expect(decoded).toBe('No es "fácil" & eso\'s clave');
  });
});

describe('Database persistence for mastery levels, custom translations, and audio timings', () => {
  it('persists granular 1-5 masteryLevel across vocabulary map and saved flashcards', async () => {
    const saved = await upsertUserVocabularyStatus(DEMO_USER_ID, {
      term: 'serendipity',
      languageId: 1,
      translation: 'serendipia',
      status: 'learning',
      masteryLevel: 4,
    });

    expect(saved).not.toBeNull();
    expect(saved?.userVocabulary.mastery_level).toBe(4);

    const vocabMap = await getVocabularyMapForLanguage(DEMO_USER_ID, 1);
    expect(vocabMap['serendipity']?.masteryLevel).toBe(4);
    expect(vocabMap['serendipity']?.translation).toBe('serendipia');

    const savedCards = await listSavedVocabularyCards(DEMO_USER_ID, 1);
    const card = savedCards.find((c) => c.normalizedTerm === 'serendipity');
    expect(card).toBeDefined();
    expect(card?.masteryLevel).toBe(4);
  });

  it('persists per-user custom_translation independently from custom_note across reader, review, and export', async () => {
    const saved = await upsertUserVocabularyStatus(DEMO_USER_ID, {
      term: 'ephemeral',
      languageId: 1,
      translation: 'efímero',
      status: 'learning',
      masteryLevel: 2,
    });
    expect(saved).not.toBeNull();

    const patched = await updateUserVocabularyNote(DEMO_USER_ID, {
      vocabularyTermId: saved!.term.id,
      customNote: 'Muy común en literatura',
      manualTranslation: 'pasajero / fugaz',
    });

    expect(patched?.custom_note).toBe('Muy común en literatura');
    expect(patched?.custom_translation).toBe('pasajero / fugaz');

    const vocabMap = await getVocabularyMapForLanguage(DEMO_USER_ID, 1);
    expect(vocabMap['ephemeral']?.translation).toBe('pasajero / fugaz');
    expect(vocabMap['ephemeral']?.customNote).toBe('Muy común en literatura');

    const due = await listDueReviewCards(DEMO_USER_ID, 1, 100);
    const dueCard = due.find((c) => c.normalizedTerm === 'ephemeral');
    expect(dueCard?.translation).toBe('pasajero / fugaz');
    expect(dueCard?.customNote).toBe('Muy común en literatura');

    const exported = await listExportVocabulary(DEMO_USER_ID, 1);
    const exportRow = exported.find((r) => r.term === 'ephemeral');
    expect(exportRow?.translation).toBe('pasajero / fugaz');
  });

  it('persists exact audio_timings on the text record when saving TTS audio', async () => {
    const timingsPayload = {
      timings: [{ index: 0, text: 'Hello world.', startMs: 0, endMs: 1200 }],
      timingsSource: 'exact' as const,
      wordTimings: [
        { index: 0, text: 'Hello', startMs: 0, endMs: 550 },
        { index: 1, text: 'world.', startMs: 600, endMs: 1200 },
      ],
      wordTimingsSource: 'exact' as const,
    };

    await saveTextAudio(
      DEMO_USER_ID,
      DEMO_TEXT_IDS.englishDeepReading,
      Buffer.from('fake-mp3-bytes'),
      2,
      timingsPayload
    );

    const reloaded = await getTextById(DEMO_USER_ID, DEMO_TEXT_IDS.englishDeepReading);
    expect(reloaded?.audio_timings?.timingsSource).toBe('exact');
    expect(reloaded?.audio_timings?.wordTimings?.length).toBe(2);
  });
});
