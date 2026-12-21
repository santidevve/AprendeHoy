'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Layers, Volume2 } from 'lucide-react';
import { useAppShell } from '@/components/AppShellContext';
import { previewIntervals } from '@/lib/sm2';
import type { DueReviewCard, Sm2Quality } from '@/types/domain';

interface ReviewClientProps {
  initialCards: DueReviewCard[];
}

const SPEECH_LOCALES: Record<string, string> = {
  en: 'en-US',
  fr: 'fr-FR',
  de: 'de-DE',
  it: 'it-IT',
  pt: 'pt-BR',
  ja: 'ja-JP',
  ar: 'ar-SA',
  es: 'es-ES',
};

export function ReviewClient({ initialCards }: ReviewClientProps) {
  const { setDueCount, setStreakDays } = useAppShell();
  const [cards, setCards] = useState<DueReviewCard[]>(initialCards);
  const [sortMode, setSortMode] = useState<'priority' | 'due'>('priority');
  const [loadingSort, setLoadingSort] = useState(false);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [promotedCount, setPromotedCount] = useState(0);
  const cardShownAtRef = useRef<number>(0);

  useEffect(() => {
    cardShownAtRef.current = Date.now();
  }, [index]);

  const currentCard = cards[index] ?? null;
  const isFinished = cards.length === 0 || index >= cards.length;

  const intervals = useMemo(() => {
    if (!currentCard) return null;
    return previewIntervals({
      easeFactor: currentCard.easeFactor,
      intervalDays: currentCard.intervalDays,
      repetitions: currentCard.repetitions,
    });
  }, [currentCard]);

  const speakCurrent = useCallback(() => {
    if (!currentCard || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(currentCard.displayTerm);
    utterance.lang = SPEECH_LOCALES[currentCard.languageCode] ?? currentCard.languageCode;
    window.speechSynthesis.speak(utterance);
  }, [currentCard]);

  const handleSortChange = useCallback(
    async (nextSort: 'priority' | 'due') => {
      if (nextSort === sortMode || loadingSort) return;
      setSortMode(nextSort);
      setLoadingSort(true);
      try {
        const res = await fetch(`/api/review?sort=${nextSort}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { cards?: DueReviewCard[] };
        if (Array.isArray(data.cards)) {
          setCards(data.cards);
          setIndex(0);
          setFlipped(false);
          setReviewedCount(0);
          setCorrectCount(0);
          setPromotedCount(0);
          cardShownAtRef.current = Date.now();
        }
      } catch {
        // Keep current cards on network errors
      } finally {
        setLoadingSort(false);
      }
    },
    [sortMode, loadingSort]
  );

  const handleRate = useCallback(
    async (quality: Sm2Quality) => {
      if (!currentCard || submitting) return;
      setSubmitting(true);
      const startedAt = cardShownAtRef.current || Date.now() - 8000;
      const elapsedSeconds = Math.max(
        1,
        Math.min(180, Math.round((Date.now() - startedAt) / 1000))
      );

      try {
        const res = await fetch(`/api/review/${currentCard.userVocabularyId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ quality, elapsedSeconds }),
        });
        const data = await res.json();
        if (!res.ok) return;

        setReviewedCount((c) => c + 1);
        if (quality >= 2) setCorrectCount((c) => c + 1);
        if (data.promotedToKnown) setPromotedCount((c) => c + 1);
        if (typeof data.remainingDue === 'number') setDueCount(data.remainingDue);
        if (typeof data.streakDays === 'number') setStreakDays(data.streakDays);

        setFlipped(false);
        setIndex((i) => i + 1);
        cardShownAtRef.current = Date.now();
      } finally {
        setSubmitting(false);
      }
    },
    [currentCard, submitting, setDueCount, setStreakDays]
  );

  // Keyboard shortcuts: Space to flip, 1-4 to rate when flipped
  useEffect(() => {
    if (isFinished) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (event.code === 'Space' && !flipped) {
        event.preventDefault();
        setFlipped(true);
        return;
      }
      if (flipped && ['1', '2', '3', '4'].includes(event.key)) {
        event.preventDefault();
        void handleRate(Number(event.key) as Sm2Quality);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flipped, isFinished, handleRate]);

  const progressPct =
    cards.length > 0 ? Math.min(100, Math.round((Math.min(index + 1, cards.length) / cards.length) * 100)) : 100;

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <header className="flex items-center justify-between gap-4">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Inicio</span>
        </Link>

        <h1 className="text-base font-semibold text-[var(--text-primary)]">
          Repaso diario (SRS)
        </h1>

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="review-sort"
              className="text-xs font-medium text-[var(--text-muted)]"
            >
              Orden
            </label>
            <select
              id="review-sort"
              value={sortMode}
              disabled={loadingSort}
              onChange={(e) => void handleSortChange(e.target.value as 'priority' | 'due')}
              aria-label="Ordenar tarjetas de repaso"
              className="px-2 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] disabled:opacity-50"
            >
              <option value="priority">Prioridad SM-2</option>
              <option value="due">Próximo repaso</option>
            </select>
          </div>
          <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
            {isFinished ? `${cards.length} / ${cards.length}` : `${index + 1} / ${cards.length}`}
          </span>
          <div className="w-20 h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
            <div
              className="h-full bg-[#F97316] transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </header>

      {isFinished ? (
        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-8 md:p-10 text-center space-y-4 shadow-[var(--shadow-flashcard)]">
          <div className="w-12 h-12 rounded-full bg-[var(--accent-soft-bg)] text-[#F97316] flex items-center justify-center mx-auto">
            {reviewedCount > 0 ? (
              <CheckCircle2 className="w-6 h-6" />
            ) : (
              <Layers className="w-6 h-6" />
            )}
          </div>
          <h2 className="text-xl font-semibold text-[var(--text-primary)]">
            {reviewedCount > 0
              ? '¡Sesión de repaso completada!'
              : 'No tienes tarjetas pendientes ahora'}
          </h2>
          <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto">
            {reviewedCount > 0
              ? `Repasaste ${reviewedCount} tarjetas con ${Math.round(
                  (correctCount / reviewedCount) * 100
                )}% de retención.${
                  promotedCount > 0
                    ? ` ${promotedCount} palabra(s) pasaron a Conocida.`
                    : ''
                }`
              : 'Marca nuevas palabras como "Aprendiendo" mientras lees para que aparezcan aquí automáticamente.'}
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-2.5">
            <Link
              href="/texts"
              className="px-4 py-2 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-subtle)] text-sm font-medium text-[var(--text-primary)]"
            >
              Ir a Lecturas
            </Link>
            <Link
              href="/dashboard"
              className="px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-medium"
            >
              Ver estadísticas
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div
            role="button"
            tabIndex={0}
            onClick={() => !flipped && setFlipped(true)}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !flipped) {
                e.preventDefault();
                setFlipped(true);
              }
            }}
            className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-8 md:p-12 text-center cursor-pointer shadow-[var(--shadow-flashcard)] hover:border-[var(--border-strong)] transition-colors space-y-4"
          >
            <p
              dir={currentCard.isRtl ? 'rtl' : 'ltr'}
              className="text-3xl font-semibold text-[var(--text-primary)] tracking-tight"
            >
              {currentCard.displayTerm}
            </p>

            <div className="flex items-center justify-center gap-2">
              {currentCard.phonetic && (
                <span className="text-sm font-mono text-[var(--text-muted)]">
                  {currentCard.phonetic}
                </span>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  speakCurrent();
                }}
                aria-label="Escuchar pronunciación"
                className="w-8 h-8 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft-surface)] hover:text-[var(--accent-text)] inline-flex items-center justify-center text-[var(--text-secondary)] transition-colors"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            </div>

            {currentCard.example && (
              <p
                dir={currentCard.isRtl ? 'rtl' : 'ltr'}
                className="text-sm italic text-[var(--text-secondary)] pt-1 max-w-lg mx-auto"
              >
                &ldquo;{currentCard.example}&rdquo;
              </p>
            )}

            {flipped ? (
              <div className="pt-6 mt-6 border-t border-[var(--border-default)] space-y-2.5">
                <p className="text-2xl font-semibold text-[var(--accent-text)]">
                  {currentCard.translation}
                </p>
                {currentCard.explanation && (
                  <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
                    {currentCard.explanation}
                  </p>
                )}
                {currentCard.customNote && (
                  <p className="text-xs text-[var(--text-muted)] bg-[var(--bg-subtle)] inline-block px-3 py-1.5 rounded-lg">
                    Nota: {currentCard.customNote}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-faint)] pt-4">
                Haz clic o presiona <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)]">Espacio</kbd> para mostrar respuesta
              </p>
            )}
          </div>

          {flipped && intervals && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleRate(1)}
                className="px-3 py-3 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-secondary)] transition-colors"
              >
                1 · Otra vez ({intervals[1]})
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleRate(2)}
                className="px-3 py-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] hover:opacity-90 text-xs font-medium text-[var(--text-primary)] transition-colors"
              >
                2 · Difícil ({intervals[2]})
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleRate(3)}
                className="px-3 py-3 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] hover:bg-[var(--accent-soft-surface)] text-xs font-medium text-[var(--accent-text)] transition-colors"
              >
                3 · Bien ({intervals[3]})
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleRate(4)}
                className="px-3 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-xs font-medium text-white transition-colors"
              >
                4 · Fácil ({intervals[4]})
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
