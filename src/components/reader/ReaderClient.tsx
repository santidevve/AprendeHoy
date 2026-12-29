'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  Pencil,
  Play,
  RefreshCw,
  Sparkles,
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

const STATUS_LABELS: Record<VocabStatus, string> = {
  new: 'Nueva',
  learning: 'Aprendiendo',
  known: 'Conocida',
};

const TIER_LABELS: Record<'high' | 'medium' | 'low', string> = {
  high: 'alta',
  medium: 'media',
  low: 'baja',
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
  const [vocabMap, setVocabMap] =
    useState<Record<string, VocabMapEntry>>(initialVocabMap);
  const [fontSize, setFontSize] = useState(19);
  const initialFirstKey = Object.keys(initialVocabMap)[0] ?? null;
  const initialFirstEntry = initialFirstKey
    ? initialVocabMap[initialFirstKey] ?? null
    : null;
  const [selectedNormalized, setSelectedNormalized] = useState<string | null>(
    initialFirstKey
  );
  const [selectedEntry, setSelectedEntry] = useState<VocabMapEntry | null>(
    initialFirstEntry
  );
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);

  // Floating 1–5 mastery menu & local nuance map synced with canonical status
  const masteryStorageKey = `vocaverso:mastery:${text.language_id}`;
  const [masteryOverrides, setMasteryOverrides] = useState<Record<string, MasteryLevel>>({});
  const [floatingMenu, setFloatingMenu] = useState<{
    normalizedTerm: string;
    displayTerm: string;
    top: number;
    left: number;
    globalWordIndex?: number;
    contextSentence?: string;
  } | null>(null);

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
      const override = masteryOverrides[normalized];
      if (override && override >= 1 && override <= 5) return override;
      return deriveMasteryLevel({ status: fallbackStatus });
    },
    [masteryOverrides]
  );

  // Phrase / sentence selection floating popover (no scroll-up required)
  const [selectedPhrase, setSelectedPhrase] = useState<{
    phrase: string;
    context: string;
    top: number;
    left: number;
    loading?: boolean;
    translation?: string;
    explanation?: string | null;
    error?: string | null;
  } | null>(null);

  // Word hover definition preview (450ms dwell on desktop fine pointers)
  const [hoverPreview, setHoverPreview] = useState<{
    normalizedTerm: string;
    displayTerm: string;
    top: number;
    left: number;
    loading: boolean;
    translation?: string;
    phonetic?: string | null;
    partOfSpeech?: string | null;
    explanation?: string | null;
  } | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const hoverCacheRef = useRef<
    Map<
      string,
      {
        translation: string;
        phonetic: string | null;
        partOfSpeech: string | null;
        explanation: string | null;
      }
    >
  >(new Map());

  // Manual translation & note editing
  const [editingManual, setEditingManual] = useState(false);
  const [manualTranslation, setManualTranslation] = useState(
    initialFirstEntry?.translation ?? ''
  );
  const [customNote, setCustomNote] = useState(
    initialFirstEntry?.customNote ?? ''
  );
  const [savingNote, setSavingNote] = useState(false);
  const [noteSavedFlash, setNoteSavedFlash] = useState(false);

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

  // LingQ-style reading modes: default 'page' as confirmed by user
  const readerModeStorageKey = 'vocaverso:readerMode';
  const timingsStorageKey = `vocaverso:timings:${text.id}`;
  const [readingMode, setReadingMode] = useState<ReadingMode>('page');
  const [currentPage, setCurrentPage] = useState(0);
  const [currentSentenceIdx, setCurrentSentenceIdx] = useState(0);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [exactTimings, setExactTimings] = useState<SentenceTiming[]>([]);
  const [timingsSource, setTimingsSource] = useState<'exact' | 'estimated'>('estimated');
  const [exactWordTimings, setExactWordTimings] = useState<WordTiming[]>([]);
  const [wordTimingsSource, setWordTimingsSource] = useState<'exact' | 'estimated'>('estimated');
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
      } catch {
        // Ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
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

  // Unified sentence list for Sentence Mode (exact/estimated timings if available, else text split)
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

  // High-precision (~16ms) word-by-word highlight loop while audio plays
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

  // Map each paragraph index to its starting global word count for exact karaoke sync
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

  // Map each sentence item to its starting global word index for Sentence Mode sync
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
      // Keep the user view aligned with the current audio spot when switching modes
      if (audioStatus === 'ready' && activeTimings.length > 0) {
        if (mode === 'page') {
          setCurrentPage(audioPageIndex);
        } else if (mode === 'sentence' && activeSentenceIndex >= 0) {
          setCurrentSentenceIdx(activeSentenceIndex);
          setInlineSentenceTranslation(null);
        }
      }
      setReadingMode(mode);
      setFloatingMenu(null);
      setSelectedPhrase(null);
      setHoverPreview(null);
      try {
        window.localStorage.setItem(readerModeStorageKey, mode);
      } catch {
        // Ignore storage errors
      }
    },
    [readerModeStorageKey, audioStatus, activeTimings.length, audioPageIndex, activeSentenceIndex]
  );

  // Lesson vocabulary counts for compact progress bar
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
        limit: 8,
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

  // Cleanup browser speech on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Track scroll progress for heartbeat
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

  const handleLookup = useCallback(
    async (rawTerm: string, contextSentence?: string) => {
      const norm = normalizeTerm(rawTerm, text.languageCode);
      if (!norm) return;

      setSelectedNormalized(norm);
      setEditingManual(false);
      setLookupError(null);
      setSelectedPhrase(null);

      // Instant local cache hit if already in vocabMap
      const existing = vocabMap[norm];
      if (existing) {
        setSelectedEntry(existing);
        setManualTranslation(existing.translation);
        setCustomNote(existing.customNote ?? '');
        return;
      }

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
        if (!res.ok) {
          setLookupError(data.error || 'No se pudo consultar la traducción.');
          return;
        }

        const entry: VocabMapEntry = {
          userVocabularyId: data.userVocabulary?.id ?? '',
          vocabularyTermId: data.term.id,
          normalizedTerm: data.term.normalized_term,
          displayTerm: data.term.display_term,
          status: data.userVocabulary?.status ?? 'new',
          customNote: data.userVocabulary?.custom_note ?? null,
          translation: data.term.cached_translation,
          phonetic: data.term.phonetic,
          partOfSpeech: data.term.part_of_speech,
          explanation: data.term.cached_explanation,
          example: data.term.cached_example,
          source: data.term.source,
        };

        setSelectedEntry(entry);
        setManualTranslation(entry.translation);
        setCustomNote(entry.customNote ?? '');
        setVocabMap((prev) => ({ ...prev, [entry.normalizedTerm]: entry }));
      } catch {
        setLookupError('Error de conexión al consultar el diccionario.');
      } finally {
        setLookupLoading(false);
      }
    },
    [text.languageCode, text.language_id, vocabMap]
  );

  const handleMasteryChange = useCallback(
    async (
      level: MasteryLevel,
      target?: { normalizedTerm: string; displayTerm: string }
    ) => {
      if (statusSaving) return;
      const normalized = target?.normalizedTerm ?? selectedEntry?.normalizedTerm;
      const displayTerm = target?.displayTerm ?? selectedEntry?.displayTerm;
      if (!normalized || !displayTerm) return;

      const existing =
        vocabMap[normalized] ??
        (selectedEntry?.normalizedTerm === normalized ? selectedEntry : undefined);
      const nextStatus: VocabStatus = masteryLevelToStatus(level);
      setStatusSaving(true);
      try {
        const res = await fetch('/api/vocabulary/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vocabularyTermId: existing?.vocabularyTermId,
            term: displayTerm,
            languageId: text.language_id,
            status: nextStatus,
            masteryLevel: level,
          }),
        });
        const data = await res.json();
        if (!res.ok) return;

        setMasteryOverrides((prev) => {
          const next = { ...prev, [normalized]: level };
          try {
            window.localStorage.setItem(masteryStorageKey, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });

        const updated: VocabMapEntry = {
          userVocabularyId: data.userVocabulary?.id ?? existing?.userVocabularyId ?? '',
          vocabularyTermId: data.term?.id ?? existing?.vocabularyTermId ?? '',
          normalizedTerm: normalized,
          displayTerm: existing?.displayTerm ?? data.term?.display_term ?? displayTerm,
          status: nextStatus,
          customNote: existing?.customNote ?? data.userVocabulary?.custom_note ?? null,
          translation: existing?.translation ?? data.term?.cached_translation ?? '',
          phonetic: existing?.phonetic ?? data.term?.phonetic ?? null,
          partOfSpeech: existing?.partOfSpeech ?? data.term?.part_of_speech ?? null,
          explanation: existing?.explanation ?? data.term?.cached_explanation ?? null,
          example: existing?.example ?? data.term?.cached_example ?? null,
          source: existing?.source ?? data.term?.source ?? 'manual',
        };
        setVocabMap((prev) => ({ ...prev, [normalized]: updated }));
        if (selectedNormalized === normalized || selectedEntry?.normalizedTerm === normalized) {
          setSelectedEntry(updated);
        }
        if (typeof data.dueCount === 'number') {
          setDueCount(data.dueCount);
        }
      } finally {
        setStatusSaving(false);
      }
    },
    [
      statusSaving,
      selectedEntry,
      selectedNormalized,
      vocabMap,
      text.language_id,
      masteryStorageKey,
      setDueCount,
    ]
  );

  // Keyboard shortcuts: 1-5 for mastery level, Escape to close floating menu
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && floatingMenu) {
        setFloatingMenu(null);
        return;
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
      if (!selectedEntry && !floatingMenu) return;
      if (['1', '2', '3', '4', '5'].includes(event.key)) {
        const level = Number(event.key) as MasteryLevel;
        void handleMasteryChange(
          level,
          floatingMenu
            ? {
                normalizedTerm: floatingMenu.normalizedTerm,
                displayTerm: floatingMenu.displayTerm,
              }
            : undefined
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedEntry, floatingMenu, handleMasteryChange]);

  const handleSaveManualEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedEntry || savingNote) return;
    setSavingNote(true);
    try {
      const res = await fetch('/api/vocabulary/note', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vocabularyTermId: selectedEntry.vocabularyTermId,
          customNote: customNote.trim(),
          manualTranslation: manualTranslation.trim() || undefined,
        }),
      });
      if (!res.ok) return;

      const updated: VocabMapEntry = {
        ...selectedEntry,
        translation: manualTranslation.trim() || selectedEntry.translation,
        customNote: customNote.trim() || null,
        source:
          manualTranslation.trim() && manualTranslation.trim() !== selectedEntry.translation
            ? 'manual'
            : selectedEntry.source,
      };
      setSelectedEntry(updated);
      setVocabMap((prev) => ({ ...prev, [updated.normalizedTerm]: updated }));
      setEditingManual(false);
      setNoteSavedFlash(true);
      setTimeout(() => setNoteSavedFlash(false), 2000);
    } finally {
      setSavingNote(false);
    }
  };

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearHoverTimer();
  }, [clearHoverTimer]);

  const scheduleWordHover = useCallback(
    (el: HTMLElement, normalized: string, displayTerm: string, contextSentence: string) => {
      if (typeof window === 'undefined') return;
      // Only activate hover dwell preview on devices with a real mouse/fine pointer
      if (!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return;
      if (floatingMenu || selectedPhrase) return;

      clearHoverTimer();
      hoverTimerRef.current = window.setTimeout(() => {
        const articleRect = articleRef.current?.getBoundingClientRect();
        const wordRect = el.getBoundingClientRect();
        if (!articleRect) return;

        const maxLeft = Math.max(8, articleRect.width - 260);
        const top = Math.max(12, wordRect.top - articleRect.top);
        const left = Math.min(Math.max(8, wordRect.left - articleRect.left), maxLeft);

        const knownEntry = vocabMap[normalized];
        if (knownEntry?.translation) {
          setHoverPreview({
            normalizedTerm: normalized,
            displayTerm,
            top,
            left,
            loading: false,
            translation: knownEntry.translation,
            phonetic: knownEntry.phonetic,
            partOfSpeech: knownEntry.partOfSpeech,
            explanation: knownEntry.explanation,
          });
          return;
        }

        const cached = hoverCacheRef.current.get(normalized);
        if (cached) {
          setHoverPreview({
            normalizedTerm: normalized,
            displayTerm,
            top,
            left,
            loading: false,
            ...cached,
          });
          return;
        }

        setHoverPreview({
          normalizedTerm: normalized,
          displayTerm,
          top,
          left,
          loading: true,
        });

        fetch('/api/vocabulary/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            term: displayTerm,
            languageId: text.language_id,
            contextSentence,
          }),
        })
          .then((res) => (res.ok ? res.json() : null))
          .then(
            (
              data: {
                term?: {
                  cached_translation?: string;
                  phonetic?: string | null;
                  part_of_speech?: string | null;
                  cached_explanation?: string | null;
                };
              } | null
            ) => {
              const t = data?.term;
              if (!t?.cached_translation) {
                setHoverPreview((prev) =>
                  prev?.normalizedTerm === normalized ? null : prev
                );
                return;
              }
              const payload = {
                translation: t.cached_translation,
                phonetic: t.phonetic ?? null,
                partOfSpeech: t.part_of_speech ?? null,
                explanation: t.cached_explanation ?? null,
              };
              hoverCacheRef.current.set(normalized, payload);
              setHoverPreview((prev) =>
                prev?.normalizedTerm === normalized
                  ? { ...prev, loading: false, ...payload }
                  : prev
              );
            }
          )
          .catch(() => {
            setHoverPreview((prev) =>
              prev?.normalizedTerm === normalized ? null : prev
            );
          });
      }, 450);
    },
    [clearHoverTimer, floatingMenu, selectedPhrase, text.language_id, vocabMap]
  );

  const handleMouseUpPhrase = () => {
    if (typeof window === 'undefined') return;
    const selection = window.getSelection();
    const raw = selection?.toString().trim() ?? '';
    if (!raw || raw.length > 280) {
      return;
    }
    const wordParts = raw.split(/\s+/).filter(Boolean);
    if (wordParts.length >= 2 || (isCjk && raw.length >= 2 && raw.length <= 40)) {
      clearHoverTimer();
      setHoverPreview(null);
      setFloatingMenu(null);

      let top = 16;
      let left = 16;
      const articleRect = articleRef.current?.getBoundingClientRect();
      if (selection && selection.rangeCount > 0 && articleRect) {
        const rangeRect = selection.getRangeAt(0).getBoundingClientRect();
        top = Math.max(16, rangeRect.bottom - articleRect.top + 8);
        const maxLeft = Math.max(12, articleRect.width - 336);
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
      if (!res.ok || !data?.term) {
        setSelectedPhrase((prev) =>
          prev?.phrase === targetPhrase
            ? { ...prev, loading: false, error: data?.error || 'No se pudo traducir.' }
            : prev
        );
        return;
      }
      setSelectedPhrase((prev) =>
        prev?.phrase === targetPhrase
          ? {
              ...prev,
              loading: false,
              translation: data.term.cached_translation || 'Sin traducción disponible',
              explanation: data.term.cached_explanation ?? null,
            }
          : prev
      );
      // Also sync into the side WordDrawer
      const entry: VocabMapEntry = {
        userVocabularyId: data.userVocabulary?.id ?? null,
        vocabularyTermId: data.term.id,
        normalizedTerm: data.term.normalized_term,
        displayTerm: data.term.display_term,
        status: data.userVocabulary?.status ?? 'new',
        customNote: data.userVocabulary?.custom_note ?? null,
        translation: data.term.cached_translation,
        phonetic: data.term.phonetic,
        partOfSpeech: data.term.part_of_speech,
        explanation: data.term.cached_explanation,
        example: data.term.cached_example,
        source: data.term.source,
        easeFactor: data.userVocabulary?.ease_factor ?? 2.5,
        intervalDays: data.userVocabulary?.interval_days ?? 0,
      };
      setSelectedNormalized(entry.normalizedTerm);
      setSelectedEntry(entry);
    } catch {
      setSelectedPhrase((prev) =>
        prev?.phrase === targetPhrase
          ? { ...prev, loading: false, error: 'Error de conexión al traducir.' }
          : prev
      );
    }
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
            'No se pudo generar el audio con MS Edge TTS. Usa el botón Reintentar o el respaldo del navegador.'
        );
        return;
      }
      setAudioUrl(`${data.audioUrl}${data.audioUrl.includes('?') ? '&' : '?'}t=${Date.now()}`);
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
        const wordSrc = data.wordTimingsSource === 'exact' ? 'exact' : 'estimated';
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
    const next = Math.max(0, Math.min(el.duration || duration, el.currentTime + delta));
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
    const clamped = Math.max(0, Math.min(el?.duration || duration || seconds, seconds));
    if (el) {
      el.currentTime = clamped;
    }
    setCurrentTime(clamped);
    if (activeWordTimings.length > 0) {
      const idx = findActiveWordIndex(activeWordTimings, clamped * 1000);
      setActiveWordIndex(idx);
    }
  };

  /**
   * Positions the audio cursor at targetMs. If autoPlay is false (default when
   * flipping pages/sentences while paused), playback stays paused if it was
   * already paused, or continues seamlessly if it was already playing.
   */
  const seekAudioToMs = useCallback(
    (targetMs: number, autoPlay = false) => {
      const clampedSec = Math.max(0, targetMs / 1000);
      const el = audioRef.current;
      if (el) {
        const maxSec = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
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

  // User-driven page navigation: the audio ALWAYS moves to the new page.
  const goToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(0, Math.min(totalPages - 1, nextPage));
      setCurrentPage(clamped);
      setFloatingMenu(null);
      setSelectedPhrase(null);
      setHoverPreview(null);
      if (audioStatus === 'ready' && activeTimings.length > 0) {
        const targetMs = findStartTimeMsForPage(pages, clamped, activeTimings);
        seekAudioToMs(targetMs, false);
      }
    },
    [totalPages, audioStatus, activeTimings, pages, seekAudioToMs]
  );

  // User-driven sentence navigation: the audio ALWAYS moves to the new sentence.
  const goToSentence = useCallback(
    (nextIdx: number, autoPlay = false) => {
      const clamped = Math.max(0, Math.min(totalSentences - 1, nextIdx));
      setCurrentSentenceIdx(clamped);
      setInlineSentenceTranslation(null);
      setFloatingMenu(null);
      setSelectedPhrase(null);
      if (audioStatus === 'ready' && sentenceItems[clamped]) {
        seekAudioToMs(sentenceItems[clamped].startMs, autoPlay);
      }
    },
    [totalSentences, audioStatus, sentenceItems, seekAudioToMs]
  );

  const readFromWord = useCallback(
    (globalWordIndex: number | undefined, displayTerm: string, fallbackSentence?: string) => {
      if (audioStatus === 'ready' && activeWordTimings.length > 0) {
        const fallbackMs =
          fallbackSentence && activeTimings.length > 0
            ? (activeTimings.find((t) =>
                t.text.toLowerCase().includes(fallbackSentence.trim().slice(0, 24).toLowerCase())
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
            const w0 = activeWordTimings[i].text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
            if (w0 !== firstTokens[0]) continue;
            const secondOk =
              firstTokens.length < 2 ||
              (activeWordTimings[i + 1]?.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '') ===
                firstTokens[1]);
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

    if (readingMode === 'sentence' && !el.paused && currentSentenceItem && activeTimings.length > 0) {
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
    } else if (readingMode === 'page' && !el.paused && activeTimings.length > 0) {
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

  const handleTranslateCurrentSentence = async (sentence: string) => {
    const clean = sentence.trim();
    if (!clean) return;
    setInlineSentenceTranslation({ sentence: clean, loading: true });
    try {
      const res = await fetch('/api/vocabulary/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          term: clean.slice(0, 280),
          languageId: text.language_id,
          sourceTextId: text.id,
          contextSentence: clean,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setInlineSentenceTranslation({
          sentence: clean,
          loading: false,
          error: data.error || 'No se pudo traducir la oración.',
        });
        return;
      }
      setInlineSentenceTranslation({
        sentence: clean,
        loading: false,
        text: data.translation || 'Sin traducción disponible.',
      });
    } catch {
      setInlineSentenceTranslation({
        sentence: clean,
        loading: false,
        error: 'Error de conexión al traducir.',
      });
    }
  };

  // Keyboard navigation for Page and Sentence modes (ignores inputs/textareas)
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

  const fmStatus: VocabStatus = floatingMenu
    ? vocabMap[floatingMenu.normalizedTerm]?.status ?? 'new'
    : 'new';
  const fmLevel = floatingMenu
    ? getWordMasteryLevel(floatingMenu.normalizedTerm, fmStatus)
    : 1;

  return (
    <div className="space-y-4 pb-32 sm:pb-24">
      {/* Always-mounted audio element so playback persists seamlessly across Scroll/Página/Oración */}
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

      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/texts"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Lecturas</span>
          </Link>

          <div className="min-w-0">
            <h1
              dir={text.isRtl ? 'rtl' : 'ltr'}
              className="text-lg font-semibold text-[var(--text-primary)] truncate"
            >
              {text.title}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
              <span>
                {text.languageName} · {text.level} · {text.word_count} palabras
              </span>
              {text.source_url && (
                <a
                  href={text.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
                >
                  <span>Fuente original</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPrioritize((value) => !value)}
            data-testid="prioritize-toggle"
            aria-pressed={prioritize}
            title="Resaltar las palabras clave de esta lectura"
            className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border text-xs font-medium transition-colors ${
              prioritize
                ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                : 'bg-[var(--bg-card)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Priorizar</span>
          </button>
          <button
            type="button"
            onClick={() => setFontSize((s) => Math.max(15, s - 2))}
            aria-label="Reducir tamaño de texto"
            className="w-8 h-8 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)]"
          >
            A-
          </button>
          <button
            type="button"
            onClick={() => setFontSize((s) => Math.min(28, s + 2))}
            aria-label="Aumentar tamaño de texto"
            className="w-8 h-8 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] hover:bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-primary)]"
          >
            A+
          </button>
          <button
            type="button"
            onClick={() => setFocusMode(!focusMode)}
            data-testid="focus-mode-toggle"
            aria-pressed={focusMode}
            className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border text-xs font-medium transition-colors ${
              focusMode
                ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                : 'bg-[var(--bg-card)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {focusMode ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Salir Focus</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Focus Mode</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Compact LingQ-style Lesson Stats & Progress Bar */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl px-4 py-2.5 shadow-[var(--shadow-card)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1 min-w-[200px]">
          <div className="flex-1 max-w-[220px] h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
            <div
              className="h-full bg-[#F97316] rounded-full transition-all duration-300"
              style={{ width: `${lessonStats.knownPct}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
            <span>
              <strong className="text-[var(--accent-text)] font-semibold">
                {lessonStats.newCount}
              </strong>{' '}
              nuevas
            </span>
            <span>·</span>
            <span>
              <strong className="text-[var(--text-primary)] font-semibold">
                {lessonStats.learningCount}
              </strong>{' '}
              aprendiendo
            </span>
            <span>·</span>
            <span>
              <strong className="text-[var(--state-success-text)] font-semibold">
                {lessonStats.knownCount}
              </strong>{' '}
              conocidas
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
          {readingMode === 'page' && (
            <span className="tabular-nums font-medium text-[var(--text-secondary)]">
              Página {safeCurrentPage + 1} / {totalPages}
            </span>
          )}
          {readingMode === 'sentence' && (
            <span className="tabular-nums font-medium text-[var(--text-secondary)]">
              Oración {safeSentenceIdx + 1} / {totalSentences}
            </span>
          )}
          {audioStatus === 'ready' && (
            <button
              type="button"
              onClick={() => void handleGenerateAudio(true)}
              title="Regenerar audio MP3 y resincronizar tiempos"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-subtle)] text-[11px] font-medium text-[var(--text-secondary)] transition-colors"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              <span className="hidden sm:inline">
                {timingsSource === 'exact' ? 'Regenerar audio' : 'Resincronizar tiempos'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Compact above-the-fold legend + keyword priority bar */}
      <section
        aria-label="Palabras clave del texto y leyenda"
        className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl px-4 py-3 shadow-[var(--shadow-card)] space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--text-muted)]">
            <span className="font-medium text-[var(--text-secondary)]">Dominio (1–5)</span>
            {MASTERY_LEVELS.map((lvl) => (
              <span key={lvl} className="inline-flex items-center gap-1 text-[11px]">
                <span
                  className={`w-2.5 h-2.5 rounded-sm word-mastery-${lvl} ${
                    lvl === 5 ? 'border border-[var(--border-default)]' : ''
                  }`}
                />
                <span>
                  {lvl} {MASTERY_META[lvl].shortLabel}
                </span>
              </span>
            ))}
          </div>

          <Link
            href={`/teacher?textId=${text.id}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft-surface)] transition-colors"
          >
            <Mic className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Practicar con Teacher</span>
          </Link>
        </div>

        {rankedWords.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {rankedWords.map((word) => {
              const tierClass =
                word.tier === 'high'
                  ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)] font-medium'
                  : word.tier === 'medium'
                    ? 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-primary)]'
                    : 'bg-transparent border-[var(--border-default)] text-[var(--text-muted)]';
              return (
                <button
                  key={word.normalizedTerm}
                  type="button"
                  onClick={() =>
                    handleLookup(
                      word.displayTerm,
                      extractSentenceContext(text.body, word.displayTerm)
                    )
                  }
                  aria-label={`${word.displayTerm}, ${STATUS_LABELS[word.status]}, prioridad ${TIER_LABELS[word.tier]}, ${word.frequency} apariciones`}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs transition-colors hover:border-[#F97316] ${tierClass}`}
                >
                  <span>{word.displayTerm}</span>
                  <span className="text-[10px] opacity-70 tabular-nums">×{word.frequency}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-[var(--text-muted)]">
            Este texto no tiene palabras clave destacadas.
          </p>
        )}
      </section>

      {/* Main Split: Reading Canvas + WordDrawer */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <article
          ref={articleRef}
          onMouseUp={handleMouseUpPhrase}
          onTouchEnd={handleMouseUpPhrase}
          dir={text.isRtl ? 'rtl' : 'ltr'}
          lang={text.languageCode}
          className="relative lg:col-span-2 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-5 sm:p-6 md:p-8 shadow-[var(--shadow-card)]"
        >
          {/* Floating Word Hover Definition Tooltip (desktop fine-pointer, 450ms dwell) */}
          {hoverPreview && !floatingMenu && !selectedPhrase && (
            <div
              dir="ltr"
              role="tooltip"
              data-testid="word-hover-tooltip"
              style={{
                top: `${Math.max(8, hoverPreview.top)}px`,
                left: `${Math.max(8, hoverPreview.left)}px`,
              }}
              className="hidden sm:block pointer-events-none popover-enter absolute z-20 -translate-y-full -mt-2 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-xl shadow-[var(--shadow-modal)] px-3 py-2 w-max max-w-[260px] space-y-1"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {hoverPreview.displayTerm}
                </span>
                {hoverPreview.phonetic && (
                  <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                    {hoverPreview.phonetic}
                  </span>
                )}
              </div>
              {hoverPreview.loading ? (
                <p className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1.5">
                  <Loader2 className="w-3 h-3 animate-spin text-[#F97316]" aria-hidden="true" />
                  <span>Buscando definición…</span>
                </p>
              ) : (
                <>
                  <p className="text-xs font-medium text-[var(--accent-text)] leading-snug">
                    {hoverPreview.translation}
                  </p>
                  {hoverPreview.partOfSpeech && (
                    <p className="text-[10px] text-[var(--text-muted)]">
                      {hoverPreview.partOfSpeech}
                    </p>
                  )}
                  {hoverPreview.explanation && (
                    <p className="text-[11px] text-[var(--text-secondary)] leading-snug line-clamp-3">
                      {hoverPreview.explanation}
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {/* Floating Phrase / Sentence Translation Popover (desktop anchored near selection) */}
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
              className="hidden sm:block popover-enter absolute z-30 w-80 max-w-[calc(100%-24px)] bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-xl shadow-[var(--shadow-modal)] p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs text-[var(--text-primary)] font-medium leading-snug line-clamp-3">
                  &ldquo;{selectedPhrase.phrase}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedPhrase(null)}
                  aria-label="Cerrar traducción de frase"
                  className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {selectedPhrase.error && (
                <p className="text-[11px] text-[var(--state-error-text)]">
                  {selectedPhrase.error}
                </p>
              )}

              {selectedPhrase.translation ? (
                <div className="space-y-2">
                  <div className="p-2.5 rounded-lg bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] space-y-1">
                    <p className="text-[10px] uppercase tracking-wide font-semibold text-[var(--accent-text)]">
                      Traducción
                    </p>
                    <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                      {selectedPhrase.translation}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => readFromPhrase(selectedPhrase.phrase)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-medium transition-colors"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Leer desde aquí</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={selectedPhrase.loading}
                    onClick={() => void handleTranslateInlinePhrase()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.99] disabled:opacity-60 text-white text-xs font-medium transition-all"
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
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] hover:border-[#F97316] text-xs font-medium text-[var(--text-secondary)] shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current text-[#F97316]" aria-hidden="true" />
                    <span>Leer</span>
                  </button>
                </div>
              )}
            </div>
          )}
          {/* Floating compact 1–5 Mastery Menu */}
          {floatingMenu && (
              <div
                dir="ltr"
                role="menu"
                aria-label={`Nivel de dominio para ${floatingMenu.displayTerm}`}
                style={{
                  top: `${Math.max(8, floatingMenu.top)}px`,
                  left: `${Math.max(8, floatingMenu.left)}px`,
                }}
                className="absolute z-20 -translate-y-full -mt-2 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-xl shadow-[var(--shadow-modal)] px-2.5 py-2 space-y-1.5 w-max max-w-[270px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                    {floatingMenu.displayTerm} · {fmLevel}/5
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      data-testid="read-from-word-btn"
                      onClick={() =>
                        readFromWord(
                          floatingMenu.globalWordIndex,
                          floatingMenu.displayTerm,
                          floatingMenu.contextSentence
                        )
                      }
                      title="Leer desde aquí"
                      aria-label={`Leer desde ${floatingMenu.displayTerm}`}
                      className="inline-flex items-center gap-1 px-2 h-6 rounded-md bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] hover:bg-[#F97316] hover:text-white text-[10px] font-semibold text-[var(--accent-text)] transition-colors"
                    >
                      <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                      <span>Leer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFloatingMenu(null)}
                      aria-label="Cerrar menú de dominio"
                      className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {MASTERY_LEVELS.map((lvl) => {
                    const active = fmLevel === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        disabled={statusSaving}
                        title={MASTERY_META[lvl].label}
                        aria-label={`Nivel ${lvl}: ${MASTERY_META[lvl].label}`}
                        onClick={() =>
                          void handleMasteryChange(lvl, {
                            normalizedTerm: floatingMenu.normalizedTerm,
                            displayTerm: floatingMenu.displayTerm,
                          })
                        }
                        className={`w-7 h-7 rounded-md text-xs font-semibold border transition-colors ${
                          active
                            ? 'bg-[#F97316] border-[#F97316] text-white'
                            : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-primary)] hover:border-[#F97316]/60'
                        }`}
                      >
                        {lvl}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-[var(--text-muted)]">
                  {MASTERY_META[fmLevel].label} (teclas 1–5)
                </p>
              </div>
          )}

          {readingMode === 'sentence' && currentSentenceItem ? (
            <div className="space-y-5 max-w-[70ch] mx-auto" data-testid="sentence-focus-view">
              <div className="rounded-xl bg-[var(--bg-subtle)]/50 border border-[var(--border-default)] p-5 sm:p-7 space-y-4">
                <div dir="ltr" className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                  <span className="font-medium tabular-nums">
                    Oración {safeSentenceIdx + 1} de {totalSentences}
                  </span>
                  {activeTimings.length > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                        wordTimingsSource === 'exact'
                          ? 'bg-[var(--state-success-bg)] text-[var(--state-success-text)]'
                          : 'bg-[var(--bg-card)] text-[var(--text-muted)] border border-[var(--border-default)]'
                      }`}
                    >
                      {wordTimingsSource === 'exact' ? 'Palabra exacta' : 'Estimada'}
                    </span>
                  )}
                </div>

                <p
                  className="font-reader leading-relaxed text-[var(--text-primary)]"
                  style={{ fontSize: `${Math.min(30, fontSize + 4)}px` }}
                >
                  {(() => {
                    let wordCursor = sentenceWordOffsets[safeSentenceIdx] ?? 0;
                    return tokenizeParagraph(currentSentenceItem.text, text.languageCode).map((tok) => {
                      if (!tok.isWord) {
                        return <span key={tok.index}>{tok.text}</span>;
                      }
                      const globalIdx = wordCursor;
                      wordCursor += 1;
                      const entry = vocabMap[tok.normalized];
                      const status: VocabStatus = entry?.status ?? 'new';
                      const masteryLevel = getWordMasteryLevel(tok.normalized, status);
                      const isSelected = selectedNormalized === tok.normalized;
                      const isSpeaking = isPlaying && activeWordIndex === globalIdx;
                      const isHighPriority =
                        prioritize && highPrioritySet.has(tok.normalized) && masteryLevel < 5;

                      return (
                        <span
                          key={tok.index}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            void handleLookup(tok.text, currentSentenceItem.text);
                            readFromWord(globalIdx, tok.text, currentSentenceItem.text);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              void handleLookup(tok.text, currentSentenceItem.text);
                              readFromWord(globalIdx, tok.text, currentSentenceItem.text);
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

                {inlineSentenceTranslation?.sentence === currentSentenceItem.text.trim() && (
                  <div
                    dir="ltr"
                    className="p-3 rounded-lg bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-xs space-y-1"
                  >
                    {inlineSentenceTranslation.loading ? (
                      <p className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F97316]" />
                        <span>Traduciendo oración…</span>
                      </p>
                    ) : inlineSentenceTranslation.error ? (
                      <p className="text-[var(--state-error-text)]">
                        {inlineSentenceTranslation.error}
                      </p>
                    ) : (
                      <>
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-[var(--accent-text)]">
                          Traducción
                        </p>
                        <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                          {inlineSentenceTranslation.text}
                        </p>
                      </>
                    )}
                  </div>
                )}

                <div dir="ltr" className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    disabled={safeSentenceIdx <= 0}
                    onClick={() => goToSentence(safeSentenceIdx - 1, false)}
                    className="inline-flex items-center gap-1 px-3 h-9 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 text-xs font-medium text-[var(--text-primary)]"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Anterior</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePlaySentence(currentSentenceItem)}
                      className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-medium transition-colors"
                    >
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Escuchar oración</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleTranslateCurrentSentence(currentSentenceItem.text)}
                      className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[#F97316] text-xs font-medium text-[var(--text-primary)] transition-colors"
                    >
                      <span>Traducir oración</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={safeSentenceIdx >= totalSentences - 1}
                    onClick={() => goToSentence(safeSentenceIdx + 1, false)}
                    className="inline-flex items-center gap-1 px-3 h-9 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 text-xs font-medium text-[var(--text-primary)]"
                  >
                    <span>Siguiente</span>
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Compact scrollable sentence index when audio is synced */}
              {audioStatus === 'ready' && activeTimings.length > 1 && (
                <div
                  dir="ltr"
                  data-testid="sentence-mode-panel"
                  className="max-h-44 overflow-y-auto subtle-scroll space-y-1 pr-1"
                >
                  {activeTimings.map((item, idx) => {
                    const isCurrent = idx === safeSentenceIdx;
                    return (
                      <button
                        key={`${item.index}-${item.startMs}`}
                        ref={idx === activeSentenceIndex ? activeSentenceRef : null}
                        type="button"
                        onClick={() => goToSentence(idx, isPlaying)}
                        className={`w-full text-left px-3 py-1.5 rounded-lg text-xs leading-relaxed transition-colors flex items-start gap-2 border-l-2 ${
                          isCurrent
                            ? 'bg-[var(--accent-soft-bg)] border-[#F97316] text-[var(--text-primary)] font-medium'
                            : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-secondary)]'
                        }`}
                      >
                        <span className="font-mono tabular-nums shrink-0 opacity-75">
                          {formatTime(item.startMs / 1000)}
                        </span>
                        <span dir={text.isRtl ? 'rtl' : 'ltr'} className="flex-1 line-clamp-1">
                          {item.text}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <>
              <div
                className="font-reader leading-9 text-[var(--text-primary)] space-y-5 max-w-[70ch] mx-auto"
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
                        const masteryLevel = getWordMasteryLevel(tok.normalized, status);
                        const isSelected = selectedNormalized === tok.normalized;
                        const isSpeaking = isPlaying && activeWordIndex === globalIdx;
                        const isHighPriority =
                          prioritize && highPrioritySet.has(tok.normalized) && masteryLevel < 5;

                        const openWordMenu = (el: HTMLElement) => {
                          clearHoverTimer();
                          setHoverPreview(null);
                          setSelectedPhrase(null);
                          const ctxSentence = extractSentenceContext(para.raw, tok.text);
                          const articleRect = articleRef.current?.getBoundingClientRect();
                          const wordRect = el.getBoundingClientRect();
                          if (articleRect) {
                            const rawLeft = wordRect.left - articleRect.left;
                            const maxLeft = Math.max(8, articleRect.width - 260);
                            setFloatingMenu({
                              normalizedTerm: tok.normalized,
                              displayTerm: tok.text,
                              top: Math.max(78, wordRect.top - articleRect.top),
                              left: Math.min(Math.max(8, rawLeft), maxLeft),
                              globalWordIndex: globalIdx,
                              contextSentence: ctxSentence,
                            });
                          }
                          void handleLookup(tok.text, ctxSentence);
                        };

                        return (
                          <span
                            key={tok.index}
                            role="button"
                            tabIndex={0}
                            aria-label={`${tok.text}, nivel ${masteryLevel} de 5 (${MASTERY_META[masteryLevel].shortLabel})${
                              isHighPriority ? ', prioridad alta' : ''
                            }`}
                            onMouseEnter={(e) =>
                              scheduleWordHover(
                                e.currentTarget,
                                tok.normalized,
                                tok.text,
                                extractSentenceContext(para.raw, tok.text)
                              )
                            }
                            onMouseLeave={() => {
                              clearHoverTimer();
                              setHoverPreview((prev) =>
                                prev?.normalizedTerm === tok.normalized ? null : prev
                              );
                            }}
                            onClick={(e) => openWordMenu(e.currentTarget)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openWordMenu(e.currentTarget);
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
                  className="mt-8 pt-4 border-t border-[var(--border-default)] flex items-center justify-between gap-3 max-w-[70ch] mx-auto"
                >
                  <button
                    type="button"
                    disabled={safeCurrentPage <= 0}
                    onClick={() => {
                      goToPage(safeCurrentPage - 1);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-1 px-3.5 h-9 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] hover:border-[#F97316] disabled:opacity-40 text-xs font-medium text-[var(--text-primary)] transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Anterior</span>
                  </button>

                  <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
                    Página {safeCurrentPage + 1} / {totalPages}
                  </span>

                  <button
                    type="button"
                    disabled={safeCurrentPage >= totalPages - 1}
                    onClick={() => {
                      goToPage(safeCurrentPage + 1);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-1 px-3.5 h-9 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-40 text-white text-xs font-medium transition-colors"
                  >
                    <span>Siguiente</span>
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </nav>
              )}
            </>
          )}

          <div
            dir="ltr"
            className="mt-8 pt-4 border-t border-[var(--border-default)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)]"
          >
            <span>Toca una palabra para elegir su dominio (1–5) y ver su traducción</span>
            <span>Tip: selecciona 2+ palabras para traducir una frase</span>
          </div>
        </article>

        {/* Right Panel: WordDrawer */}
        <aside
          aria-live="polite"
          className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-5 lg:sticky lg:top-6 shadow-[var(--shadow-card)] space-y-4"
        >
          {lookupLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
              <Loader2 className="w-5 h-5 animate-spin text-[#F97316]" />
              <span>Consultando diccionario...</span>
            </div>
          ) : lookupError ? (
            <div className="p-3 rounded-lg bg-[var(--state-error-bg)] border border-[var(--state-error-border)] text-xs text-[var(--state-error-text)]">
              {lookupError}
            </div>
          ) : selectedEntry ? (
            <>
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--border-default)]">
                <div className="min-w-0">
                  <h2
                    dir={text.isRtl ? 'rtl' : 'ltr'}
                    className="text-xl font-semibold text-[var(--text-primary)] break-words"
                  >
                    {selectedEntry.displayTerm}
                  </h2>
                  {selectedEntry.phonetic && (
                    <p className="text-xs text-[var(--text-muted)] font-mono mt-0.5">
                      {selectedEntry.phonetic}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => speakWord(selectedEntry.displayTerm)}
                    title="Escuchar pronunciación"
                    aria-label="Escuchar pronunciación"
                    className="w-8 h-8 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] hover:bg-[var(--accent-soft-surface)] hover:text-[var(--accent-text)] flex items-center justify-center transition-colors"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingManual((v) => !v)}
                    title="Editar traducción o nota personal"
                    aria-label="Editar traducción o nota personal"
                    className="w-8 h-8 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] hover:bg-[var(--accent-soft-surface)] hover:text-[var(--accent-text)] flex items-center justify-center transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {editingManual ? (
                <form onSubmit={handleSaveManualEdit} className="space-y-3">
                  <div>
                    <label
                      htmlFor="drawer-manual-translation"
                      className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                    >
                      Traducción personalizada
                    </label>
                    <input
                      id="drawer-manual-translation"
                      type="text"
                      value={manualTranslation}
                      onChange={(e) => setManualTranslation(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="drawer-custom-note"
                      className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                    >
                      Nota personal (aparece en SRS)
                    </label>
                    <textarea
                      id="drawer-custom-note"
                      rows={3}
                      value={customNote}
                      onChange={(e) => setCustomNote(e.target.value)}
                      placeholder="Ej. Se usa en contextos formales..."
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-xs text-[var(--text-primary)]"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingManual(false)}
                      className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] text-xs font-medium"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={savingNote}
                      className="px-3 py-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-medium"
                    >
                      {savingNote ? 'Guardando...' : 'Guardar'}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-[var(--text-muted)] font-medium">
                      Traducción
                    </p>
                    <p className="text-base font-semibold text-[var(--text-primary)] mt-1">
                      {selectedEntry.translation}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      {[selectedEntry.partOfSpeech, `fuente: ${selectedEntry.source}`]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>

                  {selectedEntry.explanation && (
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-[var(--text-muted)] font-medium">
                        Definición
                      </p>
                      <p className="text-sm text-[var(--text-secondary)] mt-1 leading-relaxed">
                        {selectedEntry.explanation}
                      </p>
                    </div>
                  )}

                  {selectedEntry.example && (
                    <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)]">
                      <p className="text-xs text-[var(--text-muted)] font-medium mb-1">
                        Ejemplo
                      </p>
                      <p
                        dir={text.isRtl ? 'rtl' : 'ltr'}
                        className="text-sm italic text-[var(--text-primary)]"
                      >
                        {selectedEntry.example}
                      </p>
                    </div>
                  )}

                  {selectedEntry.customNote && (
                    <div className="p-3 rounded-lg bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)]">
                      <p className="text-xs text-[var(--accent-text)] font-medium mb-0.5">
                        Tu nota
                      </p>
                      <p className="text-xs text-[var(--text-primary)]">
                        {selectedEntry.customNote}
                      </p>
                    </div>
                  )}

                  {noteSavedFlash && (
                    <p className="inline-flex items-center gap-1 text-xs text-[var(--state-success-text)]">
                      <Check className="w-3.5 h-3.5" /> Guardado correctamente
                    </p>
                  )}
                </>
              )}

              <div className="pt-2 border-t border-[var(--border-default)] space-y-2">
                {(() => {
                  const currentLevel = getWordMasteryLevel(
                    selectedEntry.normalizedTerm,
                    selectedEntry.status
                  );
                  return (
                    <>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text-muted)] font-medium">
                          Nivel de dominio (atajos 1–5)
                        </span>
                        <span className="font-semibold text-[var(--accent-text)] tabular-nums">
                          {currentLevel}/5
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
                              className={`py-2 rounded-lg text-xs font-semibold border transition-colors ${
                                active
                                  ? 'bg-[#F97316] border-[#F97316] text-white'
                                  : 'bg-[var(--bg-card)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                              }`}
                            >
                              {lvl}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {MASTERY_META[currentLevel].label} — {MASTERY_META[currentLevel].description}
                      </p>
                    </>
                  );
                })()}
              </div>
            </>
          ) : (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Haz clic en cualquier palabra
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Verás su traducción, fonética, pronunciación y podrás ajustar su dominio del 1 al 5.
              </p>
            </div>
          )}
        </aside>
      </div>

      {/* Mobile Bottom Sheet for Phrase / Sentence Translation (no scroll-up) */}
      {selectedPhrase && (
        <div
          dir="ltr"
          role="dialog"
          aria-label="Traducción de la frase seleccionada"
          data-testid="phrase-translation-sheet-mobile"
          className="sm:hidden popover-enter fixed inset-x-3 bottom-24 z-40 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-2xl shadow-[var(--shadow-modal)] p-4 space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs text-[var(--text-primary)] font-medium leading-snug line-clamp-3">
              &ldquo;{selectedPhrase.phrase}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setSelectedPhrase(null)}
              aria-label="Cerrar traducción de frase"
              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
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
                <p className="text-[10px] uppercase tracking-wide font-semibold text-[var(--accent-text)]">
                  Traducción
                </p>
                <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                  {selectedPhrase.translation}
                </p>
              </div>
              <button
                type="button"
                onClick={() => readFromPhrase(selectedPhrase.phrase)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-medium transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Leer desde aquí</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={selectedPhrase.loading}
                onClick={() => void handleTranslateInlinePhrase()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.99] disabled:opacity-60 text-white text-xs font-medium transition-all"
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
                className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-secondary)] shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current text-[#F97316]" aria-hidden="true" />
                <span>Leer</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* LingQ-style Sticky Bottom Lesson Audio Dock */}
      <LessonAudioDock
        textId={text.id}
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
      />
    </div>
  );
}
