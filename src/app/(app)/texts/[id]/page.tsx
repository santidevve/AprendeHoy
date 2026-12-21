import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { ReaderClient } from '@/components/reader/ReaderClient';
import {
  getCurrentUser,
  getProfileAndActiveLanguage,
  getTextAudioSignedUrl,
  getTextById,
  getVocabularyMapForLanguage,
} from '@/lib/data/repository';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const user = await getCurrentUser();
  if (!user) return { title: 'Lector' };
  const { id } = await params;
  const text = await getTextById(user.id, id);
  return { title: text ? text.title : 'Lectura no encontrada' };
}

export default async function TextReaderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const { id } = await params;
  const text = await getTextById(user.id, id);
  if (!text) notFound();

  const [{ profile }, vocabMap, audioUrl] = await Promise.all([
    getProfileAndActiveLanguage(user.id),
    getVocabularyMapForLanguage(user.id, text.language_id),
    text.audio_status === 'ready'
      ? getTextAudioSignedUrl(user.id, text.id, 3600)
      : Promise.resolve(null),
  ]);

  return (
    <ReaderClient
      text={text}
      initialVocabMap={vocabMap}
      initialAudioUrl={audioUrl}
      preferredTtsVoice={profile.preferred_tts_voice}
    />
  );
}
