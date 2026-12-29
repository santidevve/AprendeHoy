'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlignLeft,
  ArrowLeft,
  Check,
  ExternalLink,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { useAppShell } from '@/components/AppShellContext';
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
  estimateSentenceTimings,
  findActiveSentenceIndex,
  type SentenceTiming,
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

  // Modo Oración (enabled by default as requested)
  const timingsStorageKey = `vocaverso:timings:${text.id}`;
  const [sentenceMode, setSentenceMode] = useState(true);
  const [exactTimings, setExactTimings] = useState<SentenceTiming[]>([]);
  const [timingsSource, setTimingsSource] = useState<'exact' | 'estimated'>('estimated');
  const activeSentenceRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(timingsStorageKey);
        if (!raw) return;
        const parsed = JSON.parse(raw) as {
          timings?: SentenceTiming[];
          source?: 'exact' | 'estimated';
        };
        if (Array.isArray(parsed?.timings) && parsed.timings.length > 0) {
          setExactTimings(parsed.timings);
          setTimingsSource(parsed.source === 'exact' ? 'exact' : 'estimated');
        }
      } catch {
        // Ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [timingsStorageKey]);

  const activeTimings = useMemo<SentenceTiming[]>(() => {
    if (exactTimings.length > 0) return exactTimings;
    if (duration > 0) return estimateSentenceTimings(text.body, duration);
    return [];
  }, [exactTimings, duration, text.body]);

  const activeSentenceIndex = useMemo(() => {
    if (!sentenceMode || activeTimings.length === 0) return -1;
    return findActiveSentenceIndex(activeTimings, currentTime * 1000);
  }, [sentenceMode, activeTimings, currentTime]);

  useEffect(() => {
    if (!sentenceMode || !isPlaying || activeSentenceIndex < 0) return;
    activeSentenceRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest',
    });
  }, [sentenceMode, isPlaying, activeSentenceIndex]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const maxScrollPctRef = useRef(text.last_read_progress || 0);

  const isCjk = isNoSpaceLanguage(text.languageCode);

  const paragraphs = useMemo(() => {
    return splitIntoParagraphs(text.body).map((rawParagraph, pIndex) => ({
      pIndex,
      raw: rawParagraph,
      tokens: tokenizeParagraph(rawParagraph, text.languageCode),
    }));
  }, [text.body, text.languageCode]);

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
      setAudioStatus('ready');
      if (Array.isArray(data.timings) && data.timings.length > 0) {
        const src = data.timingsSource === 'exact' ? 'exact' : 'estimated';
        setExactTimings(data.timings as SentenceTiming[]);
        setTimingsSource(src);
        try {
          window.localStorage.setItem(
            timingsStorageKey,
            JSON.stringify({ timings: data.timings, source: src })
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

  return (
    <div className="space-y-4">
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
            onClick={() => setSentenceMode((value) => !value)}
            data-testid="sentence-mode-toggle"
            aria-pressed={sentenceMode}
            title="Resaltar la oración exacta que se está reproduciendo"
            className={`inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border text-xs font-medium transition-colors ${
              sentenceMode
                ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                : 'bg-[var(--bg-card)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <AlignLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Modo Oración</span>
          </button>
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

      {/* MS Edge TTS Audio Player Bar */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl px-4 py-3 shadow-[var(--shadow-card)]">
        {audioStatus === 'ready' && audioUrl ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <audio
              ref={audioRef}
              src={audioUrl}
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                if (Number.isFinite(el.duration) && el.duration > 0) {
                  setDuration(el.duration);
                }
                el.playbackRate = playbackRate;
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onEnded={() => setIsPlaying(false)}
              onPause={() => setIsPlaying(false)}
              onPlay={() => setIsPlaying(true)}
            />

            <div className="flex items-center gap-2.5 flex-1 min-w-[230px]">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pausar audio' : 'Reproducir audio'}
                className="w-9 h-9 rounded-full bg-[#F97316] hover:bg-[#EA580C] text-white flex items-center justify-center shrink-0 transition-colors"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => skipAudio(-10)}
                title="Retroceder 10 segundos"
                className="inline-flex items-center gap-0.5 px-2 py-1 rounded text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>10s</span>
              </button>

              <button
                type="button"
                onClick={() => skipAudio(10)}
                title="Adelantar 10 segundos"
                className="inline-flex items-center gap-0.5 px-2 py-1 rounded text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>10s</span>
              </button>

              <div className="flex-1 flex items-center gap-2 min-w-[110px]">
                <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
                  {formatTime(currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, Math.floor(duration))}
                  value={Math.floor(currentTime)}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (audioRef.current) audioRef.current.currentTime = next;
                    setCurrentTime(next);
                  }}
                  aria-label="Progreso del audio"
                  className="orange-slider w-full"
                />
                <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
                  {formatTime(duration)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F97316]" />
                MS Edge TTS cacheado
              </span>

              <select
                value={playbackRate}
                onChange={(e) => handleRateChange(Number(e.target.value))}
                aria-label="Velocidad de reproducción"
                className="px-2 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)]"
              >
                <option value={0.75}>0.75x</option>
                <option value={1}>1.0x</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
              </select>

              <button
                type="button"
                onClick={() => handleGenerateAudio(true)}
                title="Regenerar narración MP3"
                className="p-1.5 rounded-lg border border-[var(--border-default)] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : audioStatus === 'generating' ? (
          <div className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)]">
            <Loader2 className="w-4 h-4 animate-spin text-[#F97316]" />
            <span>Generando narración MP3 con MS Edge TTS y guardando en caché...</span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={selectedVoice}
                onChange={(e) => setSelectedVoice(e.target.value)}
                aria-label="Voz MS Edge TTS"
                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)]"
              >
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => handleGenerateAudio(audioStatus === 'failed')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-medium transition-colors"
              >
                {audioStatus === 'failed' ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reintentar audio</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Generar audio (MS Edge TTS)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={toggleBrowserFallbackSpeech}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-secondary)]"
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {browserSpeechActive ? 'Detener voz local' : 'Escuchar (navegador)'}
                </span>
              </button>
            </div>

            {audioError && (
              <p className="text-xs text-[var(--state-error-text)] w-full">
                {audioError}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Synced Sentence Mode Panel (enabled by default) */}
      {sentenceMode && audioStatus === 'ready' && activeTimings.length > 0 && (
        <section
          aria-label="Modo Oración sincronizado con el audio"
          data-testid="sentence-mode-panel"
          className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-4 shadow-[var(--shadow-card)] space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlignLeft className="w-4 h-4 text-[#F97316]" aria-hidden="true" />
              <h2 className="text-xs font-semibold text-[var(--text-primary)]">
                Modo Oración
              </h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                  timingsSource === 'exact'
                    ? 'bg-[var(--state-success-bg)] text-[var(--state-success-text)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                }`}
              >
                {timingsSource === 'exact' ? 'Sincronía exacta' : 'Estimada'}
              </span>
            </div>
            {timingsSource !== 'exact' && (
              <button
                type="button"
                onClick={() => void handleGenerateAudio(true)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-text)] hover:underline"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                <span>Resincronizar tiempos</span>
              </button>
            )}
          </div>

          <div className="max-h-48 overflow-y-auto subtle-scroll space-y-1 pr-1">
            {activeTimings.map((item, idx) => {
              const isCurrent = idx === activeSentenceIndex;
              return (
                <button
                  key={`${item.index}-${item.startMs}`}
                  ref={isCurrent ? activeSentenceRef : null}
                  type="button"
                  onClick={() => {
                    const el = audioRef.current;
                    if (!el) return;
                    el.currentTime = Math.max(0, item.startMs / 1000);
                    setCurrentTime(el.currentTime);
                    if (el.paused) {
                      void el.play().then(() => setIsPlaying(true)).catch(() => {});
                    }
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm leading-relaxed transition-colors flex items-start gap-2.5 border-l-2 ${
                    isCurrent
                      ? 'bg-[var(--accent-soft-bg)] border-[#F97316] text-[var(--text-primary)] font-medium'
                      : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="text-[11px] font-mono tabular-nums shrink-0 mt-0.5 opacity-75">
                    {formatTime(item.startMs / 1000)}
                  </span>
                  <span dir={text.isRtl ? 'rtl' : 'ltr'} className="flex-1">
                    {item.text}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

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
                <div className="p-2.5 rounded-lg bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] space-y-1">
                  <p className="text-[10px] uppercase tracking-wide font-semibold text-[var(--accent-text)]">
                    Traducción
                  </p>
                  <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                    {selectedPhrase.translation}
                  </p>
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
                    onClick={() => speakWord(selectedPhrase.phrase)}
                    aria-label="Escuchar frase seleccionada"
                    className="p-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] hover:border-[#F97316] text-[var(--text-secondary)]"
                  >
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          )}
          {/* Floating compact 1–5 Mastery Menu */}
          {floatingMenu && (() => {
            const fmStatus: VocabStatus = vocabMap[floatingMenu.normalizedTerm]?.status ?? 'new';
            const fmLevel = getWordMasteryLevel(floatingMenu.normalizedTerm, fmStatus);
            return (
              <div
                dir="ltr"
                role="menu"
                aria-label={`Nivel de dominio para ${floatingMenu.displayTerm}`}
                style={{
                  top: `${Math.max(8, floatingMenu.top)}px`,
                  left: `${Math.max(8, floatingMenu.left)}px`,
                }}
                className="absolute z-20 -translate-y-full -mt-2 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-xl shadow-[var(--shadow-modal)] px-2.5 py-2 space-y-1.5 w-max max-w-[260px]"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
                    {floatingMenu.displayTerm} · {fmLevel}/5
                  </span>
                  <button
                    type="button"
                    onClick={() => setFloatingMenu(null)}
                    aria-label="Cerrar menú de dominio"
                    className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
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
            );
          })()}

          <div
            className="font-reader leading-9 text-[var(--text-primary)] space-y-5 max-w-[70ch] mx-auto"
            style={{ fontSize: `${fontSize}px` }}
          >
            {paragraphs.map((para) => (
              <p key={para.pIndex}>
                {para.tokens.map((tok) => {
                  if (!tok.isWord) {
                    return <span key={tok.index}>{tok.text}</span>;
                  }
                  const entry = vocabMap[tok.normalized];
                  const status: VocabStatus = entry?.status ?? 'new';
                  const masteryLevel = getWordMasteryLevel(tok.normalized, status);
                  const isSelected = selectedNormalized === tok.normalized;
                  const isHighPriority =
                    prioritize && highPrioritySet.has(tok.normalized) && masteryLevel < 5;

                  const openWordMenu = (el: HTMLElement) => {
                    clearHoverTimer();
                    setHoverPreview(null);
                    setSelectedPhrase(null);
                    const articleRect = articleRef.current?.getBoundingClientRect();
                    const wordRect = el.getBoundingClientRect();
                    if (articleRect) {
                      const rawLeft = wordRect.left - articleRect.left;
                      const maxLeft = Math.max(8, articleRect.width - 250);
                      setFloatingMenu({
                        normalizedTerm: tok.normalized,
                        displayTerm: tok.text,
                        top: Math.max(78, wordRect.top - articleRect.top),
                        left: Math.min(Math.max(8, rawLeft), maxLeft),
                      });
                    }
                    void handleLookup(
                      tok.text,
                      extractSentenceContext(para.raw, tok.text)
                    );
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
                      }`}
                    >
                      {tok.text}
                    </span>
                  );
                })}
              </p>
            ))}
          </div>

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
          className="sm:hidden popover-enter fixed inset-x-3 bottom-3 z-40 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-2xl shadow-[var(--shadow-modal)] p-4 space-y-2.5"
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
            <div className="p-3 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] space-y-1">
              <p className="text-[10px] uppercase tracking-wide font-semibold text-[var(--accent-text)]">
                Traducción
              </p>
              <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                {selectedPhrase.translation}
              </p>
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
                onClick={() => speakWord(selectedPhrase.phrase)}
                aria-label="Escuchar frase seleccionada"
                className="p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--text-secondary)]"
              >
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
