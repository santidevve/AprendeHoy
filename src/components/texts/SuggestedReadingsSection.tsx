'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  Compass,
  ExternalLink,
  Globe,
  Heart,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { useAppShell } from '@/components/AppShellContext';
import {
  formatReadingRangeLabel,
  getTopicLabel,
  normalizeReadingRange,
  TOPIC_CATALOG,
} from '@/lib/krashen';
import type {
  AffectiveTasteSummary,
  SuggestedReadingItem,
} from '@/types/domain';

interface SuggestedReadingsSectionProps {
  suggestions: SuggestedReadingItem[];
  tasteSummary: AffectiveTasteSummary;
  onSuggestionsChange: (
    nextSuggestions: SuggestedReadingItem[],
    nextTaste: AffectiveTasteSummary
  ) => void;
  onImportedText: () => Promise<void>;
}

const BAND_BADGE: Record<
  SuggestedReadingItem['krashenBand'],
  { label: string; className: string }
> = {
  ideal_i_plus_1: {
    label: 'Ideal i+1',
    className:
      'bg-[var(--state-success-bg)] text-[var(--state-success-text)] border border-[var(--state-success-border)]',
  },
  comfort: {
    label: 'Fluida (i)',
    className:
      'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-default)]',
  },
  stretch: {
    label: 'Reto (i+2)',
    className:
      'bg-[var(--state-warning-bg)] text-[var(--state-warning-text)] border border-[var(--state-warning-border)]',
  },
  too_easy: {
    label: 'Accesible',
    className:
      'bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border-default)]',
  },
  too_hard: {
    label: 'Avanzada',
    className:
      'bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border-default)]',
  },
};

export function SuggestedReadingsSection({
  suggestions,
  tasteSummary,
  onSuggestionsChange,
  onImportedText,
}: SuggestedReadingsSectionProps) {
  const router = useRouter();
  const { activeLanguage } = useAppShell();
  const preferredRange = normalizeReadingRange(
    activeLanguage.readingLevelMin,
    activeLanguage.readingLevelMax
  );
  const activeRangeLabel = formatReadingRangeLabel(preferredRange);
  const bootstrappedRef = useRef(suggestions.length > 0);
  const [crawling, setCrawling] = useState(suggestions.length === 0);
  const [selectedTopic, setSelectedTopic] = useState<string>('');
  const [showCustomUrl, setShowCustomUrl] = useState(false);
  const [seedUrl, setSeedUrl] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Auto-bootstrap initial Krashen i+1 suggestions once if user has none yet
  useEffect(() => {
    if (bootstrappedRef.current || suggestions.length > 0) return;
    let cancelled = false;
    void fetch('/api/recommendations?bootstrap=1', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            suggestions?: SuggestedReadingItem[];
            tasteSummary?: AffectiveTasteSummary;
          } | null
        ) => {
          if (cancelled) return;
          bootstrappedRef.current = true;
          if (data?.suggestions && data.tasteSummary) {
            onSuggestionsChange(data.suggestions, data.tasteSummary);
          }
        }
      )
      .catch(() => {
        // Silent fallback: user can trigger crawl manually
      })
      .finally(() => {
        if (!cancelled) {
          bootstrappedRef.current = true;
          setCrawling(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [suggestions.length, onSuggestionsChange]);

  const handleRunCrawler = async (overrideTopic?: string) => {
    if (crawling) return;
    const topicToUse = overrideTopic !== undefined ? overrideTopic : selectedTopic;
    setCrawling(true);
    setErrorMsg(null);
    setFeedbackMsg(null);

    try {
      const res = await fetch('/api/recommendations/crawl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topicToUse || null,
          seedUrl: seedUrl.trim() || null,
          maxResults: 6,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudieron descubrir nuevas lecturas.');
        return;
      }
      if (Array.isArray(data.suggestions) && data.tasteSummary) {
        onSuggestionsChange(data.suggestions, data.tasteSummary);
        const targetLabel = preferredRange
          ? activeRangeLabel
          : `tu nivel ${activeLanguage.level} (i+1)`;
        setFeedbackMsg(
          data.newlyAddedCount > 0
            ? `Se encontraron ${data.newlyAddedCount} lecturas para ${targetLabel}.`
            : `Sugerencias actualizadas para ${targetLabel}.`
        );
        if (seedUrl.trim()) {
          setSeedUrl('');
          setShowCustomUrl(false);
        }
      }
    } catch {
      setErrorMsg('Error de conexión al ejecutar el crawler de lecturas.');
    } finally {
      setCrawling(false);
    }
  };

  const handleImportAndRead = async (item: SuggestedReadingItem) => {
    if (busyId) return;
    setBusyId(item.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/recommendations/${item.id}/import`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo abrir la lectura sugerida.');
        return;
      }
      await onImportedText();
      if (data.text?.id) {
        router.push(`/texts/${data.text.id}`);
      }
    } catch {
      setErrorMsg('Error de conexión al importar la lectura sugerida.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRateSuggestion = async (
    item: SuggestedReadingItem,
    rating: 1 | -1
  ) => {
    if (busyId) return;
    setBusyId(item.id);
    setErrorMsg(null);
    const nextRating = item.userRating === rating ? null : rating;

    try {
      const res = await fetch(`/api/recommendations/${item.id}/feedback`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: nextRating,
          dismiss: nextRating === -1,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo registrar tu valoración.');
        return;
      }
      if (Array.isArray(data.suggestions) && data.tasteSummary) {
        onSuggestionsChange(data.suggestions, data.tasteSummary);
        setFeedbackMsg(
          nextRating === 1
            ? '¡Genial! Priorizaremos lecturas similares para fortalecer tu interés.'
            : nextRating === -1
              ? 'Ocultada. Evitaremos temas similares en futuras recomendaciones.'
              : 'Valoración actualizada.'
        );
      }
    } catch {
      setErrorMsg('Error de conexión al guardar tu preferencia.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      aria-label="Lecturas sugeridas según tu nivel i+1"
      data-testid="suggested-readings-section"
      className="surface-card p-6 sm:p-7 space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[11px] font-semibold text-[var(--accent-text)]">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {preferredRange
                  ? `Lectura sugerida · ${activeRangeLabel}`
                  : 'Lectura sugerida · Krashen i+1'}
              </span>
            </span>
            <span
              data-testid="active-reading-range-label"
              className="text-xs font-medium text-[var(--text-muted)]"
            >
              {preferredRange
                ? `${activeLanguage.name} · Filtro: ${activeRangeLabel}`
                : `Calibrado para ${activeLanguage.name} · Nivel ${activeLanguage.level}`}
            </span>
            <Link
              href="/settings#nivel-lectura"
              data-testid="adjust-reading-level-link"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] hover:underline"
            >
              <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
              <span>Ajustar nivel</span>
            </Link>
          </div>

          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Recomendadas para ti hoy
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-2xl leading-relaxed">
            Artículos reales descubiertos automáticamente justo un paso por encima de tu nivel actual (ni demasiado fáciles ni abrumadores). Valora tus lecturas con 👍 o 👎 para afinar tus gustos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowCustomUrl((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
              showCustomUrl
                ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                : 'bg-[var(--bg-canvas)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Rastrear sitio / RSS</span>
          </button>

          <button
            type="button"
            disabled={crawling}
            data-testid="run-crawler-btn"
            onClick={() => void handleRunCrawler()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white text-xs font-semibold shadow-xs transition-colors"
          >
            {crawling ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{crawling ? 'Rastreando URLs…' : 'Buscar nuevas lecturas'}</span>
          </button>
        </div>
      </div>

      {/* Affective Taste Profile Banner (when user has rated at least 1 reading) */}
      {(tasteSummary.likedCount > 0 || tasteSummary.dislikedCount > 0) && (
        <div
          data-testid="affective-taste-summary"
          className="px-4 py-3 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
            <Heart className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
            <span>Tu afinidad lectora:</span>
          </span>
          {tasteSummary.topLikedTopics.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[var(--text-muted)]">Te interesan</span>
              {tasteSummary.topLikedTopics.map((topicId) => (
                <span
                  key={topicId}
                  className="px-2 py-0.5 rounded-full bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[var(--accent-text)] font-medium"
                >
                  {getTopicLabel(topicId)}
                </span>
              ))}
            </div>
          )}
          <span className="text-[var(--text-muted)] ml-auto tabular-nums">
            {tasteSummary.likedCount} 👍 · {tasteSummary.dislikedCount} 👎
          </span>
        </div>
      )}

      {/* Optional Custom Seed URL / RSS Crawler Input */}
      {showCustomUrl && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleRunCrawler();
          }}
          className="p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] flex flex-col sm:flex-row gap-2.5 popover-enter"
        >
          <input
            type="url"
            value={seedUrl}
            onChange={(e) => setSeedUrl(e.target.value)}
            placeholder="Pega una URL de blog, revista o feed RSS (https://...) para rastrear artículos i+1"
            aria-label="URL o feed RSS para rastrear"
            className="flex-1 px-3.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 focus:border-[var(--accent-primary)]"
          />
          <button
            type="submit"
            disabled={crawling || !seedUrl.trim()}
            className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap transition-colors"
          >
            Rastrear URL
          </button>
        </form>
      )}

      {/* Quick Topic Focus Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto subtle-scroll pb-1">
        <button
          type="button"
          onClick={() => {
            setSelectedTopic('');
            void handleRunCrawler('');
          }}
          className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
            selectedTopic === ''
              ? 'bg-[var(--text-primary)] text-[var(--bg-card)]'
              : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Todos los temas
        </button>
        {TOPIC_CATALOG.slice(0, 8).map((topic) => {
          const active = selectedTopic === topic.id;
          return (
            <button
              key={topic.id}
              type="button"
              disabled={crawling}
              onClick={() => {
                setSelectedTopic(topic.id);
                void handleRunCrawler(topic.id);
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-[var(--accent-primary)] text-white'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {topic.labelEs}
            </button>
          );
        })}
      </div>

      {/* Inline status / error alerts */}
      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-2.5 rounded-xl bg-[var(--state-error-bg)] border border-[var(--state-error-border)] text-xs text-[var(--state-error-text)]"
        >
          {errorMsg}
        </div>
      )}
      {feedbackMsg && !errorMsg && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-xs font-medium text-[var(--accent-text)]"
        >
          {feedbackMsg}
        </div>
      )}

      {/* Suggestions Cards Grid */}
      {crawling && suggestions.length === 0 ? (
        <div className="py-12 flex flex-col items-center justify-center gap-3 text-xs text-[var(--text-muted)]">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-primary)]" />
          <span>Buscando y calibrando lecturas i+1 en {activeLanguage.name}…</span>
        </div>
      ) : suggestions.length === 0 ? (
        <div className="py-10 text-center space-y-3">
          <Compass className="w-8 h-8 mx-auto text-[var(--text-faint)]" aria-hidden="true" />
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Aún no hay lecturas sugeridas activas
          </p>
          <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
            Pulsa «Buscar nuevas lecturas» para que el crawler encuentre artículos ideales para tu nivel {activeLanguage.level}.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {suggestions.slice(0, 6).map((item) => {
            const band = BAND_BADGE[item.krashenBand] ?? BAND_BADGE.ideal_i_plus_1;
            const isBusy = busyId === item.id;
            return (
              <article
                key={item.id}
                data-testid="suggested-reading-card"
                className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-default)] hover:border-[var(--border-strong)] p-5 flex flex-col justify-between gap-4 transition-all"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[var(--accent-text)] font-semibold">
                      <Sparkles className="w-3 h-3" aria-hidden="true" />
                      Lectura sugerida
                    </span>
                    <span className={`px-2 py-0.5 rounded-full font-semibold ${band.className}`}>
                      {band.label} · {item.estimatedLevel}
                    </span>
                    <span className="ml-auto text-[var(--text-muted)] tabular-nums">
                      {item.estimatedMinutes} min
                    </span>
                  </div>

                  <h3
                    dir={item.isRtl ? 'rtl' : 'ltr'}
                    className="font-reader text-base font-semibold text-[var(--text-primary)] leading-snug line-clamp-2"
                  >
                    {item.title}
                  </h3>

                  <p
                    dir={item.isRtl ? 'rtl' : 'ltr'}
                    className="text-xs text-[var(--text-secondary)] leading-relaxed line-clamp-3"
                  >
                    {item.excerpt}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {item.topics.slice(0, 2).map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded-md bg-[var(--bg-card)] border border-[var(--border-default)] text-[11px] font-medium text-[var(--text-muted)]"
                      >
                        {getTopicLabel(t)}
                      </span>
                    ))}
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-text)] ml-auto truncate max-w-[130px]"
                    >
                      <span className="truncate">{item.sourceDomain}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                </div>

                <div className="space-y-3 pt-2 border-t border-[var(--border-default)]/80">
                  <p className="text-[11px] text-[var(--text-muted)] leading-snug line-clamp-2">
                    {item.reasonEs}
                  </p>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      data-testid="import-suggested-btn"
                      onClick={() => void handleImportAndRead(item)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Leer ahora</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRateSuggestion(item, 1)}
                      aria-label={`Me gusta ${item.title}`}
                      aria-pressed={item.userRating === 1}
                      title="Me interesa este tema (recomendar más así)"
                      className={`p-2 rounded-xl border transition-colors disabled:opacity-50 ${
                        item.userRating === 1
                          ? 'bg-[var(--state-success-bg)] border-[var(--state-success-border)] text-[var(--state-success-text)]'
                          : 'bg-[var(--bg-card)] border-[var(--border-default)] text-[var(--text-muted)] hover:border-[var(--state-success-border)] hover:text-[var(--state-success-text)]'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRateSuggestion(item, -1)}
                      aria-label={`No me interesa ${item.title}`}
                      title="No es para mí (ocultar y evitar similares)"
                      className="p-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] text-[var(--text-muted)] hover:bg-[var(--state-error-bg)] hover:border-[var(--state-error-border)] hover:text-[var(--state-error-text)] transition-colors disabled:opacity-50"
                    >
                      <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
