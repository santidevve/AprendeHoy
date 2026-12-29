import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ReviewClient } from '@/components/review/ReviewClient';
import {
  getCurrentUser,
  getProfileAndActiveLanguage,
  listDueReviewCards,
  listSavedVocabularyCards,
} from '@/lib/data/repository';
import { sortDueCardsByPriority } from '@/lib/wordPriority';

export const metadata: Metadata = {
  title: 'Repaso SRS',
};

export const dynamic = 'force-dynamic';

export default async function ReviewPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const { activeLanguage } = await getProfileAndActiveLanguage(user.id);
  const [cards, savedCards] = await Promise.all([
    listDueReviewCards(user.id, activeLanguage.languageId, 50),
    listSavedVocabularyCards(user.id, activeLanguage.languageId, 120),
  ]);

  return (
    <ReviewClient
      initialCards={sortDueCardsByPriority(cards)}
      initialSavedCards={savedCards}
    />
  );
}
