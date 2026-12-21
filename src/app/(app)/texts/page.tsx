import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { TextsLibraryClient } from '@/components/texts/TextsLibraryClient';
import {
  getCurrentUser,
  getLanguages,
  listTexts,
} from '@/lib/data/repository';

export const metadata: Metadata = {
  title: 'Lecturas',
};

export const dynamic = 'force-dynamic';

export default async function TextsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  // Load all user texts so the client can toggle active-language vs all-languages seamlessly
  const [texts, languages] = await Promise.all([
    listTexts(user.id),
    getLanguages(),
  ]);

  return <TextsLibraryClient initialTexts={texts} languages={languages} />;
}
