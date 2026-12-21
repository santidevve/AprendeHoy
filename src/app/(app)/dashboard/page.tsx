import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { DashboardClient } from '@/components/dashboard/DashboardClient';
import {
  getCurrentUser,
  getDashboardStatsData,
  getProfileAndActiveLanguage,
} from '@/lib/data/repository';
import { computeDashboardStats } from '@/lib/stats';

export const metadata: Metadata = {
  title: 'Inicio',
};

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const { activeLanguage } = await getProfileAndActiveLanguage(user.id);
  const raw = await getDashboardStatsData(user.id, activeLanguage.languageId, '30d');
  const stats = computeDashboardStats(raw);

  return (
    <DashboardClient
      initialStats={stats}
      initialRecentText={raw.recentText}
    />
  );
}
