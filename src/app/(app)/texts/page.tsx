import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { TextsLibraryClient } from '@/components/texts/TextsLibraryClient';
import {
  getCurrentUser,
  getLanguages,
  getProfileAndActiveLanguage,
  listSuggestedReadings,
  listTexts,
} from '@/lib/data/repository';

export const metadata: Metadata = {
  title: 'Lecturas',
};

export const dynamic = 'force-dynamic';

export default async function TextsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const { activeLanguage } = await getProfileAndActiveLanguage(user.id);

  // Load library texts, languages, and Krashen i+1 suggested readings in parallel
  const [texts, languages, recs] = await Promise.all([
    listTexts(user.id),
    getLanguages(),
    listSuggestedReadings(user.id, activeLanguage.languageId, activeLanguage.code),
  ]);

  return (
    <TextsLibraryClient
      initialTexts={texts}
      languages={languages}
      initialSuggestions={recs.suggestions}
      initialTasteSummary={recs.tasteSummary}
    />
  );
}
