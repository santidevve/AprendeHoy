'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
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
} from 'lucide-react';
import { useAppShell } from '@/components/AppShellContext';
import {
  getVoiceLocale,
  getVoicesForLanguage,
  resolveVoiceForLanguage,
} from '@/lib/edgeVoices';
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

  // Phrase selection support
  const [selectedPhrase, setSelectedPhrase] = useState<{
    phrase: string;
    context: string;
  } | null>(null);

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

  const handleStatusChange = useCallback(
    async (nextStatus: VocabStatus) => {
      if (!selectedEntry || statusSaving) return;
      setStatusSaving(true);
      try {
        const res = await fetch('/api/vocabulary/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vocabularyTermId: selectedEntry.vocabularyTermId,
            term: selectedEntry.displayTerm,
            languageId: text.language_id,
            status: nextStatus,
          }),
        });
        const data = await res.json();
        if (!res.ok) return;

        const updated: VocabMapEntry = {
          ...selectedEntry,
          userVocabularyId: data.userVocabulary?.id ?? selectedEntry.userVocabularyId,
          status: nextStatus,
        };
        setSelectedEntry(updated);
        setVocabMap((prev) => ({ ...prev, [updated.normalizedTerm]: updated }));
        if (typeof data.dueCount === 'number') {
          setDueCount(data.dueCount);
        }
      } finally {
        setStatusSaving(false);
      }
    },
    [selectedEntry, statusSaving, text.language_id, setDueCount]
  );

  // Keyboard shortcuts 1 = Nueva, 2 = Aprendiendo, 3 = Conocida
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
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
      if (!selectedEntry) return;
      if (event.key === '1') void handleStatusChange('new');
      if (event.key === '2') void handleStatusChange('learning');
      if (event.key === '3') void handleStatusChange('known');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedEntry, handleStatusChange]);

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

  const handleMouseUpPhrase = () => {
    if (typeof window === 'undefined') return;
    const selection = window.getSelection();
    const raw = selection?.toString().trim() ?? '';
    if (!raw || raw.length > 120) {
      setSelectedPhrase(null);
      return;
    }
    const wordParts = raw.split(/\s+/).filter(Boolean);
    if (wordParts.length >= 2 || (isCjk && raw.length >= 2 && raw.length <= 24)) {
      setSelectedPhrase({ phrase: raw, context: raw });
    } else {
      setSelectedPhrase(null);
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

        <div className="flex items-center gap-1.5">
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

      {/* Phrase Selection Floating Helper */}
      {selectedPhrase && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-xs">
          <span className="text-[var(--text-primary)] truncate">
            Frase seleccionada: <strong>&ldquo;{selectedPhrase.phrase}&rdquo;</strong>
          </span>
          <button
            type="button"
            onClick={() => handleLookup(selectedPhrase.phrase, selectedPhrase.context)}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white font-medium"
          >
            Traducir frase
          </button>
        </div>
      )}

      {/* Compact above-the-fold legend + keyword priority bar */}
      <section
        aria-label="Palabras clave del texto y leyenda"
        className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl px-4 py-3 shadow-[var(--shadow-card)] space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-muted)]">
            <span className="font-medium text-[var(--text-secondary)]">Palabras clave</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-[var(--word-new-bg)] border border-[var(--word-new-border)]" />
              Nueva (1)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-[var(--word-learning-bg)]" />
              Aprendiendo (2)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-transparent border border-[var(--border-default)]" />
              Conocida (3)
            </span>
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
          dir={text.isRtl ? 'rtl' : 'ltr'}
          lang={text.languageCode}
          className="lg:col-span-2 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 md:p-8 shadow-[var(--shadow-card)]"
        >
          <div
            className="font-reader leading-9 text-[var(--text-primary)] space-y-5"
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
                  const isSelected = selectedNormalized === tok.normalized;
                  const isHighPriority = prioritize && highPrioritySet.has(tok.normalized);

                  return (
                    <span
                      key={tok.index}
                      role="button"
                      tabIndex={0}
                      aria-label={`${tok.text}, ${STATUS_LABELS[status]}${
                        isHighPriority ? ', prioridad alta' : ''
                      }`}
                      onClick={() =>
                        handleLookup(
                          tok.text,
                          extractSentenceContext(para.raw, tok.text)
                        )
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          void handleLookup(
                            tok.text,
                            extractSentenceContext(para.raw, tok.text)
                          );
                        }
                      }}
                      className={`word-chip word-${status} ${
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
            className="mt-8 pt-4 border-t border-[var(--border-default)] flex items-center justify-end gap-3 text-xs text-[var(--text-muted)]"
          >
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
                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      Traducción personalizada
                    </label>
                    <input
                      type="text"
                      value={manualTranslation}
                      onChange={(e) => setManualTranslation(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-muted)] mb-1">
                      Nota personal (aparece en SRS)
                    </label>
                    <textarea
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

              <div className="pt-2 border-t border-[var(--border-default)]">
                <p className="text-xs text-[var(--text-muted)] font-medium mb-2">
                  Estado de la palabra (atajos 1, 2, 3)
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['new', 'learning', 'known'] as VocabStatus[]).map((st, idx) => {
                    const active = selectedEntry.status === st;
                    const label =
                      st === 'new'
                        ? 'Nueva'
                        : st === 'learning'
                          ? 'Aprendiendo'
                          : 'Conocida';
                    const activeClass =
                      st === 'learning'
                        ? 'bg-[#F97316] border-[#F97316] text-white'
                        : 'bg-[var(--text-primary)] border-[var(--text-primary)] text-[var(--bg-card)]';
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={statusSaving}
                        onClick={() => handleStatusChange(st)}
                        className={`px-2 py-2 rounded-lg text-xs font-medium border transition-colors ${
                          active
                            ? activeClass
                            : 'bg-[var(--bg-card)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        {idx + 1}. {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Haz clic en cualquier palabra
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Verás su traducción, fonética, pronunciación y podrás añadirla al repaso SRS.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
