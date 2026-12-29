'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BookMarked,
  BookOpen,
  Flame,
  Home,
  Layers,
  LogOut,
  Menu,
  Mic,
  Moon,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import type { ShellInitialData } from '@/types/domain';
import { AppShellProvider, useAppShell } from './AppShellContext';
import { syncThemeFromServer, useTheme } from './ThemeProvider';

export function VocaversoBrandMark({
  size = 'md',
}: {
  size?: 'sm' | 'md' | 'lg';
}) {
  const boxClass =
    size === 'lg'
      ? 'w-11 h-11 rounded-2xl'
      : size === 'sm'
        ? 'w-7 h-7 rounded-lg'
        : 'w-9 h-9 rounded-xl';
  const iconClass =
    size === 'lg' ? 'w-6 h-6' : size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';

  return (
    <span
      className={`${boxClass} bg-[var(--accent-primary)] text-white flex items-center justify-center shrink-0 shadow-xs`}
      aria-hidden="true"
    >
      <svg
        className={iconClass}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
        <path d="M9 10v2" />
        <path d="M12 8v6" />
        <path d="M15 10v2" />
      </svg>
    </span>
  );
}

interface SidebarContentProps {
  onNavigate?: () => void;
  onCloseMobile?: () => void;
}

function SidebarContent({ onNavigate, onCloseMobile }: SidebarContentProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const { dueCount, activeLanguage, streakDays, user, isDemoMode } = useAppShell();
  const [signingOut, setSigningOut] = useState(false);

  const isDashboard = pathname === '/dashboard';
  const isTexts = pathname === '/texts' || pathname.startsWith('/texts/');
  const isReview = pathname === '/review' || pathname.startsWith('/review/');
  const isTeacher = pathname === '/teacher' || pathname.startsWith('/teacher/');
  const isTutorials =
    pathname === '/tutoriales' || pathname.startsWith('/tutoriales/');
  const isSettings =
    pathname === '/settings' || pathname.startsWith('/settings/');

  const navLinkClass = (active: boolean) =>
    [
      'group relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13.5px] transition-all',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/40',
      active
        ? 'bg-[var(--bg-card)] text-[var(--text-primary)] font-semibold shadow-[var(--shadow-card)] border border-[var(--border-default)]'
        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] font-medium border border-transparent',
    ].join(' ');

  const utilityLinkClass = (active: boolean) =>
    [
      'w-full flex items-center gap-3 px-3.5 py-2 rounded-xl text-[13px] transition-colors',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/40',
      active
        ? 'bg-[var(--bg-card)] text-[var(--accent-text)] font-semibold border border-[var(--border-default)]'
        : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] font-medium border border-transparent',
    ].join(' ');

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      if (!isDemoMode) {
        const supabase = createClient();
        if (supabase) {
          await supabase.auth.signOut();
        }
      }
      onNavigate?.();
      router.push('/login');
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const streakLabel = `${streakDays} ${streakDays === 1 ? 'día' : 'días'}`;
  const initials = (user.name || 'E')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="flex flex-col justify-between h-full">
      {/* Top Brand + Language Pill + Primary Nav */}
      <div>
        <div className="px-5 pt-6 pb-5">
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/dashboard"
              onClick={onNavigate}
              className="flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/40"
            >
              <VocaversoBrandMark size="md" />
              <div className="leading-tight">
                <span className="block font-bold text-[15px] tracking-tight text-[var(--text-primary)]">
                  Vocaverso
                </span>
                <span className="block text-[11px] text-[var(--text-muted)]">
                  Estudio de idiomas
                </span>
              </div>
            </Link>

            {onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Cerrar menú"
                className="p-2 rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/40"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          <Link
            href="/settings"
            onClick={onNavigate}
            title="Cambiar idioma objetivo o nivel"
            className="mt-5 w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/40"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <span
                className="w-2 h-2 rounded-full bg-[var(--accent-primary)] shrink-0"
                aria-hidden="true"
              />
              <span className="truncate">{activeLanguage.name}</span>
            </span>
            <span className="px-1.5 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[11px] font-semibold text-[var(--text-secondary)] shrink-0">
              {activeLanguage.level}
            </span>
          </Link>
        </div>

        <nav aria-label="Navegación principal" className="px-3.5 flex flex-col gap-1">
          <Link
            href="/dashboard"
            onClick={onNavigate}
            aria-current={isDashboard ? 'page' : undefined}
            className={navLinkClass(isDashboard)}
          >
            <Home
              className={`w-[17px] h-[17px] shrink-0 ${
                isDashboard ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)] group-hover:text-[var(--text-primary)]'
              }`}
              aria-hidden="true"
            />
            <span>Inicio</span>
          </Link>

          <Link
            href="/texts"
            onClick={onNavigate}
            aria-current={isTexts ? 'page' : undefined}
            className={navLinkClass(isTexts)}
          >
            <BookOpen
              className={`w-[17px] h-[17px] shrink-0 ${
                isTexts ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)] group-hover:text-[var(--text-primary)]'
              }`}
              aria-hidden="true"
            />
            <span>Lecturas</span>
          </Link>

          <Link
            href="/review"
            onClick={onNavigate}
            aria-current={isReview ? 'page' : undefined}
            className={`${navLinkClass(isReview)} justify-between`}
          >
            <span className="flex items-center gap-3">
              <Layers
                className={`w-[17px] h-[17px] shrink-0 ${
                  isReview ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)] group-hover:text-[var(--text-primary)]'
                }`}
                aria-hidden="true"
              />
              <span>Tarjetas SRS</span>
            </span>
            <span
              data-testid="sidebar-srs-badge"
              aria-label={`${dueCount} tarjetas pendientes`}
              className={
                dueCount > 0
                  ? 'px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums bg-[var(--accent-soft-surface)] text-[var(--accent-text)]'
                  : 'px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums bg-[var(--bg-subtle)] text-[var(--text-muted)]'
              }
            >
              {dueCount}
            </span>
          </Link>

          <Link
            href="/teacher"
            onClick={onNavigate}
            aria-current={isTeacher ? 'page' : undefined}
            className={navLinkClass(isTeacher)}
          >
            <Mic
              className={`w-[17px] h-[17px] shrink-0 ${
                isTeacher ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)] group-hover:text-[var(--text-primary)]'
              }`}
              aria-hidden="true"
            />
            <span>Teacher</span>
          </Link>
        </nav>
      </div>

      {/* Bottom Utility Block */}
      <div className="px-3.5 py-4 border-t border-[var(--border-default)] space-y-1">
        {/* Daily Streak Pill */}
        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] mb-2.5">
          <span className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
            <Flame className="w-4 h-4 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
            <span>Racha diaria</span>
          </span>
          <span
            data-testid="sidebar-streak"
            className="text-xs font-bold text-[var(--accent-text)] tabular-nums"
          >
            {streakLabel}
          </span>
        </div>

        <Link
          href="/tutoriales"
          onClick={onNavigate}
          aria-current={isTutorials ? 'page' : undefined}
          className={utilityLinkClass(isTutorials)}
        >
          <BookMarked className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Tutoriales</span>
        </Link>

        <Link
          href="/settings"
          onClick={onNavigate}
          aria-current={isSettings ? 'page' : undefined}
          className={utilityLinkClass(isSettings)}
        >
          <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Configuración</span>
        </Link>

        <button
          type="button"
          onClick={toggleTheme}
          data-testid="sidebar-theme-toggle"
          aria-label={
            theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'
          }
          className={utilityLinkClass(false)}
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Modo claro</span>
            </>
          ) : (
            <>
              <Moon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Modo oscuro</span>
            </>
          )}
        </button>

        {/* User Footer + Sign Out */}
        <div className="pt-3 mt-2.5 border-t border-[var(--border-default)] flex items-center justify-between gap-2.5 px-1.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-8 h-8 rounded-full bg-[var(--bg-card)] border border-[var(--border-default)] text-[11px] font-semibold text-[var(--text-secondary)] flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              {initials || 'E'}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                {user.name}
              </p>
              <p
                className={`text-[11px] truncate ${
                  isDemoMode
                    ? 'text-[var(--accent-text)] font-medium'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                {isDemoMode ? 'Modo demostración' : (user.email || 'Cuenta activa')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            title={isDemoMode ? 'Ir a inicio de sesión' : 'Cerrar sesión'}
            aria-label={isDemoMode ? 'Ir a inicio de sesión' : 'Cerrar sesión'}
            className="p-2 rounded-xl text-[var(--text-muted)] hover:bg-[var(--state-error-bg)] hover:text-[var(--state-error-text)] transition-colors shrink-0 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/40"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

function AppShellInner({
  initialTheme,
  children,
}: {
  initialTheme: ShellInitialData['theme'];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const { focusMode, activeLanguage } = useAppShell();
  const [drawerOpenOnPath, setDrawerOpenOnPath] = useState<string | null>(null);

  const mobileMenuOpen = !focusMode && drawerOpenOnPath === pathname;

  useEffect(() => {
    syncThemeFromServer(initialTheme);
  }, [initialTheme]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpenOnPath(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileMenuOpen]);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sticky Sidebar (hidden in Focus Mode) */}
      {!focusMode && (
        <aside
          aria-label="Barra lateral de Vocaverso"
          className="hidden md:flex md:flex-col w-64 shrink-0 sticky top-0 h-screen bg-[var(--bg-sidebar)] border-r border-[var(--border-default)] overflow-y-auto subtle-scroll"
        >
          <SidebarContent />
        </aside>
      )}

      {/* Mobile Sticky Top Header (hidden in Focus Mode and >= md) */}
      {!focusMode && (
        <header className="md:hidden sticky top-0 z-30 h-15 px-4 bg-[var(--bg-card)]/95 backdrop-blur-sm border-b border-[var(--border-default)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpenOnPath(pathname)}
              aria-label="Abrir menú"
              aria-expanded={mobileMenuOpen}
              className="p-2 -ml-1.5 rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/40"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <Link
              href="/dashboard"
              className="flex items-center gap-2 min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/40"
            >
              <VocaversoBrandMark size="sm" />
              <span className="font-bold text-sm tracking-tight text-[var(--text-primary)] truncate">
                Vocaverso
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)]"
            >
              <span
                className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]"
                aria-hidden="true"
              />
              <span>
                {activeLanguage.code.toUpperCase()} · {activeLanguage.level}
              </span>
            </Link>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'
              }
              className="p-2 rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/40"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>
      )}

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-[var(--bg-backdrop)]"
            onClick={() => setDrawerOpenOnPath(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menú de navegación"
            className="relative z-10 w-72 max-w-[85vw] h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-default)] overflow-y-auto shadow-[var(--shadow-modal)]"
          >
            <SidebarContent
              onNavigate={() => setDrawerOpenOnPath(null)}
              onCloseMobile={() => setDrawerOpenOnPath(null)}
            />
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main
        className={`flex-1 min-w-0 w-full mx-auto px-5 py-6 sm:px-8 sm:py-8 lg:px-12 lg:py-10 ${
          focusMode ? 'max-w-5xl' : 'max-w-[1220px]'
        }`}
      >
        {children}
      </main>
    </div>
  );
}

export function AppShell({
  initialData,
  children,
}: {
  initialData: ShellInitialData;
  children: ReactNode;
}) {
  return (
    <AppShellProvider initialData={initialData}>
      <AppShellInner initialTheme={initialData.theme}>{children}</AppShellInner>
    </AppShellProvider>
  );
}
