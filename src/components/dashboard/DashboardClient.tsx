'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Flame,
  Layers,
  TrendingUp,
  Volume2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppShell } from '@/components/AppShellContext';
import { BinancePayCard } from '@/components/dashboard/BinancePayCard';
import type { DashboardStats, StatsRange, TextListItem } from '@/types/domain';

interface DashboardClientProps {
  initialStats: DashboardStats;
  initialRecentText: TextListItem | null;
}

const SOURCE_LABELS: Record<string, string> = {
  url: 'URL',
  file: 'Archivo',
  manual: 'Manual',
};

function formatRelativeDue(iso: string): string {
  const diffMs = Date.parse(iso) - Date.now();
  const diffDays = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  if (diffDays <= 0) return 'Hoy';
  if (diffDays === 1) return 'Mañana';
  return `En ${diffDays} días`;
}

export function DashboardClient({
  initialStats,
  initialRecentText,
}: DashboardClientProps) {
  const { user, activeLanguage, setDueCount, setStreakDays } = useAppShell();
  const [range, setRange] = useState<StatsRange>(initialStats.range);
  const [stats, setStats] = useState<DashboardStats>(initialStats);
  const [recentText, setRecentText] = useState<TextListItem | null>(
    initialRecentText
  );
  const [loadingRange, setLoadingRange] = useState(false);

  const handleRangeChange = async (nextRange: StatsRange) => {
    if (nextRange === range || loadingRange) return;
    setRange(nextRange);
    setLoadingRange(true);
    try {
      const res = await fetch(`/api/stats?range=${nextRange}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        stats: DashboardStats;
        recentText: TextListItem | null;
      };
      setStats(data.stats);
      setRecentText(data.recentText);
      setDueCount(data.stats.dueTodayCount);
      setStreakDays(data.stats.streakDays);
    } finally {
      setLoadingRange(false);
    }
  };

  const goalPct =
    stats.dailyGoalMinutes > 0
      ? Math.min(100, Math.round((stats.todayMinutes / stats.dailyGoalMinutes) * 100))
      : 0;

  return (
    <div className="space-y-8">
      {/* Header + Range Selector */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Hola, {user.name.split(' ')[0]}
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Tu progreso diario en {activeLanguage.name} · Nivel {activeLanguage.level}
          </p>
        </div>

        <div
          role="group"
          aria-label="Rango de estadísticas"
          className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] shadow-2xs self-start"
        >
          {(['7d', '30d', '90d'] as StatsRange[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => handleRangeChange(r)}
              disabled={loadingRange}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                range === r
                  ? 'bg-[var(--accent-primary)] text-white shadow-2xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </header>

      {/* Primary Action Strip: Continue Reading + Daily SRS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 surface-card p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          {recentText ? (
            <>
              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                    Continúa leyendo
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                    {SOURCE_LABELS[recentText.source] ?? recentText.source} · {recentText.level}
                  </span>
                  {recentText.audio_status === 'ready' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--accent-soft-bg)] text-[var(--accent-text)] border border-[var(--accent-soft-border)]">
                      <Volume2 className="w-3 h-3" aria-hidden="true" />
                      Audio listo
                    </span>
                  )}
                </div>

                <h2 className="text-xl font-semibold text-[var(--text-primary)] leading-snug line-clamp-2">
                  {recentText.title}
                </h2>

                <p className="text-xs text-[var(--text-muted)] tabular-nums">
                  {recentText.estimatedMinutes} min de lectura ·{' '}
                  <strong className="text-[var(--text-secondary)] font-semibold">
                    {recentText.knownPercentage}%
                  </strong>{' '}
                  vocabulario conocido
                </p>

                <div className="pt-1.5 flex items-center gap-3">
                  <div className="flex-1 h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-300"
                      style={{ width: `${Math.max(4, recentText.last_read_progress)}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums shrink-0">
                    {recentText.last_read_progress}%
                  </span>
                </div>
              </div>

              <Link
                href={`/texts/${recentText.id}`}
                className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] active:scale-[0.98] text-white text-sm font-semibold shadow-xs transition-all"
              >
                <BookOpen className="w-4 h-4" aria-hidden="true" />
                <span>Abrir lector</span>
              </Link>
            </>
          ) : (
            <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="space-y-1.5">
                <p className="text-base font-semibold text-[var(--text-primary)]">
                  Tu biblioteca en {activeLanguage.name} está lista
                </p>
                <p className="text-sm text-[var(--text-muted)] max-w-md">
                  Importa un artículo web, sube un archivo .pdf, .txt o .srt, o pega un texto para empezar a leer con audio y diccionario.
                </p>
              </div>
              <Link
                href="/texts"
                className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors"
              >
                <span>Ir a Lecturas</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 surface-card p-6 sm:p-7 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-muted)] font-medium">
                Meta hoy ·{' '}
                <strong className="text-[var(--text-primary)] tabular-nums">
                  {stats.todayMinutes}/{stats.dailyGoalMinutes} min
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)] tabular-nums">
                <Flame className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                {stats.streakDays}d
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-300"
                style={{ width: `${goalPct}%` }}
              />
            </div>

            <div className="pt-1">
              <h2 className="text-base font-semibold text-[var(--text-primary)]">
                {stats.dueTodayCount > 0
                  ? `${stats.dueTodayCount} tarjetas por repasar`
                  : 'Repaso SRS al día'}
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
                {stats.dueTodayCount > 0
                  ? `Aproximadamente ${stats.estimatedReviewMinutes} min para reforzar tu vocabulario.`
                  : 'Guarda palabras desde el lector para repasarlas con SM-2.'}
              </p>
            </div>
          </div>

          <Link
            href="/review"
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[var(--accent-text)] hover:bg-[var(--accent-soft-surface)] text-sm font-semibold transition-colors"
          >
            <Layers className="w-4 h-4" aria-hidden="true" />
            <span>{stats.dueTodayCount > 0 ? 'Empezar repaso' : 'Ver mis tarjetas'}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        <div className="surface-card p-5 sm:p-6">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Palabras conocidas
          </p>
          <p className="text-3xl font-bold mt-2 tabular-nums tracking-tight text-[var(--text-primary)]">
            {stats.knownTotal}
          </p>
          <p className="text-xs text-[var(--accent-text)] mt-1.5 font-medium tabular-nums">
            +{stats.knownDeltaInRange} en {range}
          </p>
        </div>

        <div className="surface-card p-5 sm:p-6">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            En aprendizaje
          </p>
          <p className="text-3xl font-bold mt-2 tabular-nums tracking-tight text-[var(--text-primary)]">
            {stats.learningTotal}
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1.5">
            Activas en tarjetas SRS
          </p>
        </div>

        <div className="surface-card p-5 sm:p-6">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Pendientes hoy
          </p>
          <p className="text-3xl font-bold mt-2 tabular-nums tracking-tight text-[var(--accent-text)]">
            {stats.dueTodayCount}
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1.5">
            {stats.dueTodayCount > 0
              ? `~${stats.estimatedReviewMinutes} min estimados`
              : '¡Todo completado!'}
          </p>
        </div>

        <div className="surface-card p-5 sm:p-6">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Retención SRS
          </p>
          <p className="text-3xl font-bold mt-2 tabular-nums tracking-tight text-[var(--text-primary)]">
            {stats.retentionRate !== null ? `${stats.retentionRate}%` : '—'}
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1.5 tabular-nums">
            {stats.reviewsInRange} repasos en {range}
          </p>
        </div>
      </div>

      {/* Detailed Recharts Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="surface-card p-6">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Minutos de estudio por día
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Lectura + repaso SRS · meta: {stats.dailyGoalMinutes} min
              </p>
            </div>
            <span className="text-xs font-semibold text-[var(--accent-text)] bg-[var(--accent-soft-bg)] px-3 py-1 rounded-full tabular-nums">
              {stats.averageDailyMinutes} min/día
            </span>
          </div>

          <div className="w-full h-56 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.dailyMinutesSeries}
                margin={{ top: 8, right: 16, left: -22, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="var(--border-default)"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  interval={0}
                  padding={{ left: 6, right: 10 }}
                />
                <YAxis
                  tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'var(--bg-subtle)', opacity: 0.6 }}
                  contentStyle={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-default)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: 'var(--text-primary)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                  formatter={(value) => [`${String(value ?? 0)} min`, 'Estudio']}
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.date ?? ''
                  }
                />
                <ReferenceLine
                  y={stats.dailyGoalMinutes}
                  stroke="var(--border-strong)"
                  strokeDasharray="4 4"
                />
                <Bar dataKey="minutes" radius={[6, 6, 0, 0]} maxBarSize={28}>
                  {stats.dailyMinutesSeries.map((entry) => (
                    <Cell
                      key={entry.date}
                      fill={
                        entry.metGoal ? 'var(--accent-primary)' : 'var(--accent-chart-muted)'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="surface-card p-6">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Palabras conocidas acumuladas
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Progreso consolidado en {activeLanguage.name}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)] bg-[var(--bg-subtle)] px-3 py-1 rounded-full tabular-nums">
              <TrendingUp className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              +{stats.knownDeltaInRange} en {range}
            </span>
          </div>

          <div className="w-full h-56 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={stats.cumulativeWordsSeries}
                margin={{ top: 8, right: 18, left: -22, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="vocaversoOrangeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#EA580C" stopOpacity={0.24} />
                    <stop offset="95%" stopColor="#EA580C" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="var(--border-default)"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  interval={0}
                  padding={{ left: 8, right: 12 }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-default)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: 'var(--text-primary)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                  formatter={(value) => [`${String(value ?? 0)} palabras`, 'Conocidas']}
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.date ?? ''
                  }
                />
                <Area
                  type="monotone"
                  dataKey="totalKnown"
                  stroke="#EA580C"
                  strokeWidth={2.2}
                  fill="url(#vocaversoOrangeGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Compact "En aprendizaje ahora" */}
      <div className="surface-card overflow-hidden">
        <div className="px-6 py-5 border-b border-[var(--border-default)] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              En aprendizaje ahora
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Últimas palabras guardadas en tus tarjetas SRS
            </p>
          </div>
          <Link
            href="/review"
            className="text-xs font-semibold text-[var(--accent-text)] hover:underline shrink-0"
          >
            Ir a tarjetas →
          </Link>
        </div>

        {stats.learningNow.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm text-[var(--text-muted)]">
              Todavía no tienes palabras en aprendizaje. Abre una lectura y toca cualquier palabra para guardarla en tus tarjetas.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-default)]">
            {stats.learningNow.map((item) => {
              const masteryStep = Math.min(4, Math.max(1, item.repetitions + 1));
              return (
                <div
                  key={item.userVocabularyId}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 text-sm hover:bg-[var(--bg-subtle)]/40 transition-colors"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {item.displayTerm}
                    </span>
                    <span className="text-[var(--text-muted)] ml-2">
                      — {item.translation || 'Sin traducción'}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-xs">
                    <span className="text-[var(--text-muted)]">
                      {formatRelativeDue(item.nextReviewAt)}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent-soft-surface)] text-[var(--accent-text)] font-semibold tabular-nums">
                      {masteryStep}/4
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Voluntary support via Binance Pay */}
      <BinancePayCard />
    </div>
  );
}
