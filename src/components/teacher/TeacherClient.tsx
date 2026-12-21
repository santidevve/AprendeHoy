'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Send,
  Sparkles,
} from 'lucide-react';
import { useAppShell } from '@/components/AppShellContext';
import {
  GeminiLiveSession,
  type LiveSessionStatus,
} from '@/lib/geminiLiveClient';
import {
  DEFAULT_LIVE_VOICE,
  LIVE_VOICES,
  MAX_TEACHER_SESSION_SECONDS,
  SCENARIO_LABELS,
  TEACHER_SCENARIOS,
  type LiveVoice,
  type TeacherScenario,
} from '@/lib/teacherPrompt';
import type { CefrLevel } from '@/types/domain';

export interface TeacherReadingContext {
  textId: string;
  title: string;
  languageCode: string;
  languageName: string;
  keywords: string[];
}

interface TeacherClientProps {
  initialLanguageCode: string;
  initialLanguageName: string;
  initialLanguageNativeName: string;
  level: CefrLevel;
  nativeLanguageCode: string;
  readingContext: TeacherReadingContext | null;
}

interface SubtitleLine {
  id: number;
  role: 'user' | 'teacher';
  text: string;
}

interface TokenResponse {
  token?: string;
  model?: string;
  error?: string;
  keywords?: string[];
  language?: { code: string; name: string; nativeName: string };
  level?: string;
  maxSessionSeconds?: number;
  expiresAt?: string;
}

const STATUS_META: Record<
  LiveSessionStatus,
  { label: string; hint: string; dot: string; pulse: boolean }
> = {
  idle: {
    label: 'En espera',
    hint: 'Pulsa «Iniciar clase» para hablar con tu Teacher.',
    dot: 'bg-[var(--text-faint)]',
    pulse: false,
  },
  connecting: {
    label: 'Conectando',
    hint: 'Preparando el micrófono y la sesión de voz…',
    dot: 'bg-[#F97316]',
    pulse: true,
  },
  listening: {
    label: 'Escuchando',
    hint: 'Habla con calma. Tu Teacher te responde en voz alta.',
    dot: 'bg-[#F97316]',
    pulse: true,
  },
  speaking: {
    label: 'Hablando',
    hint: 'El Teacher está hablando. Puedes interrumpirlo con tu voz.',
    dot: 'bg-[#F97316]',
    pulse: true,
  },
  reconnecting: {
    label: 'Reconectando',
    hint: 'Restableciendo la conexión…',
    dot: 'bg-[#F97316]',
    pulse: true,
  },
  ended: {
    label: 'Sesión finalizada',
    hint: 'Puedes iniciar una nueva clase cuando quieras.',
    dot: 'bg-[var(--text-faint)]',
    pulse: false,
  },
  error: {
    label: 'Error de conexión',
    hint: 'Revisa el micrófono y vuelve a intentarlo.',
    dot: 'bg-[var(--state-error-text)]',
    pulse: false,
  },
};

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function TeacherClient({
  initialLanguageCode,
  initialLanguageName,
  initialLanguageNativeName,
  level,
  nativeLanguageCode,
  readingContext,
}: TeacherClientProps) {
  const { setStreakDays } = useAppShell();

  const [scenario, setScenario] = useState<TeacherScenario>(
    readingContext ? 'reading' : 'free'
  );
  const [voice, setVoice] = useState<LiveVoice>(DEFAULT_LIVE_VOICE);
  const [status, setStatus] = useState<LiveSessionStatus>('idle');
  const [tokenBusy, setTokenBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [subtitles, setSubtitles] = useState<SubtitleLine[]>([]);
  const [liveUser, setLiveUser] = useState('');
  const [liveTeacher, setLiveTeacher] = useState('');
  const [usedKeywords, setUsedKeywords] = useState<string[]>([]);
  const [textInput, setTextInput] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [maxSeconds, setMaxSeconds] = useState(MAX_TEACHER_SESSION_SECONDS);
  const [activeLanguageName, setActiveLanguageName] = useState(initialLanguageName);
  const [activeLanguageNativeName, setActiveLanguageNativeName] = useState(
    initialLanguageNativeName
  );
  const [keywords, setKeywords] = useState<string[]>(readingContext?.keywords ?? []);

  const sessionRef = useRef<GeminiLiveSession | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const subtitleIdRef = useRef(1);
  const userDraftRef = useRef('');
  const teacherDraftRef = useRef('');
  const keywordsRef = useRef<string[]>(keywords);
  const maxSecondsRef = useRef<number>(MAX_TEACHER_SESSION_SECONDS);
  const subtitlesEndRef = useRef<HTMLDivElement | null>(null);

  const isActive =
    status === 'connecting' || status === 'listening' || status === 'speaking' || status === 'reconnecting';
  const meta = STATUS_META[status];
  const remainingSeconds = Math.max(0, maxSeconds - elapsedSeconds);
  const languageCode = (readingContext?.languageCode || initialLanguageCode).toLowerCase();
  const activeLanguageLabel = activeLanguageName;
  const activeNativeLabel = activeLanguageNativeName;

  useEffect(() => {
    keywordsRef.current = keywords;
  }, [keywords]);

  useEffect(() => {
    maxSecondsRef.current = maxSeconds;
  }, [maxSeconds]);

  useEffect(() => {
    if (subtitlesEndRef.current) {
      subtitlesEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [subtitles, liveUser, liveTeacher]);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const recordMinutes = useCallback(
    (seconds: number) => {
      if (seconds < 10) return;
      const bounded = Math.min(900, Math.max(5, Math.round(seconds)));
      void fetch('/api/teacher/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seconds: bounded }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { streakDays?: number } | null) => {
          if (typeof data?.streakDays === 'number') {
            setStreakDays(data.streakDays);
          }
        })
        .catch(() => {});
    },
    [setStreakDays]
  );

  const flushDrafts = useCallback(() => {
    const userText = userDraftRef.current.trim();
    const teacherText = teacherDraftRef.current.trim();
    if (userText || teacherText) {
      setSubtitles((prev) => {
        const next = [...prev];
        if (userText) {
          next.push({ id: subtitleIdRef.current++, role: 'user', text: userText });
        }
        if (teacherText) {
          next.push({ id: subtitleIdRef.current++, role: 'teacher', text: teacherText });
        }
        return next;
      });
    }
    userDraftRef.current = '';
    teacherDraftRef.current = '';
    setLiveUser('');
    setLiveTeacher('');
  }, []);

  const scanKeywords = useCallback((text: string) => {
    const lower = text.toLowerCase();
    const found: string[] = [];
    for (const keyword of keywordsRef.current) {
      if (keyword && lower.includes(keyword.toLowerCase())) found.push(keyword);
    }
    if (found.length > 0) {
      setUsedKeywords((prev) => {
        const next = new Set(prev);
        for (const item of found) next.add(item);
        return next.size === prev.length ? prev : Array.from(next);
      });
    }
  }, []);

  const finalizeSession = useCallback(
    (reason?: string) => {
      stopTimer();
      sessionRef.current = null;
      const startedAt = startedAtRef.current;
      startedAtRef.current = null;
      flushDrafts();
      setMuted(false);
      setStatus('ended');
      if (
        reason &&
        reason !== 'manual' &&
        reason !== 'normal' &&
        startedAt &&
        Date.now() - startedAt > 15_000
      ) {
        setErrorMsg(
          'La conexión con el Teacher se cerró antes de tiempo. Puedes reconectar para continuar.'
        );
      }
      if (startedAt) {
        const seconds = Math.round((Date.now() - startedAt) / 1000);
        recordMinutes(seconds);
      }
    },
    [flushDrafts, recordMinutes, stopTimer]
  );

  const handleEndSession = useCallback(() => {
    const session = sessionRef.current;
    sessionRef.current = null;
    stopTimer();
    const startedAt = startedAtRef.current;
    startedAtRef.current = null;
    flushDrafts();
    setMuted(false);
    try {
      session?.close();
    } catch {
      // ignore
    }
    setStatus('ended');
    if (startedAt) {
      recordMinutes(Math.round((Date.now() - startedAt) / 1000));
    }
  }, [flushDrafts, recordMinutes, stopTimer]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopTimer();
      const session = sessionRef.current;
      sessionRef.current = null;
      try {
        session?.close();
      } catch {
        // ignore
      }
    };
  }, [stopTimer]);

  const handleStartSession = async () => {
    if (tokenBusy || isActive) return;
    setErrorMsg(null);
    setTokenBusy(true);
    setSubtitles([]);
    setLiveUser('');
    setLiveTeacher('');
    setUsedKeywords([]);
    userDraftRef.current = '';
    teacherDraftRef.current = '';
    setElapsedSeconds(0);

    try {
      const res = await fetch('/api/teacher/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenario,
          voice,
          ...(readingContext?.textId ? { textId: readingContext.textId } : {}),
        }),
      });
      const data = (await res.json()) as TokenResponse;
      if (!res.ok || !data.token || !data.model) {
        setErrorMsg(data.error || 'No se pudo iniciar la sesión del Teacher Virtual.');
        setStatus('idle');
        return;
      }

      if (data.language) {
        setActiveLanguageName(data.language.name);
        setActiveLanguageNativeName(data.language.nativeName);
      }
      if (Array.isArray(data.keywords)) {
        setKeywords(data.keywords);
        keywordsRef.current = data.keywords;
      }
      const sessionMax = data.maxSessionSeconds ?? MAX_TEACHER_SESSION_SECONDS;
      setMaxSeconds(sessionMax);
      maxSecondsRef.current = sessionMax;

      const session = new GeminiLiveSession({
        token: data.token,
        model: data.model,
        callbacks: {
          onStatus: (nextStatus) => {
            if (nextStatus === 'listening' || nextStatus === 'speaking') {
              setStatus(nextStatus);
            }
          },
          onInputTranscript: (text) => {
            userDraftRef.current += text;
            setLiveUser(userDraftRef.current);
          },
          onOutputTranscript: (text) => {
            teacherDraftRef.current += text;
            setLiveTeacher(teacherDraftRef.current);
            scanKeywords(teacherDraftRef.current);
          },
          onTurnComplete: () => {
            flushDrafts();
          },
          onError: (message) => {
            setErrorMsg(message);
          },
          onClose: (reason) => {
            if (sessionRef.current === session) {
              finalizeSession(reason);
            }
          },
        },
      });
      sessionRef.current = session;

      await session.connect();

      startedAtRef.current = Date.now();
      stopTimer();
      timerRef.current = setInterval(() => {
        if (!startedAtRef.current) return;
        const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsedSeconds(elapsed);
        if (elapsed >= maxSecondsRef.current) {
          handleEndSession();
          setErrorMsg(
            'La sesión alcanzó el límite de 15 minutos del nivel gratuito. Pulsa «Reconectar» para continuar.'
          );
        }
      }, 1000);
    } catch (error) {
      sessionRef.current?.close();
      sessionRef.current = null;
      setStatus('error');
      setErrorMsg(
        error instanceof Error && error.message
          ? error.message
          : 'No se pudo acceder al micrófono. Revisa los permisos de tu navegador.'
      );
    } finally {
      setTokenBusy(false);
    }
  };

  const toggleMute = () => {
    if (!sessionRef.current) return;
    const next = !muted;
    sessionRef.current.setMuted(next);
    setMuted(next);
  };

  const handleSendText = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed || !sessionRef.current) return;
    const sent = sessionRef.current.sendText(trimmed);
    if (!sent) return;
    // Flush any live audio transcript before adding the typed turn
    flushDrafts();
    setSubtitles((prev) => [
      ...prev,
      { id: subtitleIdRef.current++, role: 'user', text: trimmed },
    ]);
    setTextInput('');
  };

  const keywordChips = useMemo(() => keywords.slice(0, 8), [keywords]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] hover:bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Inicio</span>
          </Link>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
              Teacher Virtual
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {activeLanguageLabel} ({activeNativeLabel}) · Nivel {level} · Práctica de voz en tiempo real
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-xs font-medium text-[var(--accent-text)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F97316]" aria-hidden="true" />
            <span>
              {activeLanguageLabel} · {level}
            </span>
          </span>
        </div>
      </header>

      {readingContext && (
        <div className="p-3 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-xs text-[var(--text-primary)] flex flex-wrap items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-[#F97316] shrink-0" aria-hidden="true" />
          <span>
            Práctica de lectura: <strong>{readingContext.title}</strong>
          </span>
          <Link
            href={`/texts/${readingContext.textId}`}
            className="ml-auto text-[var(--accent-text)] font-medium hover:underline"
          >
            Volver al lector
          </Link>
        </div>
      )}

      {/* Voice session card */}
      <section className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-6 shadow-[var(--shadow-card)] space-y-5">
        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-[var(--state-error-bg)] border border-[var(--state-error-border)] text-xs text-[var(--state-error-text)]"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex flex-col md:flex-row md:items-center gap-5">
          {/* Animated status orb */}
          <div className="flex flex-col items-center gap-2.5 shrink-0">
            <div
              className={`w-20 h-20 rounded-full flex items-center justify-center border ${
                isActive
                  ? 'bg-[var(--accent-soft-surface)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                  : status === 'error'
                    ? 'bg-[var(--state-error-bg)] border-[var(--state-error-border)] text-[var(--state-error-text)]'
                    : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-muted)]'
              } ${meta.pulse ? 'voice-pulse' : ''}`}
              aria-hidden="true"
            >
              {status === 'speaking' ? (
                <Sparkles className="w-8 h-8" />
              ) : muted && isActive ? (
                <MicOff className="w-8 h-8" />
              ) : (
                <Mic className="w-8 h-8" />
              )}
            </div>
            <span
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]"
              aria-live="polite"
            >
              <span className={`w-2 h-2 rounded-full ${meta.dot}`} aria-hidden="true" />
              {meta.label}
            </span>
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            <p className="text-sm text-[var(--text-secondary)]">{meta.hint}</p>

            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
              <span className="px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] font-mono tabular-nums">
                Sesión {formatClock(elapsedSeconds)} / {formatClock(maxSeconds)}
              </span>
              {isActive && remainingSeconds <= 60 && (
                <span className="px-2.5 py-1 rounded-lg bg-[var(--state-warning-bg)] border border-[var(--state-warning-border)] text-[var(--state-warning-text)] font-medium">
                  Queda 1 minuto de sesión
                </span>
              )}
              {muted && isActive && (
                <span className="px-2.5 py-1 rounded-lg bg-[var(--state-warning-bg)] border border-[var(--state-warning-border)] text-[var(--state-warning-text)] font-medium">
                  Micrófono silenciado
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="teacher-scenario"
                  className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                >
                  Escenario
                </label>
                <select
                  id="teacher-scenario"
                  value={scenario}
                  disabled={isActive || tokenBusy}
                  onChange={(e) => setScenario(e.target.value as TeacherScenario)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] disabled:opacity-60"
                >
                  {TEACHER_SCENARIOS.map((item) => (
                    <option key={item} value={item}>
                      {SCENARIO_LABELS[item]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="teacher-voice"
                  className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                >
                  Voz del Teacher
                </label>
                <select
                  id="teacher-voice"
                  value={voice}
                  disabled={isActive || tokenBusy}
                  onChange={(e) => setVoice(e.target.value as LiveVoice)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] disabled:opacity-60"
                >
                  {LIVE_VOICES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleStartSession()}
                disabled={tokenBusy || isActive}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40"
              >
                {tokenBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <PhoneCall className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {status === 'ended' || status === 'error' ? 'Reconectar' : 'Iniciar clase'}
                </span>
              </button>

              <button
                type="button"
                onClick={toggleMute}
                disabled={!isActive}
                aria-label={muted ? 'Activar micrófono' : 'Silenciar micrófono'}
                aria-pressed={muted}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border text-sm font-medium transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40 ${
                  muted
                    ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                    : 'bg-[var(--bg-card)] border border-[var(--border-default)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {muted ? (
                  <MicOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Mic className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{muted ? 'Activar micrófono' : 'Silenciar micrófono'}</span>
              </button>

              <button
                type="button"
                onClick={handleEndSession}
                disabled={!isActive && !tokenBusy}
                aria-label="Finalizar sesión"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--state-error-border)] hover:bg-[var(--state-error-bg)] hover:text-[var(--state-error-text)] disabled:opacity-50 text-sm font-medium text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40"
              >
                <PhoneOff className="w-4 h-4" aria-hidden="true" />
                <span>Finalizar sesión</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Subtitles + Keywords */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        <section
          aria-label="Subtítulos en tiempo real"
          className="lg:col-span-2 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-4 shadow-[var(--shadow-card)] space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Subtítulos en tiempo real
            </h2>
            {subtitles.length > 0 && (
              <button
                type="button"
                onClick={() => setSubtitles([])}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Limpiar
              </button>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
            {subtitles.length === 0 && !liveUser && !liveTeacher ? (
              <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                Los subtítulos de tu conversación aparecerán aquí cuando inicies la clase.
              </p>
            ) : (
              <>
                {subtitles.map((line) => (
                  <div
                    key={line.id}
                    className={`p-2.5 rounded-lg text-sm leading-relaxed ${
                      line.role === 'teacher'
                        ? 'bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span className="block text-[10px] uppercase tracking-wide font-semibold text-[var(--text-muted)] mb-0.5">
                      {line.role === 'teacher' ? 'Teacher' : 'Tú'}
                    </span>
                    {line.text}
                  </div>
                ))}
                {liveUser && (
                  <div className="p-2.5 rounded-lg text-sm leading-relaxed bg-[var(--bg-subtle)] text-[var(--text-secondary)] opacity-80">
                    <span className="block text-[10px] uppercase tracking-wide font-semibold text-[var(--text-muted)] mb-0.5">
                      Tú (en vivo)
                    </span>
                    {liveUser}
                  </div>
                )}
                {liveTeacher && (
                  <div className="p-2.5 rounded-lg text-sm leading-relaxed bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[var(--text-primary)] opacity-90">
                    <span className="block text-[10px] uppercase tracking-wide font-semibold text-[var(--text-muted)] mb-0.5">
                      Teacher (en vivo)
                    </span>
                    {liveTeacher}
                  </div>
                )}
              </>
            )}
            <div ref={subtitlesEndRef} />
          </div>

          <form onSubmit={handleSendText} className="flex gap-2 pt-1 border-t border-[var(--border-default)]">
            <label htmlFor="teacher-text-input" className="sr-only">
              Enviar mensaje escrito al Teacher
            </label>
            <input
              id="teacher-text-input"
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              disabled={!isActive}
              placeholder={
                isActive
                  ? 'Escribe un mensaje si no puedes hablar…'
                  : 'Inicia la clase para escribir un mensaje'
              }
              className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!isActive || !textInput.trim()}
              aria-label="Enviar mensaje"
              className="px-3.5 py-2 rounded-lg bg-[var(--text-primary)] text-[var(--bg-card)] text-sm font-medium hover:opacity-90 disabled:opacity-40 inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Enviar</span>
            </button>
          </form>
        </section>

        <aside
          aria-label="Palabras prioritarias de la sesión"
          className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-4 shadow-[var(--shadow-card)] space-y-3"
        >
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Palabras prioritarias
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              El Teacher intentará usarlas durante la conversación.
            </p>
          </div>

          {keywordChips.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {keywordChips.map((keyword) => {
                const used = usedKeywords.some(
                  (item) => item.toLowerCase() === keyword.toLowerCase()
                );
                return (
                  <span
                    key={keyword}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs transition-colors ${
                      used
                        ? 'bg-[#F97316] border-[#F97316] text-white font-medium'
                        : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {keyword}
                  </span>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              Abre una lectura y pulsa «Practicar con Teacher», o marca palabras como
              «Aprendiendo» para practicarlas aquí.
            </p>
          )}

          <div className="pt-2 border-t border-[var(--border-default)] text-xs text-[var(--text-muted)] space-y-1">
            <p>
              Idioma objetivo: <span className="text-[var(--text-secondary)]">{languageCode.toUpperCase()}</span>
            </p>
            <p>
              Idioma nativo de apoyo: <span className="text-[var(--text-secondary)]">{nativeLanguageCode.toUpperCase()}</span>
            </p>
            <p className="text-[11px]">
              Sesión de voz con Gemini Live. En el nivel gratuito la sesión continua dura
              unos 15 minutos.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
