import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SettingsClient } from '@/components/settings/SettingsClient';
import {
  getCurrentUser,
  getProfileAndActiveLanguage,
} from '@/lib/data/repository';

export const metadata: Metadata = {
  title: 'Configuración',
};

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const { profile, activeLanguage, languages } = await getProfileAndActiveLanguage(
    user.id
  );

  return (
    <SettingsClient
      initialProfile={profile}
      initialActiveLanguage={activeLanguage}
      languages={languages}
    />
  );
}
