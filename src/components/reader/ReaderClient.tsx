'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Languages,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Pencil,
  Play,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  X,
} from 'lucide-react';
import { useAppShell } from '@/components/AppShellContext';
import {
  LessonAudioDock,
  type ReadingMode,
} from '@/components/reader/LessonAudioDock';
import {
  getVoiceLocale,
  getVoicesForLanguage,
  resolveVoiceForLanguage,
} from '@/lib/edgeVoices';
import {
  MASTERY_LEVELS,
  MASTERY_META,
  deriveMasteryLevel,
  masteryLevelToStatus,
  type MasteryLevel,
} from '@/lib/mastery';
import {
  findPageIndexForTime,
  findStartTimeMsForPage,
  paginateParagraphs,
} from '@/lib/readerPagination';
import {
  estimateSentenceTimings,
  estimateWordTimings,
  findActiveSentenceIndex,
  findActiveWordIndex,
  findWordStartMsForGlobalIndex,
  type SentenceTiming,
  type WordTiming,
} from '@/lib/sentenceTimings';
import {
  extractSentenceContext,
  isNoSpaceLanguage,
  normalizeTerm,
  splitIntoParagraphs,
  tokenizeParagraph,
} from '@/lib/tokenizer';
import { rankWordsInText } from '@/lib/wordPriority';
import type {
  AudioStatus,
  TextWithStats,
  VocabMapEntry,
  VocabStatus,
} from '@/types/domain';

interface ReaderClientProps {
  text: TextWithStats;
  initialVocabMap: Record<string, VocabMapEntry>;
  initialAudioUrl: string | null;
  preferredTtsVoice: string;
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

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ReaderClient({
  text,
  initialVocabMap,
  initialAudioUrl,
  preferredTtsVoice,
}: ReaderClientProps) {
  const { focusMode, setFocusMode, setDueCount, setStreakDays } = useAppShell();
  const [prioritize, setPrioritize] = useState(true);
  const [showKeywordsPanel, setShowKeywordsPanel] = useState(false);
  const [vocabMap, setVocabMap] =
    useState<Record<string, VocabMapEntry>>(initialVocabMap);
  const vocabMapRef = useRef<Record<string, VocabMapEntry>>(initialVocabMap);
  useEffect(() => {
    vocabMapRef.current = vocabMap;
  }, [vocabMap]);

  const [fontSize, setFontSize] = useState(20);
  const [selectedNormalized, setSelectedNormalized] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<VocabMapEntry | null>(null);
  const [selectedWordMeta, setSelectedWordMeta] = useState<{
    globalWordIndex?: number;
    contextSentence?: string;
  } | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);
  const [actionToast, setActionToast] = useState<{
    text: string;
    tone: 'success' | 'error';
  } | null>(null);
  const lookupSeqRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setActionToast({ text: message, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setActionToast(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Affective reading rating (feeds Krashen i+1 recommendation affinity)
  const [textRating, setTextRating] = useState<-1 | 1 | null>(
    text.user_rating ?? null
  );
  const [ratingSaving, setRatingSaving] = useState(false);

  const handleRateReading = useCallback(
    async (rating: 1 | -1) => {
      if (ratingSaving) return;
      const nextRating = textRating === rating ? null : rating;
      setRatingSaving(true);
      try {
        const res = await fetch(`/api/texts/${text.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userRating: nextRating }),
        });
        if (!res.ok) {
          showToast('No se pudo guardar tu valoración.', 'error');
          return;
        }
        setTextRating(nextRating);
        if (nextRating === 1) {
          showToast('¡Genial! Recomendaremos lecturas similares para ti');
        } else if (nextRating === -1) {
          showToast('Entendido. Evitaremos temas similares en el futuro');
        } else {
          showToast('Valoración eliminada');
        }
      } catch {
        showToast('Error de conexión al valorar la lectura.', 'error');
      } finally {
        setRatingSaving(false);
      }
    },
    [ratingSaving, textRating, text.id, showToast]
  );

  // Local override map synced with DB masteryLevel
  const masteryStorageKey = `vocaverso:mastery:${text.language_id}`;
  const [masteryOverrides, setMasteryOverrides] = useState<Record<string, MasteryLevel>>({});

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(masteryStorageKey);
        if (!raw) return;
        const parsed = JSON.parse(raw) as Record<string, MasteryLevel>;
        if (parsed && typeof parsed === 'object') {
          setMasteryOverrides(parsed);
        }
      } catch {
        // Ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [masteryStorageKey]);

  const getWordMasteryLevel = useCallback(
    (normalized: string, fallbackStatus: VocabStatus = 'new'): MasteryLevel => {
      const entry = vocabMap[normalized];
      if (entry?.masteryLevel && entry.masteryLevel >= 1 && entry.masteryLevel <= 5) {
        return entry.masteryLevel;
      }
      const override = masteryOverrides[normalized];
      if (override && override >= 1 && override <= 5) return override;
      return deriveMasteryLevel({
        status: entry?.status ?? fallbackStatus,
        repetitions: entry?.repetitions,
        interval_days: entry?.intervalDays,
      });
    },
    [vocabMap, masteryOverrides]
  );

  // Phrase / sentence selection floating popover
  const [selectedPhrase, setSelectedPhrase] = useState<{
    phrase: string;
    context: string;
    top: number;
    left: number;
    loading?: boolean;
    savingCard?: boolean;
    savedToCards?: boolean;
    translation?: string;
    explanation?: string | null;
    error?: string | null;
  } | null>(null);

  // Manual translation & note editing
  const [editingManual, setEditingManual] = useState(false);
  const [manualTranslation, setManualTranslation] = useState('');
  const [customNote, setCustomNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  // MS Edge TTS Audio Player state
  const voices = useMemo(
    () => getVoicesForLanguage(text.languageCode),
    [text.languageCode]
  );
  const [selectedVoice, setSelectedVoice] = useState(() =>
    resolveVoiceForLanguage(preferredTtsVoice, text.languageCode)
  );
  const [audioStatus, setAudioStatus] = useState<AudioStatus>(text.audio_status);
  const [audioUrl, setAudioUrl] = useState<string | null>(initialAudioUrl);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(text.audio_duration_seconds ?? 0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [browserSpeechActive, setBrowserSpeechActive] = useState(false);

  // Reading modes: default 'page'
  const readerModeStorageKey = 'vocaverso:readerMode';
  const timingsStorageKey = `vocaverso:timings:${text.id}`;
  const [readingMode, setReadingMode] = useState<ReadingMode>('page');
  const [currentPage, setCurrentPage] = useState(0);
  const [currentSentenceIdx, setCurrentSentenceIdx] = useState(0);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(true);

  // Initialize timings directly from DB (text.audio_timings) when available!
  const [exactTimings, setExactTimings] = useState<SentenceTiming[]>(() =>
    Array.isArray(text.audio_timings?.timings) ? text.audio_timings.timings : []
  );
  const [timingsSource, setTimingsSource] = useState<'exact' | 'estimated'>(() =>
    text.audio_timings?.timingsSource === 'exact' ? 'exact' : 'estimated'
  );
  const [exactWordTimings, setExactWordTimings] = useState<WordTiming[]>(() =>
    Array.isArray(text.audio_timings?.wordTimings) ? text.audio_timings.wordTimings : []
  );
  const [wordTimingsSource, setWordTimingsSource] = useState<'exact' | 'estimated'>(() =>
    text.audio_timings?.wordTimingsSource === 'exact' ? 'exact' : 'estimated'
  );
  const [activeWordIndex, setActiveWordIndex] = useState<number>(-1);
  const lastWordIdxRef = useRef<number>(-1);
  const [inlineSentenceTranslation, setInlineSentenceTranslation] = useState<{
    sentence: string;
    loading: boolean;
    text?: string;
    error?: string;
  } | null>(null);
  const activeSentenceRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const storedMode = window.localStorage.getItem(readerModeStorageKey);
        if (storedMode === 'scroll' || storedMode === 'page' || storedMode === 'sentence') {
          setReadingMode(storedMode);
        }
        // Only fall back to localStorage timings if DB had none
        if (exactTimings.length === 0) {
          const raw = window.localStorage.getItem(timingsStorageKey);
          if (!raw) return;
          const parsed = JSON.parse(raw) as {
            timings?: SentenceTiming[];
            source?: 'exact' | 'estimated';
            wordTimings?: WordTiming[];
            wordSource?: 'exact' | 'estimated';
          };
          if (Array.isArray(parsed?.timings) && parsed.timings.length > 0) {
            setExactTimings(parsed.timings);
            setTimingsSource(parsed.source === 'exact' ? 'exact' : 'estimated');
          }
          if (Array.isArray(parsed?.wordTimings) && parsed.wordTimings.length > 0) {
            setExactWordTimings(parsed.wordTimings);
            setWordTimingsSource(parsed.wordSource === 'exact' ? 'exact' : 'estimated');
          }
        }
      } catch {
        // Ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readerModeStorageKey, timingsStorageKey]);

  const activeTimings = useMemo<SentenceTiming[]>(() => {
    if (exactTimings.length > 0) return exactTimings;
    if (duration > 0) return estimateSentenceTimings(text.body, duration);
    return [];
  }, [exactTimings, duration, text.body]);

  const activeWordTimings = useMemo<WordTiming[]>(() => {
    if (exactWordTimings.length > 0) return exactWordTimings;
    return estimateWordTimings(activeTimings);
  }, [exactWordTimings, activeTimings]);

  const sentenceItems = useMemo<SentenceTiming[]>(() => {
    if (activeTimings.length > 0) return activeTimings;
    return estimateSentenceTimings(text.body, Math.max(10, text.word_count * 0.45));
  }, [activeTimings, text.body, text.word_count]);

  const activeSentenceIndex = useMemo(() => {
    if (activeTimings.length === 0) return -1;
    return findActiveSentenceIndex(activeTimings, currentTime * 1000);
  }, [activeTimings, currentTime]);

  useEffect(() => {
    if (readingMode !== 'sentence' || !isPlaying || activeSentenceIndex < 0) return;
    activeSentenceRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
  }, [readingMode, isPlaying, activeSentenceIndex]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const maxScrollPctRef = useRef(text.last_read_progress || 0);

  // High-precision (~16ms) word-by-word karaoke highlight loop while audio plays
  useEffect(() => {
    if (!isPlaying || audioStatus !== 'ready' || activeWordTimings.length === 0) {
      return;
    }
    let rafId = 0;
    const tick = () => {
      const el = audioRef.current;
      if (el) {
        const idx = findActiveWordIndex(activeWordTimings, el.currentTime * 1000);
        if (idx !== lastWordIdxRef.current) {
          lastWordIdxRef.current = idx;
          setActiveWordIndex(idx);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, audioStatus, activeWordTimings]);

  const isCjk = isNoSpaceLanguage(text.languageCode);

  const paragraphs = useMemo(() => {
    return splitIntoParagraphs(text.body).map((rawParagraph, pIndex) => ({
      pIndex,
      raw: rawParagraph,
      tokens: tokenizeParagraph(rawParagraph, text.languageCode),
    }));
  }, [text.body, text.languageCode]);

  const paragraphWordOffsets = useMemo(() => {
    const offsets: number[] = [];
    let cursor = 0;
    for (const para of paragraphs) {
      offsets.push(cursor);
      for (const tok of para.tokens) {
        if (tok.isWord) cursor += 1;
      }
    }
    return offsets;
  }, [paragraphs]);

  const sentenceWordOffsets = useMemo(() => {
    const offsets: number[] = [];
    let cursor = 0;
    for (const s of sentenceItems) {
      offsets.push(cursor);
      const toks = tokenizeParagraph(s.text, text.languageCode);
      for (const tok of toks) {
        if (tok.isWord) cursor += 1;
      }
    }
    return offsets;
  }, [sentenceItems, text.languageCode]);

  const pages = useMemo(
    () => paginateParagraphs(paragraphs, 180),
    [paragraphs]
  );
  const totalPages = Math.max(1, pages.length);
  const safeCurrentPage = Math.min(currentPage, totalPages - 1);

  const totalSentences = Math.max(1, sentenceItems.length);
  const safeSentenceIdx = Math.min(currentSentenceIdx, totalSentences - 1);
  const currentSentenceItem = sentenceItems[safeSentenceIdx] ?? null;

  const audioPageIndex = useMemo(
    () => findPageIndexForTime(pages, activeTimings, currentTime * 1000),
    [pages, activeTimings, currentTime]
  );

  const handleReadingModeChange = useCallback(
    (mode: ReadingMode) => {
      if (audioStatus === 'ready' && activeTimings.length > 0) {
        if (mode === 'page') {
          setCurrentPage(audioPageIndex);
        } else if (mode === 'sentence' && activeSentenceIndex >= 0) {
          setCurrentSentenceIdx(activeSentenceIndex);
          setInlineSentenceTranslation(null);
        }
      }
      setReadingMode(mode);
      setSelectedPhrase(null);
      try {
        window.localStorage.setItem(readerModeStorageKey, mode);
      } catch {
        // Ignore storage errors
      }
    },
    [readerModeStorageKey, audioStatus, activeTimings.length, audioPageIndex, activeSentenceIndex]
  );

  const lessonStats = useMemo(() => {
    const seen = new Set<string>();
    let newCount = 0;
    let learningCount = 0;
    let knownCount = 0;
    for (const para of paragraphs) {
      for (const tok of para.tokens) {
        if (!tok.isWord || seen.has(tok.normalized)) continue;
        seen.add(tok.normalized);
        const status: VocabStatus = vocabMap[tok.normalized]?.status ?? 'new';
        if (status === 'known') knownCount += 1;
        else if (status === 'learning') learningCount += 1;
        else newCount += 1;
      }
    }
    const total = Math.max(1, seen.size);
    return {
      newCount,
      learningCount,
      knownCount,
      total: seen.size,
      knownPct: Math.round((knownCount / total) * 100),
    };
  }, [paragraphs, vocabMap]);

  const rankedWords = useMemo(
    () =>
      rankWordsInText({
        body: text.body,
        languageCode: text.languageCode,
        vocabMap,
        limit: 10,
      }),
    [text.body, text.languageCode, vocabMap]
  );

  const highPrioritySet = useMemo(
    () =>
      new Set(
        rankedWords.filter((word) => word.tier === 'high').map((word) => word.normalizedTerm)
      ),
    [rankedWords]
  );

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Track reading progress for heartbeat (works across Page, Sentence, and Scroll modes)
  useEffect(() => {
    if (readingMode === 'page') {
      const pct = Math.round(((safeCurrentPage + 1) / totalPages) * 100);
      if (pct > maxScrollPctRef.current) maxScrollPctRef.current = pct;
    } else if (readingMode === 'sentence') {
      const pct = Math.round(((safeSentenceIdx + 1) / totalSentences) * 100);
      if (pct > maxScrollPctRef.current) maxScrollPctRef.current = pct;
    }
  }, [readingMode, safeCurrentPage, totalPages, safeSentenceIdx, totalSentences]);

  useEffect(() => {
    const onScroll = () => {
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) {
        maxScrollPctRef.current = Math.max(maxScrollPctRef.current, 100);
        return;
      }
      const pct = Math.min(100, Math.round((window.scrollY / docHeight) * 100));
      if (pct > maxScrollPctRef.current) {
        maxScrollPctRef.current = pct;
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Silent reading heartbeat every 30s while tab is visible
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void fetch(`/api/texts/${text.id}/heartbeat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seconds: 30,
          progress: maxScrollPctRef.current,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { streakDays?: number } | null) => {
          if (typeof data?.streakDays === 'number') {
            setStreakDays(data.streakDays);
          }
        })
        .catch(() => {});
    }, 30_000);

    return () => clearInterval(interval);
  }, [text.id, setStreakDays]);

  // Race-safe word lookup: never skips empty translations and never overwrites newer clicks
  const handleLookup = useCallback(
    async (
      rawTerm: string,
      contextSentence?: string,
      wordMeta?: { globalWordIndex?: number }
    ) => {
      const norm = normalizeTerm(rawTerm, text.languageCode);
      if (!norm) return;

      const reqId = ++lookupSeqRef.current;
      setSelectedNormalized(norm);
      setSelectedWordMeta({
        globalWordIndex: wordMeta?.globalWordIndex,
        contextSentence,
      });
      setEditingManual(false);
      setLookupError(null);
      setSelectedPhrase(null);
      setMobileInspectorOpen(true);

      // Instant local cache hit ONLY when we already have a non-empty translation
      const existing = vocabMapRef.current[norm];
      if (existing && existing.translation.trim().length > 0) {
        setSelectedEntry(existing);
        setManualTranslation(existing.translation);
        setCustomNote(existing.customNote ?? '');
        setLookupLoading(false);
        return;
      }

      // Show optimistic placeholder with displayTerm immediately while translating
      setSelectedEntry(
        existing ?? {
          userVocabularyId: '',
          vocabularyTermId: '',
          normalizedTerm: norm,
          displayTerm: rawTerm.trim(),
          status: 'new',
          masteryLevel: 1,
          customNote: null,
          translation: '',
          phonetic: null,
          partOfSpeech: null,
          explanation: null,
          example: contextSentence ?? null,
          source: 'mymemory',
        }
      );
      setLookupLoading(true);

      try {
        const res = await fetch('/api/vocabulary/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            term: rawTerm.trim(),
            languageId: text.language_id,
            contextSentence,
          }),
        });
        const data = await res.json();
        if (reqId !== lookupSeqRef.current) return;

        if (!res.ok) {
          setLookupError(data.error || 'No se pudo consultar la traducción.');
          return;
        }

        // Preserve any concurrent mastery/status update made while lookup was in flight
        const latestLocal = vocabMapRef.current[norm];
        const resolvedStatus: VocabStatus =
          latestLocal?.status ?? data.userVocabulary?.status ?? 'new';
        const resolvedMastery = deriveMasteryLevel({
          mastery_level:
            latestLocal?.masteryLevel ?? data.userVocabulary?.mastery_level,
          status: resolvedStatus,
          repetitions: data.userVocabulary?.repetitions,
          interval_days: data.userVocabulary?.interval_days,
        });
        const resolvedTranslation =
          latestLocal?.customTranslation?.trim() ||
          data.userVocabulary?.custom_translation?.trim() ||
          data.translation ||
          data.term?.cached_translation ||
          '';

        const entry: VocabMapEntry = {
          userVocabularyId:
            latestLocal?.userVocabularyId || data.userVocabulary?.id || '',
          vocabularyTermId: data.term?.id ?? latestLocal?.vocabularyTermId ?? '',
          normalizedTerm: data.term?.normalized_term ?? norm,
          displayTerm: data.term?.display_term ?? rawTerm.trim(),
          status: resolvedStatus,
          masteryLevel: resolvedMastery,
          customTranslation:
            latestLocal?.customTranslation ??
            data.userVocabulary?.custom_translation ??
            null,
          customNote:
            latestLocal?.customNote ?? data.userVocabulary?.custom_note ?? null,
          translation: resolvedTranslation,
          phonetic: data.term?.phonetic ?? null,
          partOfSpeech: data.term?.part_of_speech ?? null,
          explanation: data.term?.cached_explanation ?? null,
          example: data.term?.cached_example ?? contextSentence ?? null,
          source: data.term?.source ?? 'mymemory',
          easeFactor: data.userVocabulary?.ease_factor,
          intervalDays: data.userVocabulary?.interval_days,
          repetitions: data.userVocabulary?.repetitions,
        };

        setSelectedEntry(entry);
        setManualTranslation(entry.translation);
        setCustomNote(entry.customNote ?? '');
        setVocabMap((prev) => ({ ...prev, [entry.normalizedTerm]: entry }));
      } catch {
        if (reqId !== lookupSeqRef.current) return;
        setLookupError('Error de conexión al consultar el diccionario.');
      } finally {
        if (reqId === lookupSeqRef.current) {
          setLookupLoading(false);
        }
      }
    },
    [text.languageCode, text.language_id]
  );

  const handleMasteryChange = useCallback(
    async (
      level: MasteryLevel,
      target?: {
        normalizedTerm: string;
        displayTerm: string;
        translation?: string;
      }
    ) => {
      if (statusSaving) return;
      const normalized = target?.normalizedTerm ?? selectedEntry?.normalizedTerm;
      const displayTerm = target?.displayTerm ?? selectedEntry?.displayTerm;
      if (!normalized || !displayTerm) return;

      const existing =
        vocabMapRef.current[normalized] ??
        (selectedEntry?.normalizedTerm === normalized ? selectedEntry : undefined);
      const nextStatus: VocabStatus = masteryLevelToStatus(level);
      const incomingTranslation =
        target?.translation?.trim() || existing?.translation?.trim() || undefined;

      setStatusSaving(true);
      try {
        const res = await fetch('/api/vocabulary/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vocabularyTermId: existing?.vocabularyTermId || undefined,
            term: displayTerm,
            languageId: text.language_id,
            translation: incomingTranslation,
            status: nextStatus,
            masteryLevel: level,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'No se pudo guardar en tarjetas.', 'error');
          return;
        }

        setMasteryOverrides((prev) => {
          const next = { ...prev, [normalized]: level };
          try {
            window.localStorage.setItem(masteryStorageKey, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });

        const resolvedTranslation =
          data.translation ||
          data.term?.cached_translation ||
          existing?.translation ||
          incomingTranslation ||
          '';

        const updated: VocabMapEntry = {
          userVocabularyId:
            data.userVocabulary?.id ?? existing?.userVocabularyId ?? '',
          vocabularyTermId: data.term?.id ?? existing?.vocabularyTermId ?? '',
          normalizedTerm: normalized,
          displayTerm:
            existing?.displayTerm ?? data.term?.display_term ?? displayTerm,
          status: nextStatus,
          masteryLevel: level,
          customTranslation:
            data.userVocabulary?.custom_translation ??
            existing?.customTranslation ??
            null,
          customNote:
            existing?.customNote ?? data.userVocabulary?.custom_note ?? null,
          translation: resolvedTranslation,
          phonetic: existing?.phonetic ?? data.term?.phonetic ?? null,
          partOfSpeech:
            existing?.partOfSpeech ?? data.term?.part_of_speech ?? null,
          explanation:
            existing?.explanation ?? data.term?.cached_explanation ?? null,
          example: existing?.example ?? data.term?.cached_example ?? null,
          source: existing?.source ?? data.term?.source ?? 'manual',
          easeFactor: data.userVocabulary?.ease_factor ?? existing?.easeFactor,
          intervalDays:
            data.userVocabulary?.interval_days ?? existing?.intervalDays,
          repetitions: data.userVocabulary?.repetitions ?? existing?.repetitions,
        };

        setVocabMap((prev) => ({ ...prev, [normalized]: updated }));
        if (
          selectedNormalized === normalized ||
          selectedEntry?.normalizedTerm === normalized
        ) {
          setSelectedEntry(updated);
          setManualTranslation(updated.translation);
          setCustomNote(updated.customNote ?? '');
        }
        if (typeof data.dueCount === 'number') {
          setDueCount(data.dueCount);
        }

        if (nextStatus === 'learning') {
          showToast(`«${updated.displayTerm}» guardada en tus tarjetas SRS`);
        } else if (nextStatus === 'known') {
          showToast(`«${updated.displayTerm}» marcada como dominada`);
        } else {
          showToast(`«${updated.displayTerm}» marcada como nueva`);
        }
      } catch {
        showToast('Error de conexión al guardar la palabra.', 'error');
      } finally {
        setStatusSaving(false);
      }
    },
    [
      statusSaving,
      selectedEntry,
      selectedNormalized,
      text.language_id,
      masteryStorageKey,
      setDueCount,
      showToast,
    ]
  );

  // Keyboard shortcuts: 1-5 for mastery level, Escape to close overlays
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (selectedPhrase) {
          setSelectedPhrase(null);
          return;
        }
        if (mobileInspectorOpen) {
          setMobileInspectorOpen(false);
          return;
        }
        if (showKeywordsPanel) {
          setShowKeywordsPanel(false);
          return;
        }
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (selectedEntry && ['1', '2', '3', '4', '5'].includes(event.key)) {
        const level = Number(event.key) as MasteryLevel;
        void handleMasteryChange(level);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedEntry, selectedPhrase, mobileInspectorOpen, showKeywordsPanel, handleMasteryChange]);

  const handleSaveManualEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedEntry || savingNote) return;

    // Ensure the term exists in DB before patching note/custom translation
    let termId = selectedEntry.vocabularyTermId;
    if (!termId) {
      const resLookup = await fetch('/api/vocabulary/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          term: selectedEntry.displayTerm,
          languageId: text.language_id,
        }),
      });
      if (resLookup.ok) {
        const d = await resLookup.json();
        termId = d.term?.id ?? '';
      }
    }
    if (!termId) {
      showToast('No se pudo guardar la edición manual.', 'error');
      return;
    }

    setSavingNote(true);
    try {
      const res = await fetch('/api/vocabulary/note', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vocabularyTermId: termId,
          customNote: customNote.trim(),
          manualTranslation: manualTranslation.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'No se pudo guardar la edición.', 'error');
        return;
      }

      const nextTranslation =
        manualTranslation.trim() || selectedEntry.translation;
      const updated: VocabMapEntry = {
        ...selectedEntry,
        vocabularyTermId: termId,
        userVocabularyId:
          data.userVocabulary?.id ?? selectedEntry.userVocabularyId,
        translation: nextTranslation,
        customTranslation: data.customTranslation ?? null,
        customNote: customNote.trim() || null,
        source: data.customTranslation ? 'manual' : selectedEntry.source,
      };
      setSelectedEntry(updated);
      setVocabMap((prev) => ({ ...prev, [updated.normalizedTerm]: updated }));
      setEditingManual(false);
      showToast('Traducción y nota guardadas');
    } catch {
      showToast('Error de conexión al guardar la nota.', 'error');
    } finally {
      setSavingNote(false);
    }
  };

  // Multi-word phrase selection popover
  const handleMouseUpPhrase = () => {
    if (typeof window === 'undefined') return;
    const selection = window.getSelection();
    const raw = selection?.toString().trim() ?? '';
    if (!raw || raw.length > 280) {
      return;
    }
    const wordParts = raw.split(/\s+/).filter(Boolean);
    if (wordParts.length >= 2 || (isCjk && raw.length >= 2 && raw.length <= 40)) {
      let top = 16;
      let left = 16;
      const articleRect = articleRef.current?.getBoundingClientRect();
      if (selection && selection.rangeCount > 0 && articleRect) {
        const rangeRect = selection.getRangeAt(0).getBoundingClientRect();
        top = Math.max(16, rangeRect.bottom - articleRect.top + 10);
        const maxLeft = Math.max(12, articleRect.width - 348);
        left = Math.min(Math.max(12, rangeRect.left - articleRect.left), maxLeft);
      }

      setSelectedPhrase({
        phrase: raw,
        context: raw,
        top,
        left,
        loading: false,
      });
    }
  };

  const handleTranslateInlinePhrase = async () => {
    if (!selectedPhrase || selectedPhrase.loading) return;
    const targetPhrase = selectedPhrase.phrase;
    setSelectedPhrase((prev) =>
      prev ? { ...prev, loading: true, error: null } : null
    );
    try {
      const res = await fetch('/api/vocabulary/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          term: targetPhrase,
          languageId: text.language_id,
          contextSentence: targetPhrase,
        }),
      });
      const data = await res.json();
      const translated =
        data?.translation || data?.term?.cached_translation || '';
      if (!res.ok || !translated) {
        setSelectedPhrase((prev) =>
          prev?.phrase === targetPhrase
            ? {
                ...prev,
                loading: false,
                error: data?.error || 'No se pudo traducir esta frase.',
              }
            : prev
        );
        return;
      }

      setSelectedPhrase((prev) =>
        prev?.phrase === targetPhrase
          ? {
              ...prev,
              loading: false,
              translation: translated,
              explanation: data.term?.cached_explanation ?? null,
            }
          : prev
      );

      // Sync short phrases into side inspector too
      if (data.term?.id) {
        const entry: VocabMapEntry = {
          userVocabularyId: data.userVocabulary?.id ?? '',
          vocabularyTermId: data.term.id,
          normalizedTerm: data.term.normalized_term,
          displayTerm: data.term.display_term,
          status: data.userVocabulary?.status ?? 'new',
          masteryLevel: deriveMasteryLevel({
            mastery_level: data.userVocabulary?.mastery_level,
            status: data.userVocabulary?.status ?? 'new',
          }),
          customNote: data.userVocabulary?.custom_note ?? null,
          translation: translated,
          phonetic: data.term.phonetic,
          partOfSpeech: data.term.part_of_speech,
          explanation: data.term.cached_explanation,
          example: data.term.cached_example,
          source: data.term.source,
        };
        setSelectedNormalized(entry.normalizedTerm);
        setSelectedEntry(entry);
        setManualTranslation(entry.translation);
        setCustomNote(entry.customNote ?? '');
      }
    } catch {
      setSelectedPhrase((prev) =>
        prev?.phrase === targetPhrase
          ? { ...prev, loading: false, error: 'Error de conexión al traducir.' }
          : prev
      );
    }
  };

  const handleSavePhraseToCards = async () => {
    if (!selectedPhrase || selectedPhrase.savingCard) return;
    const phrase = selectedPhrase.phrase.slice(0, 155).trim();
    const norm = normalizeTerm(phrase, text.languageCode);
    if (!norm) return;

    setSelectedPhrase((prev) => (prev ? { ...prev, savingCard: true } : null));
    await handleMasteryChange(2, {
      normalizedTerm: norm,
      displayTerm: phrase,
      translation: selectedPhrase.translation,
    });
    setSelectedPhrase((prev) =>
      prev ? { ...prev, savingCard: false, savedToCards: true } : null
    );
  };

  const speakWord = (word: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(word);
    utterance.lang = getVoiceLocale(
      selectedVoice,
      SPEECH_LOCALES[text.languageCode] ?? text.languageCode
    );
    window.speechSynthesis.speak(utterance);
  };

  const toggleBrowserFallbackSpeech = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (browserSpeechActive) {
      window.speechSynthesis.cancel();
      setBrowserSpeechActive(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.body);
    utterance.lang = getVoiceLocale(
      selectedVoice,
      SPEECH_LOCALES[text.languageCode] ?? text.languageCode
    );
    utterance.rate = playbackRate;
    utterance.onend = () => setBrowserSpeechActive(false);
    utterance.onerror = () => setBrowserSpeechActive(false);
    setBrowserSpeechActive(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleGenerateAudio = async (force = false) => {
    setAudioStatus('generating');
    setAudioError(null);
    try {
      const res = await fetch(`/api/texts/${text.id}/audio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voice: selectedVoice, force }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAudioStatus('failed');
        setAudioError(
          data.error ||
            'No se pudo generar el audio con MS Edge TTS. Reintenta o usa la voz local.'
        );
        return;
      }
      setAudioUrl(
        `${data.audioUrl}${data.audioUrl.includes('?') ? '&' : '?'}t=${Date.now()}`
      );
      setDuration(data.durationSeconds ?? 0);
      setCurrentTime(0);
      setActiveWordIndex(-1);
      lastWordIdxRef.current = -1;
      setAudioStatus('ready');
      if (Array.isArray(data.timings) && data.timings.length > 0) {
        const src = data.timingsSource === 'exact' ? 'exact' : 'estimated';
        const wordList = Array.isArray(data.wordTimings)
          ? (data.wordTimings as WordTiming[])
          : [];
        const wordSrc =
          data.wordTimingsSource === 'exact' ? 'exact' : 'estimated';
        setExactTimings(data.timings as SentenceTiming[]);
        setTimingsSource(src);
        setExactWordTimings(wordList);
        setWordTimingsSource(wordSrc);
        try {
          window.localStorage.setItem(
            timingsStorageKey,
            JSON.stringify({
              timings: data.timings,
              source: src,
              wordTimings: wordList,
              wordSource: wordSrc,
            })
          );
        } catch {
          // Ignore storage quota errors
        }
      }
      showToast('Audio neuronal listo y sincronizado');
    } catch {
      setAudioStatus('failed');
      setAudioError('Error de conexión al generar el audio TTS.');
    }
  };

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      await el.play();
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const skipAudio = (delta: number) => {
    const el = audioRef.current;
    if (!el) return;
    const next = Math.max(
      0,
      Math.min(el.duration || duration, el.currentTime + delta)
    );
    el.currentTime = next;
    setCurrentTime(next);
  };

  const handleRateChange = (rate: number) => {
    setPlaybackRate(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  };

  const handleSeekAudio = (seconds: number) => {
    const el = audioRef.current;
    const clamped = Math.max(
      0,
      Math.min(el?.duration || duration || seconds, seconds)
    );
    if (el) {
      el.currentTime = clamped;
    }
    setCurrentTime(clamped);
    if (activeWordTimings.length > 0) {
      const idx = findActiveWordIndex(activeWordTimings, clamped * 1000);
      setActiveWordIndex(idx);
    }
  };

  const seekAudioToMs = useCallback(
    (targetMs: number, autoPlay = false) => {
      const clampedSec = Math.max(0, targetMs / 1000);
      const el = audioRef.current;
      if (el) {
        const maxSec =
          Number.isFinite(el.duration) && el.duration > 0
            ? el.duration
            : duration;
        el.currentTime = maxSec > 0 ? Math.min(maxSec, clampedSec) : clampedSec;
        if (autoPlay && el.paused) {
          void el.play().then(() => setIsPlaying(true)).catch(() => {});
        }
      }
      setCurrentTime(clampedSec);
      if (activeWordTimings.length > 0) {
        const idx = findActiveWordIndex(activeWordTimings, clampedSec * 1000);
        setActiveWordIndex(idx);
      }
    },
    [duration, activeWordTimings]
  );

  const goToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(0, Math.min(totalPages - 1, nextPage));
      setCurrentPage(clamped);
      setSelectedPhrase(null);
      if (audioStatus === 'ready' && activeTimings.length > 0) {
        const targetMs = findStartTimeMsForPage(pages, clamped, activeTimings);
        seekAudioToMs(targetMs, false);
      }
    },
    [totalPages, audioStatus, activeTimings, pages, seekAudioToMs]
  );

  const goToSentence = useCallback(
    (nextIdx: number, autoPlay = false) => {
      const clamped = Math.max(0, Math.min(totalSentences - 1, nextIdx));
      setCurrentSentenceIdx(clamped);
      setInlineSentenceTranslation(null);
      setSelectedPhrase(null);
      if (audioStatus === 'ready' && sentenceItems[clamped]) {
        seekAudioToMs(sentenceItems[clamped].startMs, autoPlay);
      }
    },
    [totalSentences, audioStatus, sentenceItems, seekAudioToMs]
  );

  const readFromWord = useCallback(
    (
      globalWordIndex: number | undefined,
      displayTerm: string,
      fallbackSentence?: string
    ) => {
      if (audioStatus === 'ready' && activeWordTimings.length > 0) {
        const fallbackMs =
          fallbackSentence && activeTimings.length > 0
            ? (activeTimings.find((t) =>
                t.text
                  .toLowerCase()
                  .includes(fallbackSentence.trim().slice(0, 24).toLowerCase())
              )?.startMs ?? 0)
            : 0;
        const targetMs = findWordStartMsForGlobalIndex(
          activeWordTimings,
          globalWordIndex ?? 0,
          displayTerm,
          fallbackMs
        );
        seekAudioToMs(targetMs, true);
        return;
      }
      speakWord(fallbackSentence || displayTerm);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [audioStatus, activeWordTimings, activeTimings, seekAudioToMs]
  );

  const readFromPhrase = useCallback(
    (phrase: string) => {
      const clean = phrase.trim();
      if (!clean) return;
      if (audioStatus === 'ready' && activeWordTimings.length > 0) {
        const firstTokens = clean
          .split(/\s+/)
          .map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''))
          .filter(Boolean);
        let matchIdx = -1;
        if (firstTokens.length > 0) {
          for (let i = 0; i < activeWordTimings.length; i += 1) {
            const w0 = activeWordTimings[i].text
              .toLowerCase()
              .replace(/[^\p{L}\p{N}]+/gu, '');
            if (w0 !== firstTokens[0]) continue;
            const secondOk =
              firstTokens.length < 2 ||
              activeWordTimings[i + 1]?.text
                .toLowerCase()
                .replace(/[^\p{L}\p{N}]+/gu, '') === firstTokens[1];
            if (secondOk) {
              matchIdx = i;
              break;
            }
          }
        }
        if (matchIdx >= 0) {
          seekAudioToMs(activeWordTimings[matchIdx].startMs, true);
          return;
        }
      }
      speakWord(clean);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [audioStatus, activeWordTimings, seekAudioToMs]
  );

  const handleAudioTimeUpdate = (el: HTMLAudioElement) => {
    const nextSec = el.currentTime;
    const nextMs = nextSec * 1000;

    if (
      readingMode === 'sentence' &&
      !el.paused &&
      currentSentenceItem &&
      activeTimings.length > 0
    ) {
      if (loopEnabled && nextMs >= currentSentenceItem.endMs) {
        el.currentTime = Math.max(0, currentSentenceItem.startMs / 1000);
        setCurrentTime(el.currentTime);
        return;
      }
      if (autoAdvance) {
        const idx = findActiveSentenceIndex(activeTimings, nextMs);
        if (idx >= 0 && idx !== currentSentenceIdx) {
          setCurrentSentenceIdx(idx);
          setInlineSentenceTranslation(null);
        }
      } else if (nextMs >= currentSentenceItem.endMs) {
        el.pause();
        setIsPlaying(false);
        return;
      }
    } else if (
      readingMode === 'page' &&
      !el.paused &&
      activeTimings.length > 0
    ) {
      const targetPage = findPageIndexForTime(pages, activeTimings, nextMs);
      if (targetPage !== currentPage) {
        if (autoAdvance) {
          setCurrentPage(targetPage);
        } else {
          el.pause();
          setIsPlaying(false);
          return;
        }
      }
    }

    setCurrentTime(nextSec);
  };

  const handlePlaySentence = (item: SentenceTiming) => {
    if (audioStatus === 'ready' && audioRef.current) {
      seekAudioToMs(item.startMs, true);
      return;
    }
    speakWord(item.text);
  };

  // Fixed: reads data.translation || data.term?.cached_translation and supports full sentences!
  const handleTranslateCurrentSentence = async (sentence: string) => {
    const clean = sentence.trim();
    if (!clean) return;
    setInlineSentenceTranslation({ sentence: clean, loading: true });
    try {
      const res = await fetch('/api/vocabulary/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          term: clean.slice(0, 480),
          languageId: text.language_id,
          contextSentence: clean.slice(0, 500),
        }),
      });
      const data = await res.json();
      const translated =
        data?.translation || data?.term?.cached_translation || '';
      if (!res.ok || !translated) {
        setInlineSentenceTranslation({
          sentence: clean,
          loading: false,
          error: data?.error || 'No se pudo traducir la oración.',
        });
        return;
      }
      setInlineSentenceTranslation({
        sentence: clean,
        loading: false,
        text: translated,
      });
    } catch {
      setInlineSentenceTranslation({
        sentence: clean,
        loading: false,
        error: 'Error de conexión al traducir.',
      });
    }
  };

  // Keyboard arrow navigation for Page and Sentence modes
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (readingMode === 'page') {
        if (e.key === 'ArrowRight') {
          goToPage(safeCurrentPage + 1);
        } else if (e.key === 'ArrowLeft') {
          goToPage(safeCurrentPage - 1);
        }
      } else if (readingMode === 'sentence') {
        if (e.key === 'ArrowRight') {
          goToSentence(safeSentenceIdx + 1, false);
        } else if (e.key === 'ArrowLeft') {
          goToSentence(safeSentenceIdx - 1, false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readingMode, safeCurrentPage, safeSentenceIdx, goToPage, goToSentence]);

  // Shared Inspector Body (used in sticky right column on desktop AND slide-up sheet on mobile)
  const renderWordInspectorContent = (isMobileSheet = false) => {
    if (!selectedEntry) {
      return (
        <div className="py-12 px-4 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-muted)] flex items-center justify-center mx-auto">
            <Languages className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Toca cualquier palabra del texto
            </p>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed max-w-[240px] mx-auto">
              Verás su traducción al instante, podrás escucharla y guardarla en tus tarjetas SRS con un toque.
            </p>
          </div>
        </div>
      );
    }

    const currentLevel = getWordMasteryLevel(
      selectedEntry.normalizedTerm,
      selectedEntry.status
    );
    const isInFlashcards = selectedEntry.status === 'learning';
    const isMastered = selectedEntry.status === 'known';

    return (
      <div className="space-y-5">
        {/* Word Title & Quick Audio/Edit Actions */}
        <div className="space-y-3 pb-4 border-b border-[var(--border-default)]">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <h2
                dir={text.isRtl ? 'rtl' : 'ltr'}
                className="font-reader text-2xl font-semibold text-[var(--text-primary)] break-normal leading-tight"
              >
                {selectedEntry.displayTerm}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                {selectedEntry.phonetic && (
                  <span className="font-mono">{selectedEntry.phonetic}</span>
                )}
                {selectedEntry.partOfSpeech && (
                  <span className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[11px] font-medium">
                    {selectedEntry.partOfSpeech}
                  </span>
                )}
              </div>
            </div>

            {isMobileSheet && (
              <button
                type="button"
                onClick={() => setMobileInspectorOpen(false)}
                aria-label="Cerrar panel de traducción"
                className="w-8 h-8 rounded-xl bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => speakWord(selectedEntry.displayTerm)}
              title="Escuchar pronunciación"
              aria-label="Escuchar pronunciación"
              className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft-surface)] hover:text-[var(--accent-text)] text-[11px] font-semibold text-[var(--text-secondary)] whitespace-nowrap transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Oír</span>
            </button>
            <button
              type="button"
              data-testid="read-from-word-btn"
              onClick={() =>
                readFromWord(
                  selectedWordMeta?.globalWordIndex,
                  selectedEntry.displayTerm,
                  selectedWordMeta?.contextSentence
                )
              }
              title="Reproducir audio desde esta palabra"
              aria-label={`Leer desde ${selectedEntry.displayTerm}`}
              className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft-surface)] hover:text-[var(--accent-text)] text-[11px] font-semibold text-[var(--text-secondary)] whitespace-nowrap transition-colors"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>Leer aquí</span>
            </button>
            <button
              type="button"
              onClick={() => setEditingManual((v) => !v)}
              title="Editar traducción o nota"
              aria-label="Editar traducción o nota personal"
              className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl text-[11px] font-semibold whitespace-nowrap transition-colors ${
                editingManual
                  ? 'bg-[var(--accent-soft-bg)] text-[var(--accent-text)] border border-[var(--accent-soft-border)]'
                  : 'bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft-surface)] hover:text-[var(--accent-text)] text-[var(--text-secondary)]'
              }`}
            >
              <Pencil className="w-3 h-3" />
              <span>Editar</span>
            </button>
          </div>
        </div>

        {/* Translation / Loading / Edit Form */}
        {lookupLoading ? (
          <div className="py-8 flex flex-col items-center justify-center gap-2.5 text-xs text-[var(--text-muted)]">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--accent-primary)]" />
            <span>Traduciendo…</span>
          </div>
        ) : lookupError ? (
          <div className="p-3.5 rounded-xl bg-[var(--state-error-bg)] border border-[var(--state-error-border)] text-xs text-[var(--state-error-text)] space-y-2">
            <p>{lookupError}</p>
            <button
              type="button"
              onClick={() =>
                void handleLookup(
                  selectedEntry.displayTerm,
                  selectedWordMeta?.contextSentence,
                  { globalWordIndex: selectedWordMeta?.globalWordIndex }
                )
              }
              className="font-semibold underline"
            >
              Reintentar traducción
            </button>
          </div>
        ) : editingManual ? (
          <form onSubmit={handleSaveManualEdit} className="space-y-3.5">
            <div>
              <label
                htmlFor={isMobileSheet ? 'mobile-manual-translation' : 'drawer-manual-translation'}
                className="block text-xs font-medium text-[var(--text-muted)] mb-1.5"
              >
                Tu traducción
              </label>
              <input
                id={isMobileSheet ? 'mobile-manual-translation' : 'drawer-manual-translation'}
                type="text"
                value={manualTranslation}
                onChange={(e) => setManualTranslation(e.target.value)}
                placeholder="Escribe la traducción que prefieras..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 focus:border-[var(--accent-primary)]"
              />
            </div>
            <div>
              <label
                htmlFor={isMobileSheet ? 'mobile-custom-note' : 'drawer-custom-note'}
                className="block text-xs font-medium text-[var(--text-muted)] mb-1.5"
              >
                Nota personal (visible en tarjetas SRS)
              </label>
              <textarea
                id={isMobileSheet ? 'mobile-custom-note' : 'drawer-custom-note'}
                rows={3}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="Ej. Se usa en contextos formales..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 focus:border-[var(--accent-primary)]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingManual(false)}
                className="px-3.5 py-2 rounded-xl border border-[var(--border-default)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingNote}
                className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold disabled:opacity-60"
              >
                {savingNote ? 'Guardando…' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] space-y-1">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-[var(--accent-text)]">
                Traducción
              </p>
              <p className="text-lg font-bold text-[var(--text-primary)] leading-snug">
                {selectedEntry.translation || 'Sin traducción automática'}
              </p>
            </div>

            {selectedEntry.explanation && (
              <div className="space-y-1">
                <p className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-semibold">
                  Definición
                </p>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {selectedEntry.explanation}
                </p>
              </div>
            )}

            {selectedEntry.example && (
              <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)]/70 border border-[var(--border-default)]">
                <p
                  dir={text.isRtl ? 'rtl' : 'ltr'}
                  className="font-reader text-sm italic text-[var(--text-secondary)] leading-relaxed"
                >
                  &ldquo;{selectedEntry.example}&rdquo;
                </p>
              </div>
            )}

            {selectedEntry.customNote && (
              <div className="p-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)]">
                <p className="text-[11px] text-[var(--text-muted)] font-semibold mb-0.5">
                  Tu nota
                </p>
                <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                  {selectedEntry.customNote}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Explicit Primary Flashcard CTA + Quick Mastered Button */}
        <div className="pt-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {isInFlashcards ? (
              <Link
                href="/review"
                data-testid="saved-in-flashcards-badge"
                className="flex-1 min-w-[155px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[var(--accent-text)] hover:bg-[var(--accent-soft-surface)] text-xs font-semibold whitespace-nowrap transition-colors"
              >
                <BookmarkCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>En tus tarjetas SRS</span>
              </Link>
            ) : (
              <button
                type="button"
                disabled={statusSaving}
                data-testid="save-to-flashcards-btn"
                onClick={() => void handleMasteryChange(2)}
                className="flex-1 min-w-[155px] inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] active:scale-[0.98] disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shadow-xs transition-all"
              >
                {statusSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <BookmarkPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>Guardar en tarjetas</span>
              </button>
            )}

            <button
              type="button"
              disabled={statusSaving}
              onClick={() => void handleMasteryChange(isMastered ? 3 : 5)}
              title={isMastered ? 'Mover de nuevo a aprendizaje' : 'Marcar como palabra dominada'}
              className={`px-3 py-2.5 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors disabled:opacity-60 shrink-0 ${
                isMastered
                  ? 'bg-[var(--state-success-bg)] border-[var(--state-success-border)] text-[var(--state-success-text)]'
                  : 'bg-[var(--bg-card)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isMastered ? 'Dominada ✓' : 'Ya la sé'}
            </button>
          </div>

          {/* 1–5 Mastery Granular Selector */}
          <div className="pt-3 border-t border-[var(--border-default)] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-muted)] font-medium">
                Nivel de dominio (1–5)
              </span>
              <span className="font-semibold text-[var(--accent-text)] tabular-nums">
                {currentLevel}/5 · {MASTERY_META[currentLevel].shortLabel}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {MASTERY_LEVELS.map((lvl) => {
                const active = currentLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    disabled={statusSaving}
                    title={MASTERY_META[lvl].label}
                    aria-label={`Nivel ${lvl}: ${MASTERY_META[lvl].label}`}
                    aria-pressed={active}
                    onClick={() => void handleMasteryChange(lvl)}
                    className={`py-2 rounded-xl text-xs font-semibold border transition-all ${
                      active
                        ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white shadow-2xs'
                        : 'bg-[var(--bg-canvas)] border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {lvl}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Niveles 2–4 se guardan automáticamente en tus tarjetas SRS.
            </p>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-40 md:pb-28">
      {/* Always-mounted audio element so playback persists seamlessly across modes */}
      {audioStatus === 'ready' && audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          loop={loopEnabled && readingMode !== 'sentence'}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setDuration(el.duration);
            }
            el.playbackRate = playbackRate;
          }}
          onTimeUpdate={(e) => handleAudioTimeUpdate(e.currentTarget)}
          onEnded={() => {
            if (!loopEnabled) setIsPlaying(false);
          }}
          onPause={() => setIsPlaying(false)}
          onPlay={() => setIsPlaying(true)}
        />
      )}

      {/* Subtle Floating Action Toast */}
      {actionToast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-5 right-5 z-50 popover-enter inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-semibold shadow-[var(--shadow-modal)] ${
            actionToast.tone === 'error'
              ? 'bg-[var(--state-error-bg)] border-[var(--state-error-border)] text-[var(--state-error-text)]'
              : 'bg-[var(--bg-card)] border-[var(--border-strong)] text-[var(--text-primary)]'
          }`}
        >
          {actionToast.tone === 'success' && (
            <Check className="w-4 h-4 text-[var(--state-success-text)] shrink-0" />
          )}
          <span>{actionToast.text}</span>
        </div>
      )}

      {/* Clean Editorial Reader Header (Figma v2) */}
      <header className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="eyebrow-label">Lecturas / Biblioteca / Lector</span>
          <span className="px-3 py-1 rounded-full bg-[var(--bg-card)] border border-[var(--border-default)] text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--text-primary)]">
            {text.languageName} / {text.level}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <Link
              href="/texts"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Lecturas</span>
            </Link>

            <div className="min-w-0">
              <h1
                dir={text.isRtl ? 'rtl' : 'ltr'}
                className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)] truncate"
              >
                {text.title}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-muted)] tabular-nums">
                {text.is_suggested && (
                  <span
                    data-testid="reader-suggested-badge"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[11px] font-semibold text-[var(--accent-text)]"
                  >
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    <span>Lectura sugerida</span>
                  </span>
                )}
                <span>
                  {text.languageName} · {text.level}
                </span>
                <span>·</span>
                <span>{lessonStats.newCount} nuevas</span>
                <span>·</span>
                <span className="text-[var(--accent-text)] font-medium">
                  {lessonStats.learningCount} en tarjetas
                </span>
                <span>·</span>
                <span className="text-[var(--state-success-text)] font-medium">
                  {lessonStats.knownPct}% conocidas
                </span>
                {text.source_url && (
                  <>
                    <span>·</span>
                    <a
                      href={text.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
                    >
                      <span>Fuente</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Minimalist Reader Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowKeywordsPanel((v) => !v)}
              aria-expanded={showKeywordsPanel}
              data-testid="prioritize-toggle"
              className={`inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border text-xs font-semibold transition-colors ${
                showKeywordsPanel
                  ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                  : 'bg-[var(--bg-card)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Claves</span>
            </button>

            <div className="inline-flex items-center rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] overflow-hidden">
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.max(16, s - 2))}
                aria-label="Reducir tamaño de texto"
                className="w-9 h-9 hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)] transition-colors"
              >
                A-
              </button>
              <span className="w-px h-4 bg-[var(--border-default)]" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.min(28, s + 2))}
                aria-label="Aumentar tamaño de texto"
                className="w-9 h-9 hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)] transition-colors"
              >
                A+
              </button>
            </div>

            <button
              type="button"
              onClick={() => setFocusMode(!focusMode)}
              data-testid="focus-mode-toggle"
              aria-pressed={focusMode}
              className={`inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border text-xs font-semibold transition-colors ${
                focusMode
                  ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                  : 'bg-[var(--bg-card)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {focusMode ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Salir Focus</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Focus</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Hairline Lesson Vocabulary Progress Bar */}
        <div className="w-full h-1 rounded-full bg-[var(--border-default)]/70 overflow-hidden">
          <div
            className="h-full bg-[var(--accent-primary)] rounded-full transition-all duration-300"
            style={{ width: `${lessonStats.knownPct}%` }}
          />
        </div>

        {/* Collapsible Keywords & Highlight Options Drawer (kept out of the way by default!) */}
        {showKeywordsPanel && (
          <section
            aria-label="Palabras clave del texto"
            className="surface-card p-4 sm:p-5 space-y-3 popover-enter"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <span>Palabras clave de esta lectura</span>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={prioritize}
                  onChange={(e) => setPrioritize(e.target.checked)}
                  className="rounded accent-[var(--accent-primary)]"
                />
                <span>Subrayar palabras prioritarias</span>
              </label>
            </div>

            {rankedWords.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {rankedWords.map((word) => (
                  <button
                    key={word.normalizedTerm}
                    type="button"
                    onClick={() =>
                      void handleLookup(
                        word.displayTerm,
                        extractSentenceContext(text.body, word.displayTerm)
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors hover:border-[var(--accent-primary)] ${
                      word.tier === 'high'
                        ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                        : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-primary)]'
                    }`}
                  >
                    <span>{word.displayTerm}</span>
                    <span className="text-[10px] opacity-70 tabular-nums">
                      ×{word.frequency}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[var(--text-muted)]">
                Ya conoces casi todas las palabras clave de este texto.
              </p>
            )}
          </section>
        )}
      </header>

      {/* Main Spacious Studio Split: Reading Canvas + Sticky Word Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-start">
        <article
          ref={articleRef}
          onMouseUp={handleMouseUpPhrase}
          onTouchEnd={handleMouseUpPhrase}
          dir={text.isRtl ? 'rtl' : 'ltr'}
          lang={text.languageCode}
          className="relative lg:col-span-8 surface-card p-6 sm:p-10 md:p-12"
        >
          {/* Floating Phrase / Sentence Selection Popover (desktop) */}
          {selectedPhrase && (
            <div
              dir="ltr"
              role="dialog"
              aria-label="Traducción de la frase seleccionada"
              data-testid="phrase-translation-popover"
              style={{
                top: `${Math.max(12, selectedPhrase.top)}px`,
                left: `${Math.max(12, selectedPhrase.left)}px`,
              }}
              className="hidden sm:block popover-enter absolute z-30 w-80 max-w-[calc(100%-24px)] bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-2xl shadow-[var(--shadow-modal)] p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-reader text-sm text-[var(--text-primary)] font-medium leading-snug line-clamp-3">
                  &ldquo;{selectedPhrase.phrase}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedPhrase(null)}
                  aria-label="Cerrar traducción de frase"
                  className="p-1 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {selectedPhrase.error && (
                <p className="text-xs text-[var(--state-error-text)]">
                  {selectedPhrase.error}
                </p>
              )}

              {selectedPhrase.translation ? (
                <div className="space-y-2.5">
                  <div className="p-3 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] space-y-1">
                    <p className="text-[10px] uppercase tracking-wider font-semibold text-[var(--accent-text)]">
                      Traducción
                    </p>
                    <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                      {selectedPhrase.translation}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={selectedPhrase.savingCard || selectedPhrase.savedToCards}
                      onClick={() => void handleSavePhraseToCards()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-70 text-white text-xs font-semibold transition-colors"
                    >
                      {selectedPhrase.savedToCards ? (
                        <>
                          <BookmarkCheck className="w-3.5 h-3.5" />
                          <span>Guardada</span>
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="w-3.5 h-3.5" />
                          <span>Guardar tarjeta</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => readFromPhrase(selectedPhrase.phrase)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)] transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current text-[var(--accent-primary)]" />
                      <span>Leer</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={selectedPhrase.loading}
                    onClick={() => void handleTranslateInlinePhrase()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white text-xs font-semibold transition-all"
                  >
                    {selectedPhrase.loading && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>
                      {selectedPhrase.loading ? 'Traduciendo…' : 'Traducir frase'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => readFromPhrase(selectedPhrase.phrase)}
                    title="Leer desde aquí"
                    aria-label="Leer desde esta frase"
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--border-default)] text-xs font-semibold text-[var(--text-secondary)] shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current text-[var(--accent-primary)]" aria-hidden="true" />
                    <span>Leer</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {readingMode === 'sentence' && currentSentenceItem ? (
            /* SENTENCE FOCUS MODE */
            <div className="space-y-6 max-w-[64ch] mx-auto" data-testid="sentence-focus-view">
              <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]" dir="ltr">
                <span className="font-semibold tabular-nums">
                  Oración {safeSentenceIdx + 1} de {totalSentences}
                </span>
                {activeTimings.length > 0 && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                      wordTimingsSource === 'exact'
                        ? 'bg-[var(--state-success-bg)] text-[var(--state-success-text)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                    }`}
                  >
                    {wordTimingsSource === 'exact'
                      ? 'Sincronización exacta'
                      : 'Sincronización estimada'}
                  </span>
                )}
              </div>

              <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-default)] p-6 sm:p-9 space-y-6">
                <p
                  className="font-reader leading-[1.85] text-[var(--text-primary)]"
                  style={{ fontSize: `${Math.min(32, fontSize + 5)}px` }}
                >
                  {(() => {
                    let wordCursor = sentenceWordOffsets[safeSentenceIdx] ?? 0;
                    return tokenizeParagraph(
                      currentSentenceItem.text,
                      text.languageCode
                    ).map((tok) => {
                      if (!tok.isWord) {
                        return <span key={tok.index}>{tok.text}</span>;
                      }
                      const globalIdx = wordCursor;
                      wordCursor += 1;
                      const entry = vocabMap[tok.normalized];
                      const status: VocabStatus = entry?.status ?? 'new';
                      const masteryLevel = getWordMasteryLevel(
                        tok.normalized,
                        status
                      );
                      const isSelected = selectedNormalized === tok.normalized;
                      const isSpeaking =
                        isPlaying && activeWordIndex === globalIdx;
                      const isHighPriority =
                        prioritize &&
                        highPrioritySet.has(tok.normalized) &&
                        masteryLevel < 5;

                      return (
                        <span
                          key={tok.index}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            // Translates cleanly WITHOUT hijacking or restarting audio!
                            void handleLookup(
                              tok.text,
                              currentSentenceItem.text,
                              { globalWordIndex: globalIdx }
                            );
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              void handleLookup(
                                tok.text,
                                currentSentenceItem.text,
                                { globalWordIndex: globalIdx }
                              );
                            }
                          }}
                          className={`word-chip word-${status} word-mastery-${masteryLevel} ${
                            isCjk ? 'word-chip-cjk' : ''
                          } ${isHighPriority ? 'word-priority-high' : ''} ${
                            isSelected ? 'word-selected' : ''
                          } ${isSpeaking ? 'word-speaking' : ''}`}
                        >
                          {tok.text}
                        </span>
                      );
                    });
                  })()}
                </p>

                {inlineSentenceTranslation?.sentence ===
                  currentSentenceItem.text.trim() && (
                  <div
                    dir="ltr"
                    className="p-4 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] space-y-1 popover-enter"
                  >
                    {inlineSentenceTranslation.loading ? (
                      <p className="inline-flex items-center gap-2 text-xs text-[var(--text-muted)]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-primary)]" />
                        <span>Traduciendo oración…</span>
                      </p>
                    ) : inlineSentenceTranslation.error ? (
                      <p className="text-xs text-[var(--state-error-text)]">
                        {inlineSentenceTranslation.error}
                      </p>
                    ) : (
                      <>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent-text)]">
                          Traducción de la oración
                        </p>
                        <p className="text-sm sm:text-base text-[var(--text-primary)] leading-relaxed">
                          {inlineSentenceTranslation.text}
                        </p>
                      </>
                    )}
                  </div>
                )}

                <div
                  dir="ltr"
                  className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border-default)]"
                >
                  <button
                    type="button"
                    disabled={safeSentenceIdx <= 0}
                    onClick={() => goToSentence(safeSentenceIdx - 1, false)}
                    className="inline-flex items-center gap-1 px-3 h-9 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--border-strong)] disabled:opacity-40 text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Anterior</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePlaySentence(currentSentenceItem)}
                      className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold whitespace-nowrap shadow-2xs transition-colors"
                    >
                      <Volume2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Escuchar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void handleTranslateCurrentSentence(
                          currentSentenceItem.text
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--accent-primary)] text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap transition-colors"
                    >
                      <Languages className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" aria-hidden="true" />
                      <span>Traducir</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={safeSentenceIdx >= totalSentences - 1}
                    onClick={() => goToSentence(safeSentenceIdx + 1, false)}
                    className="inline-flex items-center gap-1 px-3 h-9 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--border-strong)] disabled:opacity-40 text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap transition-colors"
                  >
                    <span>Siguiente</span>
                    <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Clean scrollable sentence timeline */}
              {audioStatus === 'ready' && activeTimings.length > 1 && (
                <div
                  dir="ltr"
                  data-testid="sentence-mode-panel"
                  className="max-h-52 overflow-y-auto subtle-scroll space-y-1 pr-1"
                >
                  {activeTimings.map((item, idx) => {
                    const isCurrent = idx === safeSentenceIdx;
                    return (
                      <button
                        key={`${item.index}-${item.startMs}`}
                        ref={
                          idx === activeSentenceIndex ? activeSentenceRef : null
                        }
                        type="button"
                        onClick={() => goToSentence(idx, isPlaying)}
                        className={`w-full text-left px-3.5 py-2 rounded-xl text-xs leading-relaxed transition-colors flex items-start gap-3 ${
                          isCurrent
                            ? 'bg-[var(--accent-soft-bg)] text-[var(--text-primary)] font-semibold'
                            : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-secondary)]'
                        }`}
                      >
                        <span className="font-mono tabular-nums shrink-0 opacity-75">
                          {formatTime(item.startMs / 1000)}
                        </span>
                        <span
                          dir={text.isRtl ? 'rtl' : 'ltr'}
                          className="flex-1 line-clamp-1"
                        >
                          {item.text}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* PAGE & SCROLL READING CANVAS */
            <>
              <div
                className="font-reader leading-[1.95] text-[var(--text-primary)] space-y-6 max-w-[66ch] mx-auto"
                style={{ fontSize: `${fontSize}px` }}
              >
                {(readingMode === 'page'
                  ? pages[safeCurrentPage]?.paragraphs ?? []
                  : paragraphs
                ).map((para) => {
                  let wordCursor = paragraphWordOffsets[para.pIndex] ?? 0;
                  return (
                    <p key={para.pIndex}>
                      {para.tokens.map((tok) => {
                        if (!tok.isWord) {
                          return <span key={tok.index}>{tok.text}</span>;
                        }
                        const globalIdx = wordCursor;
                        wordCursor += 1;
                        const entry = vocabMap[tok.normalized];
                        const status: VocabStatus = entry?.status ?? 'new';
                        const masteryLevel = getWordMasteryLevel(
                          tok.normalized,
                          status
                        );
                        const isSelected = selectedNormalized === tok.normalized;
                        const isSpeaking =
                          isPlaying && activeWordIndex === globalIdx;
                        const isHighPriority =
                          prioritize &&
                          highPrioritySet.has(tok.normalized) &&
                          masteryLevel < 5;

                        const onSelectWord = () => {
                          const ctxSentence = extractSentenceContext(
                            para.raw,
                            tok.text
                          );
                          void handleLookup(tok.text, ctxSentence, {
                            globalWordIndex: globalIdx,
                          });
                        };

                        return (
                          <span
                            key={tok.index}
                            role="button"
                            tabIndex={0}
                            aria-label={`${tok.text}, nivel ${masteryLevel} de 5 (${MASTERY_META[masteryLevel].shortLabel})`}
                            onClick={onSelectWord}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onSelectWord();
                              }
                            }}
                            className={`word-chip word-${status} word-mastery-${masteryLevel} ${
                              isCjk ? 'word-chip-cjk' : ''
                            } ${isHighPriority ? 'word-priority-high' : ''} ${
                              isSelected ? 'word-selected' : ''
                            } ${isSpeaking ? 'word-speaking' : ''}`}
                          >
                            {tok.text}
                          </span>
                        );
                      })}
                    </p>
                  );
                })}
              </div>

              {readingMode === 'page' && totalPages > 1 && (
                <nav
                  dir="ltr"
                  aria-label="Paginación de la lección"
                  data-testid="reader-pagination"
                  className="mt-10 pt-6 border-t border-[var(--border-default)] flex items-center justify-between gap-3 max-w-[66ch] mx-auto"
                >
                  <button
                    type="button"
                    disabled={safeCurrentPage <= 0}
                    onClick={() => {
                      goToPage(safeCurrentPage - 1);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 h-10 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--border-default)] disabled:opacity-40 text-xs font-semibold text-[var(--text-primary)] transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Página anterior</span>
                  </button>

                  <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums">
                    {safeCurrentPage + 1} / {totalPages}
                  </span>

                  <button
                    type="button"
                    disabled={safeCurrentPage >= totalPages - 1}
                    onClick={() => {
                      goToPage(safeCurrentPage + 1);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 h-10 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-xs font-semibold transition-colors"
                  >
                    <span>Siguiente página</span>
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </nav>
              )}
            </>
          )}

          {/* Affective Reading Feedback Bar (Krashen Affective Filter / Taste Engine) */}
          <div
            dir="ltr"
            data-testid="reader-affective-feedback"
            className="mt-10 p-4 sm:p-5 rounded-2xl bg-[var(--bg-canvas)] border border-[var(--border-default)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 max-w-[66ch] mx-auto"
          >
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                ¿Qué te pareció esta lectura?
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Tu valoración mejora tus próximas recomendaciones i+1 según tus intereses.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={ratingSaving}
                data-testid="reader-like-btn"
                aria-pressed={textRating === 1}
                onClick={() => void handleRateReading(1)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-50 ${
                  textRating === 1
                    ? 'bg-[var(--state-success-bg)] border-[var(--state-success-border)] text-[var(--state-success-text)]'
                    : 'bg-[var(--bg-card)] border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--state-success-border)] hover:text-[var(--state-success-text)]'
                }`}
              >
                <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Me gustó</span>
              </button>
              <button
                type="button"
                disabled={ratingSaving}
                data-testid="reader-dislike-btn"
                aria-pressed={textRating === -1}
                onClick={() => void handleRateReading(-1)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors disabled:opacity-50 ${
                  textRating === -1
                    ? 'bg-[var(--state-error-bg)] border-[var(--state-error-border)] text-[var(--state-error-text)]'
                    : 'bg-[var(--bg-card)] border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--state-error-border)] hover:text-[var(--state-error-text)]'
                }`}
              >
                <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" />
                <span>No me gustó</span>
              </button>
            </div>
          </div>

          {/* Subtle Calm Footer Hint + Mastery Scale Legend */}
          <div
            dir="ltr"
            className="mt-6 pt-5 border-t border-[var(--border-default)] flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--text-muted)] max-w-[66ch] mx-auto"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {MASTERY_LEVELS.map((lvl) => (
                <span key={lvl} className="inline-flex items-center gap-1.5">
                  <span
                    className={`w-2.5 h-2.5 rounded-xs word-mastery-${lvl} ${
                      lvl === 5 ? 'border border-[var(--border-strong)]' : ''
                    }`}
                  />
                  <span>{MASTERY_META[lvl].shortLabel}</span>
                </span>
              ))}
            </div>
            <span>Selecciona 2+ palabras para traducir una frase</span>
          </div>
        </article>

        {/* Desktop Sticky Right Word Inspector (never overlaps text!) */}
        <aside
          aria-live="polite"
          aria-label="Inspector de traducción y tarjetas"
          className="hidden lg:block lg:col-span-4 surface-card p-6 sticky top-8"
        >
          {renderWordInspectorContent(false)}
        </aside>
      </div>

      {/* Mobile / Tablet Floating Translation & Flashcard Sheet (above Audio Dock) */}
      {mobileInspectorOpen && selectedEntry && !selectedPhrase && (
        <div
          dir="ltr"
          role="dialog"
          aria-label="Traducción y tarjeta de la palabra"
          data-testid="mobile-word-inspector"
          className="lg:hidden popover-enter fixed inset-x-3 bottom-28 sm:bottom-24 z-40 max-h-[65vh] overflow-y-auto subtle-scroll bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-2xl shadow-[var(--shadow-modal)] p-5"
        >
          {renderWordInspectorContent(true)}
        </div>
      )}

      {/* Mobile Bottom Sheet for Phrase / Sentence Selection */}
      {selectedPhrase && (
        <div
          dir="ltr"
          role="dialog"
          aria-label="Traducción de la frase seleccionada"
          data-testid="phrase-translation-sheet-mobile"
          className="sm:hidden popover-enter fixed inset-x-3 bottom-28 z-40 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-2xl shadow-[var(--shadow-modal)] p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="font-reader text-sm text-[var(--text-primary)] font-medium leading-snug line-clamp-3">
              &ldquo;{selectedPhrase.phrase}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setSelectedPhrase(null)}
              aria-label="Cerrar traducción de frase"
              className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {selectedPhrase.error && (
            <p className="text-xs text-[var(--state-error-text)]">
              {selectedPhrase.error}
            </p>
          )}

          {selectedPhrase.translation ? (
            <div className="space-y-2.5">
              <div className="p-3 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] space-y-1">
                <p className="text-[10px] uppercase tracking-wider font-semibold text-[var(--accent-text)]">
                  Traducción
                </p>
                <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                  {selectedPhrase.translation}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={selectedPhrase.savingCard || selectedPhrase.savedToCards}
                  onClick={() => void handleSavePhraseToCards()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold transition-colors"
                >
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {selectedPhrase.savedToCards ? 'Guardada' : 'Guardar tarjeta'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => readFromPhrase(selectedPhrase.phrase)}
                  className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)]"
                >
                  <Play className="w-3.5 h-3.5 fill-current text-[var(--accent-primary)]" aria-hidden="true" />
                  <span>Leer</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={selectedPhrase.loading}
                onClick={() => void handleTranslateInlinePhrase()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white text-xs font-semibold transition-all"
              >
                {selectedPhrase.loading && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>
                  {selectedPhrase.loading ? 'Traduciendo…' : 'Traducir frase'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => readFromPhrase(selectedPhrase.phrase)}
                aria-label="Leer desde esta frase"
                className="inline-flex items-center gap-1 px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-secondary)] shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Leer</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Sticky Bottom Studio Audio Dock */}
      <LessonAudioDock
        textId={text.id}
        focusMode={focusMode}
        readingMode={readingMode}
        onReadingModeChange={handleReadingModeChange}
        audioStatus={audioStatus}
        audioUrl={audioUrl}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        playbackRate={playbackRate}
        voices={voices}
        selectedVoice={selectedVoice}
        onVoiceChange={setSelectedVoice}
        loopEnabled={loopEnabled}
        onToggleLoop={() => setLoopEnabled((v) => !v)}
        autoAdvance={autoAdvance}
        onToggleAutoAdvance={() => setAutoAdvance((v) => !v)}
        onTogglePlay={() => void togglePlay()}
        onSeek={handleSeekAudio}
        onSkip={skipAudio}
        onRateChange={handleRateChange}
        onGenerateAudio={(force) => void handleGenerateAudio(force)}
        onToggleBrowserSpeech={toggleBrowserFallbackSpeech}
        browserSpeechActive={browserSpeechActive}
        audioError={audioError}
        timingsSource={timingsSource}
      />
    </div>
  );
}
