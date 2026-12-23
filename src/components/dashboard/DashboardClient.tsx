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
    <div className="space-y-6">
      {/* Header + Range Selector */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            ¡Hola, {user.name.split(' ')[0]}!
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-0.5">
            Resumen diario y evolución en {activeLanguage.name} ({activeLanguage.level})
          </p>
        </div>

        <div
          role="group"
          aria-label="Rango de estadísticas"
          className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] self-start"
        >
          {(['7d', '30d', '90d'] as StatsRange[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => handleRangeChange(r)}
              disabled={loadingRange}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                range === r
                  ? 'bg-[#F97316] text-white'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </header>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-4 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Palabras conocidas
          </p>
          <p className="text-2xl font-semibold mt-1.5 tabular-nums text-[var(--text-primary)]">
            {stats.knownTotal}
          </p>
          <p className="text-xs text-[var(--accent-text)] mt-1 font-medium">
            +{stats.knownDeltaInRange} en {range}
          </p>
        </div>

        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-4 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Aprendiendo
          </p>
          <p className="text-2xl font-semibold mt-1.5 tabular-nums text-[var(--text-primary)]">
            {stats.learningTotal}
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Activas en tus lecturas
          </p>
        </div>

        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-4 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Por repasar hoy
          </p>
          <p className="text-2xl font-semibold mt-1.5 tabular-nums text-[var(--accent-text)]">
            {stats.dueTodayCount}
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {stats.dueTodayCount > 0
              ? `Est. ~${stats.estimatedReviewMinutes} min (SRS)`
              : '¡Todo al día!'}
          </p>
        </div>

        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-4 shadow-[var(--shadow-card)]">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            Retención SRS
          </p>
          <p className="text-2xl font-semibold mt-1.5 tabular-nums text-[var(--text-primary)]">
            {stats.retentionRate !== null ? `${stats.retentionRate}%` : '—'}
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {stats.reviewsInRange} repasos en {range}
          </p>
        </div>
      </div>

      {/* Continue Reading + SRS Daily Action */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-5 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {recentText ? (
            <>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    Continúa leyendo
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                    {SOURCE_LABELS[recentText.source] ?? recentText.source}
                  </span>
                  {recentText.audio_status === 'ready' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-[var(--accent-soft-bg)] text-[var(--accent-text)] border border-[var(--accent-soft-border)]">
                      <Volume2 className="w-3 h-3" aria-hidden="true" />
                      Audio listo
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-semibold text-[var(--text-primary)] truncate">
                  {recentText.title}
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  {recentText.level} · {recentText.estimatedMinutes} min ·{' '}
                  {recentText.knownPercentage}% palabras conocidas
                </p>
                <div className="mt-3 w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#F97316] transition-all"
                    style={{ width: `${Math.max(4, recentText.last_read_progress)}%` }}
                  />
                </div>
              </div>

              <Link
                href={`/texts/${recentText.id}`}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.99] text-white text-sm font-medium transition-all"
              >
                <BookOpen className="w-4 h-4" aria-hidden="true" />
                <span>Seguir leyendo</span>
              </Link>
            </>
          ) : (
            <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Aún no tienes lecturas en {activeLanguage.name}
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Importa cualquier artículo pegando una URL o sube un archivo .txt / .srt.
                </p>
              </div>
              <Link
                href="/texts"
                className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-medium transition-colors"
              >
                <span>Ir a Lecturas</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>

        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>
                Meta diaria · {stats.todayMinutes} / {stats.dailyGoalMinutes} min
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-[var(--accent-text)]">
                <Flame className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
                {stats.streakDays}d
              </span>
            </div>
            <div className="mt-2 w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#F97316]"
                style={{ width: `${goalPct}%` }}
              />
            </div>
            <h2 className="text-base font-semibold text-[var(--text-primary)] mt-3">
              {stats.dueTodayCount > 0
                ? `Repasar ${stats.dueTodayCount} tarjetas (SRS)`
                : 'Sesión SRS al día'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Refuerza el vocabulario marcado como aprendiendo con SM-2.
            </p>
          </div>
          <Link
            href="/review"
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#F97316] text-[var(--accent-text)] hover:bg-[var(--accent-soft-bg)] text-sm font-medium transition-colors"
          >
            <Layers className="w-4 h-4" aria-hidden="true" />
            <span>{stats.dueTodayCount > 0 ? 'Empezar repaso' : 'Abrir repaso SRS'}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Detailed Recharts Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-5 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Minutos de estudio por día
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Lectura real + repaso SRS (meta: {stats.dailyGoalMinutes} min)
              </p>
            </div>
            <span className="text-xs font-medium text-[var(--accent-text)] bg-[var(--accent-soft-bg)] px-2.5 py-1 rounded-full tabular-nums">
              {stats.averageDailyMinutes} min/día
            </span>
          </div>

          <div className="w-full h-52 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.dailyMinutesSeries}
                margin={{ top: 8, right: 6, left: -24, bottom: 0 }}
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
                />
                <YAxis
                  tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'var(--bg-subtle)', opacity: 0.5 }}
                  contentStyle={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-default)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: 'var(--text-primary)',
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
                <Bar dataKey="minutes" radius={[4, 4, 0, 0]} maxBarSize={28}>
                  {stats.dailyMinutesSeries.map((entry) => (
                    <Cell
                      key={entry.date}
                      fill={
                        entry.metGoal ? '#F97316' : 'var(--accent-chart-muted)'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-5 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Palabras conocidas acumuladas
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Progreso consolidado en {activeLanguage.name}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] bg-[var(--bg-subtle)] px-2.5 py-1 rounded-full tabular-nums">
              <TrendingUp className="w-3 h-3 text-[#F97316]" aria-hidden="true" />
              +{stats.knownDeltaInRange} en {range}
            </span>
          </div>

          <div className="w-full h-52 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={stats.cumulativeWordsSeries}
                margin={{ top: 8, right: 6, left: -24, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="vocaversoOrangeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F97316" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#F97316" stopOpacity={0.02} />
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
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: 'var(--text-primary)',
                  }}
                  formatter={(value) => [`${String(value ?? 0)} palabras`, 'Conocidas']}
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.date ?? ''
                  }
                />
                <Area
                  type="monotone"
                  dataKey="totalKnown"
                  stroke="#F97316"
                  strokeWidth={2.2}
                  fill="url(#vocaversoOrangeGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Compact "En aprendizaje ahora" (replaces separate Vocabulary tab) */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl overflow-hidden shadow-[var(--shadow-card)]">
        <div className="px-5 py-4 border-b border-[var(--border-default)] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              En aprendizaje ahora
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Palabras activas marcadas desde tus lecturas (próximo repaso SRS)
            </p>
          </div>
          <Link
            href="/review"
            className="text-xs font-medium text-[var(--accent-text)] hover:underline shrink-0"
          >
            Repasar ahora →
          </Link>
        </div>

        {stats.learningNow.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-sm text-[var(--text-muted)]">
              Todavía no tienes palabras en aprendizaje. Abre una lectura y haz clic en cualquier palabra para añadirla.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-default)]">
            {stats.learningNow.map((item) => {
              const masteryStep = Math.min(4, Math.max(1, item.repetitions + 1));
              return (
                <div
                  key={item.userVocabularyId}
                  className="px-5 py-3 flex items-center justify-between gap-4 text-sm"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {item.displayTerm}
                    </span>
                    <span className="text-[var(--text-muted)] ml-2">
                      — {item.translation}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 text-xs">
                    <span className="text-[var(--text-muted)]">
                      Repaso: {formatRelativeDue(item.nextReviewAt)}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft-surface)] text-[var(--accent-text)] font-medium tabular-nums">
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
