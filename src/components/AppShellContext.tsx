'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { usePathname } from 'next/navigation';
import type {
  ActiveLanguageContext,
  AppUser,
  ShellActiveLanguage,
  ShellInitialData,
  ShellUser,
} from '@/types/domain';

export type {
  ActiveLanguageContext,
  AppUser,
  ShellActiveLanguage,
  ShellInitialData,
  ShellUser,
};

export interface AppShellContextValue {
  dueCount: number;
  setDueCount: Dispatch<SetStateAction<number>>;
  refreshDueCount: () => Promise<void>;
  focusMode: boolean;
  setFocusMode: (enabled: boolean) => void;
  activeLanguage: ActiveLanguageContext;
  setActiveLanguage: Dispatch<SetStateAction<ActiveLanguageContext>>;
  streakDays: number;
  setStreakDays: Dispatch<SetStateAction<number>>;
  user: AppUser;
  isDemoMode: boolean;
}

export const AppShellContext = createContext<AppShellContextValue | null>(null);

export function AppShellProvider({
  initialData,
  children,
}: {
  initialData: ShellInitialData;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [dueCount, setDueCount] = useState<number>(initialData.dueCount);
  const [activeLanguage, setActiveLanguage] = useState<ActiveLanguageContext>(
    initialData.activeLanguage
  );
  const [streakDays, setStreakDays] = useState<number>(initialData.streakDays);
  const [focusModePath, setFocusModePath] = useState<string | null>(null);

  // Focus Mode automatically disengages if the user navigates away from the reader route
  const focusMode = focusModePath !== null && focusModePath === pathname;

  const setFocusMode = useCallback(
    (enabled: boolean) => {
      setFocusModePath(enabled ? pathname : null);
    },
    [pathname]
  );

  const refreshDueCount = useCallback(async () => {
    try {
      const response = await fetch('/api/stats?range=7d', {
        method: 'GET',
        cache: 'no-store',
      });
      if (!response.ok) return;
      const data = (await response.json()) as {
        stats?: { dueTodayCount?: number; streakDays?: number };
      };
      if (typeof data.stats?.dueTodayCount === 'number') {
        setDueCount(Math.max(0, data.stats.dueTodayCount));
      }
      if (typeof data.stats?.streakDays === 'number') {
        setStreakDays(Math.max(0, data.stats.streakDays));
      }
    } catch {
      // Silently ignore network errors or missing endpoint in M1
    }
  }, []);

  const value = useMemo<AppShellContextValue>(
    () => ({
      dueCount,
      setDueCount,
      refreshDueCount,
      focusMode,
      setFocusMode,
      activeLanguage,
      setActiveLanguage,
      streakDays,
      setStreakDays,
      user: initialData.user,
      isDemoMode: initialData.isDemoMode,
    }),
    [
      dueCount,
      refreshDueCount,
      focusMode,
      setFocusMode,
      activeLanguage,
      streakDays,
      initialData.user,
      initialData.isDemoMode,
    ]
  );

  return (
    <AppShellContext.Provider value={value}>{children}</AppShellContext.Provider>
  );
}

export function useAppShell(): AppShellContextValue {
  const ctx = useContext(AppShellContext);
  if (!ctx) {
    throw new Error('useAppShell debe usarse dentro de AppShell');
  }
  return ctx;
}
