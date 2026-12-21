import type { Metadata } from 'next';
import { TutorialsHubClient } from '@/components/tutorials/TutorialsHubClient';
import { TUTORIAL_GUIDES } from '@/lib/tutorials';

export const metadata: Metadata = {
  title: 'Tutoriales',
  description:
    'Guías paso a paso para aprender idiomas con Vocaverso: importar URLs, subtítulos .srt, MS Edge TTS, SM-2 y PWA.',
};

export default function TutorialsPage() {
  return <TutorialsHubClient guides={TUTORIAL_GUIDES} />;
}
