'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookmarkCheck,
  CheckCircle2,
  Layers,
  RotateCcw,
  Search,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { useAppShell } from '@/components/AppShellContext';
import { MASTERY_META, type MasteryLevel } from '@/lib/mastery';
import { previewIntervals } from '@/lib/sm2';
import type { DueReviewCard, Sm2Quality } from '@/types/domain';

interface ReviewClientProps {
  initialCards: DueReviewCard[];
  initialSavedCards?: DueReviewCard[];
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

function formatNextReview(iso: string, status: string): string {
  if (status === 'known') return 'Dominada';
  const diffMs = Date.parse(iso) - Date.now();
  if (diffMs <= 0) return 'Pendiente hoy';
  const diffHours = Math.ceil(diffMs / (60 * 60 * 1000));
  if (diffHours < 24) return `En ${diffHours} h`;
  const diffDays = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  if (diffDays === 1) return 'Mañana';
  return `En ${diffDays} días`;
}

export function ReviewClient({
  initialCards,
  initialSavedCards = [],
}: ReviewClientProps) {
  const { setDueCount, setStreakDays } = useAppShell();
  const [activeTab, setActiveTab] = useState<'session' | 'deck'>(
    initialCards.length > 0 ? 'session' : initialSavedCards.length > 0 ? 'deck' : 'session'
  );
  const [cards, setCards] = useState<DueReviewCard[]>(initialCards);
  const [savedCards, setSavedCards] = useState<DueReviewCard[]>(
    initialSavedCards.length > 0 ? initialSavedCards : initialCards
  );
  const [deckSearch, setDeckSearch] = useState('');
  const [deckFilter, setDeckFilter] = useState<'all' | 'learning' | 'known'>('all');
  const [updatingCardId, setUpdatingCardId] = useState<string | null>(null);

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

  const speakTerm = useCallback((term: string, languageCode: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(term);
    utterance.lang = SPEECH_LOCALES[languageCode] ?? languageCode;
    window.speechSynthesis.speak(utterance);
  }, []);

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

        // Sync updated card in savedCards list
        if (data.card) {
          setSavedCards((prev) =>
            prev.map((item) =>
              item.userVocabularyId === currentCard.userVocabularyId
                ? {
                    ...item,
                    status: data.card.status ?? item.status,
                    masteryLevel: data.card.mastery_level ?? item.masteryLevel,
                    nextReviewAt: data.card.next_review_at ?? item.nextReviewAt,
                    repetitions: data.card.repetitions ?? item.repetitions,
                    intervalDays: data.card.interval_days ?? item.intervalDays,
                  }
                : item
            )
          );
        }

        setFlipped(false);
        setIndex((i) => i + 1);
        cardShownAtRef.current = Date.now();
      } finally {
        setSubmitting(false);
      }
    },
    [currentCard, submitting, setDueCount, setStreakDays]
  );

  const handleToggleCardStatus = async (card: DueReviewCard, nextMastery: MasteryLevel) => {
    if (updatingCardId) return;
    setUpdatingCardId(card.userVocabularyId);
    try {
      const res = await fetch('/api/vocabulary/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vocabularyTermId: card.vocabularyTermId,
          term: card.displayTerm,
          languageId: card.languageId,
          masteryLevel: nextMastery,
        }),
      });
      const data = await res.json();
      if (!res.ok) return;

      const nextStatus = nextMastery >= 5 ? 'known' : 'learning';
      const nextReviewAt = data.userVocabulary?.next_review_at ?? new Date().toISOString();

      setSavedCards((prev) =>
        prev.map((item) =>
          item.userVocabularyId === card.userVocabularyId
            ? {
                ...item,
                status: nextStatus,
                masteryLevel: nextMastery,
                nextReviewAt,
              }
            : item
        )
      );

      if (nextStatus === 'learning') {
        setCards((prev) =>
          prev.some((c) => c.userVocabularyId === card.userVocabularyId)
            ? prev
            : [
                ...prev,
                {
                  ...card,
                  status: 'learning',
                  masteryLevel: nextMastery,
                  nextReviewAt,
                },
              ]
        );
      } else {
        setCards((prev) =>
          prev.filter((c) => c.userVocabularyId !== card.userVocabularyId)
        );
      }

      if (typeof data.dueCount === 'number') {
        setDueCount(data.dueCount);
      }
    } finally {
      setUpdatingCardId(null);
    }
  };

  // Keyboard shortcuts: Space to flip, 1-4 to rate when flipped
  useEffect(() => {
    if (activeTab !== 'session' || isFinished) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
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
  }, [activeTab, flipped, isFinished, handleRate]);

  const filteredDeck = useMemo(() => {
    const q = deckSearch.trim().toLowerCase();
    return savedCards.filter((card) => {
      if (deckFilter !== 'all' && card.status !== deckFilter) return false;
      if (
        q &&
        !card.displayTerm.toLowerCase().includes(q) &&
        !card.translation.toLowerCase().includes(q) &&
        !(card.customNote ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [savedCards, deckSearch, deckFilter]);

  const remainingInSession = Math.max(0, cards.length - index);
  const progressPct =
    cards.length > 0
      ? Math.min(100, Math.round((Math.min(index, cards.length) / cards.length) * 100))
      : 100;

  return (
    <div className="space-y-8 max-w-3xl mx-auto">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Volver al inicio</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Tarjetas SRS
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Repasa tus palabras guardadas con repetición espaciada SM-2 o consulta todo tu mazo.
          </p>
        </div>

        {/* Segmented Mode Tabs */}
        <div
          role="tablist"
          aria-label="Secciones de tarjetas"
          className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] shadow-2xs self-start shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'session'}
            onClick={() => setActiveTab('session')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
              activeTab === 'session'
                ? 'bg-[var(--accent-primary)] text-white shadow-2xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Repasar hoy</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] tabular-nums ${
                activeTab === 'session'
                  ? 'bg-white/20 text-white'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              {remainingInSession}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'deck'}
            onClick={() => setActiveTab('deck')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
              activeTab === 'deck'
                ? 'bg-[var(--accent-primary)] text-white shadow-2xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <BookmarkCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Mis tarjetas</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] tabular-nums ${
                activeTab === 'deck'
                  ? 'bg-white/20 text-white'
                  : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              {savedCards.length}
            </span>
          </button>
        </div>
      </header>

      {activeTab === 'session' ? (
        <div className="space-y-6">
          {/* Session Controls & Progress */}
          {cards.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 min-w-[180px]">
                <div className="flex-1 h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent-primary)] rounded-full transition-all duration-300"
                    style={{ width: `${isFinished ? 100 : progressPct}%` }}
                  />
                </div>
                <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums shrink-0">
                  {isFinished
                    ? `${cards.length} / ${cards.length}`
                    : `${index + 1} de ${cards.length}`}
                </span>
              </div>

              <div className="flex items-center gap-2">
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
                  className="px-3 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] disabled:opacity-50"
                >
                  <option value="priority">Prioridad SM-2</option>
                  <option value="due">Próximo repaso</option>
                </select>
              </div>
            </div>
          )}

          {isFinished ? (
            <div className="surface-card p-10 md:p-14 text-center space-y-5 shadow-[var(--shadow-flashcard)]">
              <div className="w-14 h-14 rounded-2xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[var(--accent-primary)] flex items-center justify-center mx-auto">
                {reviewedCount > 0 ? (
                  <CheckCircle2 className="w-7 h-7" />
                ) : (
                  <Layers className="w-7 h-7" />
                )}
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-bold text-[var(--text-primary)]">
                  {reviewedCount > 0
                    ? '¡Sesión de repaso completada!'
                    : 'No tienes tarjetas pendientes ahora'}
                </h2>
                <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
                  {reviewedCount > 0
                    ? `Repasaste ${reviewedCount} tarjetas con ${Math.round(
                        (correctCount / reviewedCount) * 100
                      )}% de retención.${
                        promotedCount > 0
                          ? ` ${promotedCount} palabra(s) subieron a Dominada.`
                          : ''
                      }`
                    : 'Cuando guardes palabras desde el lector (botón «Guardar en tarjetas»), aparecerán aquí automáticamente para repasar.'}
                </p>
              </div>

              <div className="pt-2 flex flex-wrap justify-center gap-3">
                {savedCards.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('deck')}
                    className="px-5 py-2.5 rounded-xl border border-[var(--border-default)] hover:bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] transition-colors"
                  >
                    Ver mis {savedCards.length} tarjetas
                  </button>
                )}
                <Link
                  href="/texts"
                  className="px-5 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold transition-colors"
                >
                  Ir a Lecturas
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Main Studio Flashcard */}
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
                className="surface-card min-h-[340px] p-8 sm:p-12 md:p-14 flex flex-col items-center justify-center text-center cursor-pointer shadow-[var(--shadow-flashcard)] hover:border-[var(--border-strong)] transition-all space-y-5"
              >
                <span className="px-3 py-1 rounded-full bg-[var(--bg-subtle)] text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                  {currentCard.partOfSpeech || `Nivel ${currentCard.masteryLevel ?? 2}/5`}
                </span>

                <p
                  dir={currentCard.isRtl ? 'rtl' : 'ltr'}
                  className="font-reader text-4xl sm:text-5xl font-medium text-[var(--text-primary)] tracking-tight leading-tight"
                >
                  {currentCard.displayTerm}
                </p>

                <div className="flex items-center justify-center gap-2.5">
                  {currentCard.phonetic && (
                    <span className="text-sm font-mono text-[var(--text-muted)]">
                      {currentCard.phonetic}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      speakTerm(currentCard.displayTerm, currentCard.languageCode);
                    }}
                    aria-label="Escuchar pronunciación"
                    className="w-9 h-9 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft-surface)] hover:text-[var(--accent-text)] inline-flex items-center justify-center text-[var(--text-secondary)] transition-colors"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>

                {currentCard.example && (
                  <p
                    dir={currentCard.isRtl ? 'rtl' : 'ltr'}
                    className="font-reader text-base italic text-[var(--text-secondary)] pt-1 max-w-lg mx-auto leading-relaxed"
                  >
                    &ldquo;{currentCard.example}&rdquo;
                  </p>
                )}

                {flipped ? (
                  <div className="w-full pt-7 mt-4 border-t border-[var(--border-default)] space-y-3 popover-enter">
                    <p className="text-2xl sm:text-3xl font-bold text-[var(--accent-text)]">
                      {currentCard.translation || 'Sin traducción registrada'}
                    </p>
                    {currentCard.explanation && (
                      <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
                        {currentCard.explanation}
                      </p>
                    )}
                    {currentCard.customNote && (
                      <p className="text-xs text-[var(--text-secondary)] bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] inline-block px-3.5 py-2 rounded-xl">
                        Nota: {currentCard.customNote}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="pt-6">
                    <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-muted)]">
                      Toca la tarjeta o pulsa{' '}
                      <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-card)] border border-[var(--border-default)] text-[var(--text-primary)] font-mono text-[11px]">
                        Espacio
                      </kbd>{' '}
                      para ver la respuesta
                    </span>
                  </div>
                )}
              </div>

              {flipped && intervals && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleRate(1)}
                    className="flex flex-col items-center gap-1 px-4 py-3.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--state-error-border)] hover:bg-[var(--state-error-bg)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--state-error-text)] transition-all disabled:opacity-50"
                  >
                    <span>1 · Otra vez</span>
                    <span className="text-[11px] font-mono opacity-75">{intervals[1]}</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleRate(2)}
                    className="flex flex-col items-center gap-1 px-4 py-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-strong)] hover:bg-[var(--bg-card)] text-xs font-semibold text-[var(--text-primary)] transition-all disabled:opacity-50"
                  >
                    <span>2 · Difícil</span>
                    <span className="text-[11px] font-mono opacity-75">{intervals[2]}</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleRate(3)}
                    className="flex flex-col items-center gap-1 px-4 py-3.5 rounded-2xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] hover:bg-[var(--accent-soft-surface)] text-xs font-semibold text-[var(--accent-text)] transition-all disabled:opacity-50"
                  >
                    <span>3 · Bien</span>
                    <span className="text-[11px] font-mono opacity-80">{intervals[3]}</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleRate(4)}
                    className="flex flex-col items-center gap-1 px-4 py-3.5 rounded-2xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-xs font-semibold text-white shadow-xs transition-all disabled:opacity-50"
                  >
                    <span>4 · Fácil</span>
                    <span className="text-[11px] font-mono opacity-90">{intervals[4]}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        /* Saved Deck View */
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={deckSearch}
                onChange={(e) => setDeckSearch(e.target.value)}
                placeholder="Buscar palabra, traducción o nota..."
                aria-label="Buscar en mis tarjetas guardadas"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 focus:border-[var(--accent-primary)]"
              />
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] self-start">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'learning', label: 'Aprendiendo' },
                  { id: 'known', label: 'Dominadas' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setDeckFilter(item.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    deckFilter === item.id
                      ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {filteredDeck.length === 0 ? (
            <div className="surface-card p-10 text-center space-y-3">
              <Layers className="w-8 h-8 mx-auto text-[var(--text-faint)]" aria-hidden="true" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {savedCards.length === 0
                  ? 'Aún no has guardado ninguna tarjeta'
                  : 'No hay tarjetas que coincidan con tu búsqueda'}
              </p>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                Abre una lectura, toca cualquier palabra y pulsa «Guardar en tarjetas» para añadirla aquí.
              </p>
            </div>
          ) : (
            <div className="surface-card divide-y divide-[var(--border-default)] overflow-hidden">
              {filteredDeck.map((card) => {
                const level = (card.masteryLevel ?? (card.status === 'known' ? 5 : 2)) as MasteryLevel;
                const busy = updatingCardId === card.userVocabularyId;
                return (
                  <div
                    key={card.userVocabularyId}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[var(--bg-subtle)]/35 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          dir={card.isRtl ? 'rtl' : 'ltr'}
                          className="font-reader text-lg font-semibold text-[var(--text-primary)]"
                        >
                          {card.displayTerm}
                        </span>
                        {card.phonetic && (
                          <span className="text-xs font-mono text-[var(--text-muted)]">
                            {card.phonetic}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            card.status === 'known'
                              ? 'bg-[var(--state-success-bg)] text-[var(--state-success-text)]'
                              : 'bg-[var(--accent-soft-bg)] text-[var(--accent-text)]'
                          }`}
                        >
                          {level}/5 · {MASTERY_META[level].shortLabel}
                        </span>
                      </div>
                      <p className="text-sm text-[var(--text-secondary)]">
                        {card.translation || 'Sin traducción'}
                      </p>
                      {card.customNote && (
                        <p className="text-xs text-[var(--text-muted)]">
                          Nota: {card.customNote}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-[var(--text-muted)] mr-1 tabular-nums">
                        {formatNextReview(card.nextReviewAt, card.status)}
                      </span>
                      <button
                        type="button"
                        onClick={() => speakTerm(card.displayTerm, card.languageCode)}
                        aria-label={`Escuchar ${card.displayTerm}`}
                        className="p-2 rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--accent-text)] transition-colors"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                      {card.status === 'known' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleCardStatus(card, 3)}
                          title="Volver a repasar esta tarjeta"
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[var(--border-default)] hover:border-[var(--accent-primary)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--accent-text)] transition-colors disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Repasar</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleCardStatus(card, 5)}
                          title="Marcar palabra como dominada"
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[var(--state-success-bg)] border border-[var(--state-success-border)] text-xs font-semibold text-[var(--state-success-text)] hover:opacity-90 transition-opacity disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Dominada</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
