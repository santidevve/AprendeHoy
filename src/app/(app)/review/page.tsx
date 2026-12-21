import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ReviewClient } from '@/components/review/ReviewClient';
import {
  getCurrentUser,
  getProfileAndActiveLanguage,
  listDueReviewCards,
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
  const cards = await listDueReviewCards(user.id, activeLanguage.languageId, 50);

  return <ReviewClient initialCards={sortDueCardsByPriority(cards)} />;
}
