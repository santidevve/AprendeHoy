import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { TeacherClient } from '@/components/teacher/TeacherClient';
import {
  getCurrentUser,
  getProfileAndActiveLanguage,
  getTextById,
} from '@/lib/data/repository';
import { rankWordsInText } from '@/lib/wordPriority';
import type { CefrLevel } from '@/types/domain';

export const metadata: Metadata = {
  title: 'Teacher',
};

export const dynamic = 'force-dynamic';

export default async function TeacherPage({
  searchParams,
}: {
  searchParams: Promise<{ textId?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const { profile, activeLanguage } = await getProfileAndActiveLanguage(user.id);
  const { textId } = await searchParams;

  let readingContext: {
    textId: string;
    title: string;
    languageCode: string;
    languageName: string;
    keywords: string[];
  } | null = null;

  if (textId) {
    const text = await getTextById(user.id, textId);
    if (text) {
      readingContext = {
        textId: text.id,
        title: text.title,
        languageCode: text.languageCode,
        languageName: text.languageName,
        keywords: rankWordsInText({
          body: text.body,
          languageCode: text.languageCode,
          limit: 8,
        }).map((word) => word.displayTerm),
      };
    }
  }

  return (
    <TeacherClient
      initialLanguageCode={activeLanguage.code}
      initialLanguageName={activeLanguage.name}
      initialLanguageNativeName={activeLanguage.nativeName}
      level={activeLanguage.level as CefrLevel}
      nativeLanguageCode={profile.native_language_code || 'es'}
      readingContext={readingContext}
    />
  );
}
