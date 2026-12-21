import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { getShellInitialData } from '@/lib/data/repository';

export const dynamic = 'force-dynamic';

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  const initialData = await getShellInitialData();

  if (!initialData) {
    redirect('/login');
  }

  return <AppShell initialData={initialData}>{children}</AppShell>;
}
