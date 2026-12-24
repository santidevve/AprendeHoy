'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Award,
  Check,
  Coins,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Star,
  Video,
  X,
} from 'lucide-react';
import { useAppShell } from '@/components/AppShellContext';
import { CurriculumRoadmap } from '@/components/teacher/CurriculumRoadmap';
import { RewardsAndLeaderboardPanel } from '@/components/teacher/RewardsAndLeaderboardPanel';
import { YouGlishWidgetCard } from '@/components/teacher/YouGlishWidgetCard';
import {
  extractLastQuotedExpression,
  extractYouGlishQueryFromText,
  isDeicticYouGlishRequest,
} from '@/lib/youglish';
import type {
  MissionProgressSnapshot,
  WalletSnapshot,
} from '@/lib/data/gamification';
import {
  GeminiLiveSession,
  type LiveSessionStatus,
} from '@/lib/geminiLiveClient';
import {
  CURRENCY_NAME,
  CURRICULUM_UNITS,
  REWARD_CATALOG,
  getNextCurriculumMission,
  type CurriculumMission,
} from '@/lib/teacherCurriculum';
import {
  DEFAULT_LIVE_VOICE,
  LIVE_VOICES,
  MAX_TEACHER_SESSION_SECONDS,
  SCENARIO_LABELS,
  TEACHER_QUICK_ACTIONS,
  TEACHER_SCENARIOS,
  getFallbackMission,
  normalizeWordForMatch,
  type LiveVoice,
  type TeacherFeedback,
  type TeacherMission,
  type TeacherQuickActionKey,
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
  code?: string;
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
  const { setStreakDays, setDueCount, activeLanguage } = useAppShell();

  const initialScenario: TeacherScenario = readingContext ? 'reading' : 'free';
  const [scenario, setScenario] = useState<TeacherScenario>(initialScenario);
  const [voice, setVoice] = useState<LiveVoice>(DEFAULT_LIVE_VOICE);
  const [status, setStatus] = useState<LiveSessionStatus>('idle');
  const [tokenBusy, setTokenBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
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
  const [newWordInput, setNewWordInput] = useState('');

  // Dynamic AI mission & post-session feedback
  const [customTopic, setCustomTopic] = useState('');
  const [mission, setMission] = useState<TeacherMission>(() =>
    getFallbackMission(initialScenario, readingContext?.title ?? null, 0)
  );
  const [missionSeed, setMissionSeed] = useState(1);
  const [preparingMission, setPreparingMission] = useState(false);
  const [feedback, setFeedback] = useState<TeacherFeedback | null>(null);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [savedPhrases, setSavedPhrases] = useState<Record<string, boolean>>({});

  // Curriculum roadmap, Vocas wallet & evaluation
  const [teacherMode, setTeacherMode] = useState<'free' | 'curriculum' | 'rewards'>('free');
  const [wallet, setWallet] = useState<WalletSnapshot>({
    coins: 0,
    xpTotal: 0,
    streakFreezes: 0,
    persisted: false,
  });
  const [curriculumProgress, setCurriculumProgress] = useState<MissionProgressSnapshot[]>([]);
  const [unlockedUnitBadges, setUnlockedUnitBadges] = useState<string[]>([]);
  const [activeCurriculumMission, setActiveCurriculumMission] =
    useState<CurriculumMission | null>(null);
  const [missionEval, setMissionEval] = useState<{
    missionId: string;
    completed: boolean;
    score: number;
    stars: number;
    criteriaMet: [boolean, boolean, boolean];
    feedbackSummary: string;
    coinsAwarded: number;
    xpAwarded: number;
    unitBadgeEarned: string | null;
    source: 'gemini' | 'fallback';
  } | null>(null);
  const [missionEvalLoading, setMissionEvalLoading] = useState(false);
  const [activeYouGlish, setActiveYouGlish] = useState<string | null>(null);
  const activeCurriculumMissionRef = useRef<CurriculumMission | null>(null);

  const sessionRef = useRef<GeminiLiveSession | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const subtitleIdRef = useRef(1);
  const userDraftRef = useRef('');
  const teacherDraftRef = useRef('');
  const subtitlesRef = useRef<SubtitleLine[]>([]);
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
    subtitlesRef.current = subtitles;
  }, [subtitles]);

  useEffect(() => {
    maxSecondsRef.current = maxSeconds;
  }, [maxSeconds]);

  useEffect(() => {
    activeCurriculumMissionRef.current = activeCurriculumMission;
  }, [activeCurriculumMission]);

  const refreshCurriculum = useCallback(() => {
    fetch('/api/teacher/curriculum', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            wallet?: WalletSnapshot;
            progress?: MissionProgressSnapshot[];
            unlockedUnitBadges?: string[];
          } | null
        ) => {
          if (data?.wallet) setWallet(data.wallet);
          if (Array.isArray(data?.progress)) setCurriculumProgress(data.progress);
          if (Array.isArray(data?.unlockedUnitBadges)) {
            setUnlockedUnitBadges(data.unlockedUnitBadges);
          }
        }
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshCurriculum();
  }, [refreshCurriculum]);

  const evaluateCurriculumMission = useCallback(
    async (transcriptLines: SubtitleLine[]) => {
      const target = activeCurriculumMissionRef.current;
      if (!target) return;
      const userCount = transcriptLines.filter((l) => l.role === 'user').length;
      if (userCount === 0) return;

      setMissionEvalLoading(true);
      try {
        const res = await fetch('/api/teacher/evaluate-mission', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            missionId: target.id,
            transcript: transcriptLines.map((l) => ({ role: l.role, text: l.text })),
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          missionId: string;
          completed: boolean;
          score: number;
          stars: number;
          criteriaMet: [boolean, boolean, boolean];
          feedbackSummary: string;
          coinsAwarded: number;
          xpAwarded: number;
          unitBadgeEarned: string | null;
          wallet?: WalletSnapshot;
          source: 'gemini' | 'fallback';
        };
        setMissionEval({
          missionId: data.missionId,
          completed: data.completed,
          score: data.score,
          stars: data.stars,
          criteriaMet: data.criteriaMet,
          feedbackSummary: data.feedbackSummary,
          coinsAwarded: data.coinsAwarded,
          xpAwarded: data.xpAwarded,
          unitBadgeEarned: data.unitBadgeEarned,
          source: data.source,
        });
        if (data.wallet) setWallet(data.wallet);
        refreshCurriculum();
      } catch {
        // Non-blocking evaluation failure
      } finally {
        setMissionEvalLoading(false);
      }
    },
    [refreshCurriculum]
  );

  const handleStartCurriculumMission = useCallback((selected: CurriculumMission) => {
    setActiveCurriculumMission(selected);
    setScenario(selected.scenario);
    setMission({
      title: selected.title,
      summary: selected.canDo,
      steps: selected.criteria,
      source: 'fallback',
    });
    setKeywords(selected.suggestedWords.slice(0, 8));
    setMissionEval(null);
    setFeedback(null);
    setTeacherMode('free');
  }, []);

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

  const requestFeedback = useCallback(
    async (transcriptLines: SubtitleLine[]) => {
      const userCount = transcriptLines.filter((l) => l.role === 'user').length;
      if (userCount === 0) return;
      setFeedbackLoading(true);
      try {
        const res = await fetch('/api/teacher/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript: transcriptLines.map((l) => ({ role: l.role, text: l.text })),
            keywords: keywordsRef.current.slice(0, 8),
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { feedback?: TeacherFeedback };
        if (data.feedback) setFeedback(data.feedback);
      } catch {
        // Keep session summary non-blocking on feedback failure
      } finally {
        setFeedbackLoading(false);
      }
    },
    []
  );

  const handlePrepareMission = useCallback(
    async (opts?: { targetScenario?: TeacherScenario; nextSeed?: number }) => {
      const targetScenario = opts?.targetScenario ?? scenario;
      const nextSeed = opts?.nextSeed ?? missionSeed;
      setPreparingMission(true);
      setErrorMsg(null);
      try {
        const res = await fetch('/api/teacher/prepare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            scenario: targetScenario,
            textId: readingContext?.textId,
            customTopic: customTopic.trim() || undefined,
            seed: nextSeed,
            existingKeywords: keywordsRef.current,
          }),
        });
        const data = (await res.json()) as {
          mission?: TeacherMission;
          suggestedKeywords?: string[];
          error?: string;
        };
        if (!res.ok) {
          setErrorMsg(data.error || 'No se pudo generar la misión.');
          return;
        }
        if (data.mission) setMission(data.mission);
        if (Array.isArray(data.suggestedKeywords) && data.suggestedKeywords.length > 0) {
          setKeywords((prev) => {
            const next = [...prev];
            for (const word of data.suggestedKeywords!) {
              if (next.length >= 8) break;
              if (!next.some((k) => k.toLowerCase() === word.toLowerCase())) {
                next.push(word);
              }
            }
            return next;
          });
        }
        setMissionSeed(nextSeed + 1);
      } catch {
        setErrorMsg('Error de red al preparar la misión.');
      } finally {
        setPreparingMission(false);
      }
    },
    [scenario, missionSeed, readingContext, customTopic]
  );

  const handleAddCustomWord = () => {
    const trimmed = newWordInput.trim();
    if (!trimmed) return;
    setKeywords((prev) => {
      if (prev.length >= 8 || prev.some((k) => k.toLowerCase() === trimmed.toLowerCase())) {
        return prev;
      }
      return [...prev, trimmed];
    });
    setNewWordInput('');
  };

  const handleRemoveKeyword = (target: string) => {
    setKeywords((prev) => prev.filter((k) => k !== target));
  };

  const handleSavePhraseToSrs = async (term: string, translation?: string) => {
    const res = await fetch('/api/vocabulary/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        term,
        ...(translation?.trim() ? { translation: translation.trim() } : {}),
        languageId: activeLanguage.languageId,
        status: 'learning',
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { dueCount?: number };
      setSavedPhrases((prev) => ({ ...prev, [term]: true }));
      if (typeof data.dueCount === 'number') setDueCount(data.dueCount);
    }
  };

  const flushDrafts = useCallback((): SubtitleLine[] => {
    const userText = userDraftRef.current.trim();
    const teacherText = teacherDraftRef.current.trim();
    let merged = subtitlesRef.current;
    if (userText || teacherText) {
      const next = [...subtitlesRef.current];
      if (userText) {
        next.push({ id: subtitleIdRef.current++, role: 'user', text: userText });
      }
      if (teacherText) {
        next.push({ id: subtitleIdRef.current++, role: 'teacher', text: teacherText });
      }
      merged = next;
      subtitlesRef.current = next;
      setSubtitles(next);
    }
    userDraftRef.current = '';
    teacherDraftRef.current = '';
    setLiveUser('');
    setLiveTeacher('');
    return merged;
  }, []);

  const scanKeywords = useCallback((text: string) => {
    const normalized = normalizeWordForMatch(text);
    if (!normalized) return;
    const found: string[] = [];
    for (const keyword of keywordsRef.current) {
      const needle = normalizeWordForMatch(keyword);
      if (needle && normalized.includes(needle)) found.push(keyword);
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
      const finalTranscript = flushDrafts();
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
      void requestFeedback(finalTranscript);
      void evaluateCurriculumMission(finalTranscript);
    },
    [evaluateCurriculumMission, flushDrafts, recordMinutes, requestFeedback, stopTimer]
  );

  const handleEndSession = useCallback(() => {
    const session = sessionRef.current;
    sessionRef.current = null;
    stopTimer();
    const startedAt = startedAtRef.current;
    startedAtRef.current = null;
    const finalTranscript = flushDrafts();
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
    void requestFeedback(finalTranscript);
    void evaluateCurriculumMission(finalTranscript);
  }, [evaluateCurriculumMission, flushDrafts, recordMinutes, requestFeedback, stopTimer]);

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
    setErrorCode(null);
    setTokenBusy(true);
    setSubtitles([]);
    subtitlesRef.current = [];
    setLiveUser('');
    setLiveTeacher('');
    setUsedKeywords([]);
    setFeedback(null);
    setSavedPhrases({});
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
          mission,
          ...(keywords.length > 0 ? { keywords } : {}),
          ...(readingContext?.textId ? { textId: readingContext.textId } : {}),
        }),
      });
      const data = (await res.json()) as TokenResponse;
      if (!res.ok || !data.token || !data.model) {
        setErrorMsg(data.error || 'No se pudo iniciar la sesión del Teacher Virtual.');
        setErrorCode(data.code ?? null);
        setStatus('idle');
        return;
      }

      if (data.language) {
        setActiveLanguageName(data.language.name);
        setActiveLanguageNativeName(data.language.nativeName);
      }
      if (Array.isArray(data.keywords) && keywords.length === 0) {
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
            scanKeywords(userDraftRef.current);
          },
          onOutputTranscript: (text) => {
            teacherDraftRef.current += text;
            setLiveTeacher(teacherDraftRef.current);
          },
          onTurnComplete: () => {
            const spoken = userDraftRef.current;
            const voiceQuery = extractYouGlishQueryFromText(spoken);
            if (voiceQuery) {
              setActiveYouGlish(voiceQuery);
            } else if (isDeicticYouGlishRequest(spoken)) {
              const lastTeacher = [...subtitlesRef.current]
                .reverse()
                .find((l) => l.role === 'teacher')?.text;
              const inferred =
                extractLastQuotedExpression(lastTeacher) ??
                keywordsRef.current[keywordsRef.current.length - 1] ??
                null;
              if (inferred) {
                setActiveYouGlish(inferred);
              }
            }
            flushDrafts();
          },
          onOpenYouGlish: (expression) => {
            if (expression.trim()) {
              setActiveYouGlish(expression.trim());
            }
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

  const handleQuickAction = (key: TeacherQuickActionKey) => {
    if (!sessionRef.current) return;
    sessionRef.current.sendText(TEACHER_QUICK_ACTIONS[key].prompt);
  };

  const handleSendText = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) return;
    const ygQuery = extractYouGlishQueryFromText(trimmed);
    if (ygQuery) {
      setActiveYouGlish(ygQuery);
    } else if (isDeicticYouGlishRequest(trimmed)) {
      const lastTeacher = [...subtitlesRef.current]
        .reverse()
        .find((l) => l.role === 'teacher')?.text;
      const inferred =
        extractLastQuotedExpression(lastTeacher) ??
        keywordsRef.current[keywordsRef.current.length - 1] ??
        null;
      if (inferred) {
        setActiveYouGlish(inferred);
      }
    }
    if (!sessionRef.current) {
      if (ygQuery || isDeicticYouGlishRequest(trimmed)) setTextInput('');
      return;
    }
    const sent = sessionRef.current.sendText(trimmed);
    if (!sent) return;
    flushDrafts();
    const next = [
      ...subtitlesRef.current,
      { id: subtitleIdRef.current++, role: 'user' as const, text: trimmed },
    ];
    subtitlesRef.current = next;
    setSubtitles(next);
    scanKeywords(trimmed);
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
          <span
            data-testid="teacher-wallet-pill"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] text-xs font-semibold text-[var(--accent-text)] tabular-nums"
          >
            <Coins className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {wallet.coins} {CURRENCY_NAME}
            </span>
            <span className="text-[var(--text-faint)]">·</span>
            <span className="text-[var(--text-secondary)]">{wallet.xpTotal} XP</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-xs font-medium text-[var(--accent-text)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F97316]" aria-hidden="true" />
            <span>
              {activeLanguageLabel} · {level}
            </span>
          </span>
        </div>
      </header>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label="Modo del Teacher Virtual"
        className="inline-flex flex-wrap p-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] gap-1"
      >
        {(
          [
            { id: 'free', label: 'Modo Libre' },
            { id: 'curriculum', label: 'Currículo' },
            { id: 'rewards', label: 'Premios & Ranking' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={teacherMode === item.id}
            onClick={() => setTeacherMode(item.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              teacherMode === item.id
                ? 'bg-[#F97316] text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {teacherMode === 'curriculum' && (
        <CurriculumRoadmap
          units={CURRICULUM_UNITS}
          progress={curriculumProgress}
          unlockedUnitBadges={unlockedUnitBadges}
          activeMissionId={activeCurriculumMission?.id ?? null}
          currencyName={CURRENCY_NAME}
          onStartMission={handleStartCurriculumMission}
        />
      )}

      {teacherMode === 'rewards' && (
        <RewardsAndLeaderboardPanel
          rewards={REWARD_CATALOG}
          wallet={wallet}
          unlockedUnitBadges={unlockedUnitBadges}
          currencyName={CURRENCY_NAME}
          onWalletUpdated={(next) => setWallet(next)}
        />
      )}

      {teacherMode === 'free' && (
        <div className="space-y-5">
      {activeCurriculumMission && (
        <div className="p-3 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-xs text-[var(--text-primary)] flex flex-wrap items-center gap-2">
          <Award className="w-3.5 h-3.5 text-[#F97316] shrink-0" aria-hidden="true" />
          <span>
            Misión del currículo ({activeCurriculumMission.cefr}):{' '}
            <strong>{activeCurriculumMission.title}</strong>
          </span>
          <div className="ml-auto flex items-center gap-3">
            <button
              type="button"
              onClick={() => setTeacherMode('curriculum')}
              className="text-[var(--accent-text)] font-medium hover:underline"
            >
              Ver roadmap
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveCurriculumMission(null);
                setMissionEval(null);
              }}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Salir a libre
            </button>
          </div>
        </div>
      )}

      {(missionEvalLoading || missionEval) && activeCurriculumMission && (
        <section
          aria-label="Resultado de la misión del currículo"
          className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-5 shadow-[var(--shadow-card)] space-y-3"
        >
          {missionEvalLoading ? (
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <Loader2 className="w-4 h-4 animate-spin text-[#F97316]" aria-hidden="true" />
              <span>Evaluando los 3 criterios de tu misión…</span>
            </div>
          ) : (
            missionEval && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      {missionEval.completed
                        ? '¡Misión completada!'
                        : 'Buen intento — sigue practicando'}
                    </h2>
                    <span className="inline-flex items-center gap-0.5">
                      {[1, 2, 3].map((n) => (
                        <Star
                          key={n}
                          className={`w-4 h-4 ${
                            n <= missionEval.stars
                              ? 'fill-[#F97316] text-[#F97316]'
                              : 'text-[var(--text-faint)]'
                          }`}
                          aria-hidden="true"
                        />
                      ))}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-[var(--accent-text)] tabular-nums">
                    +{missionEval.coinsAwarded} {CURRENCY_NAME} · +{missionEval.xpAwarded} XP
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  {missionEval.feedbackSummary}
                </p>
                <ol className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  {activeCurriculumMission.criteria.map((criterion, idx) => {
                    const met = missionEval.criteriaMet[idx];
                    return (
                      <li
                        key={idx}
                        className={`px-3 py-2 rounded-lg border text-xs flex items-start gap-2 ${
                          met
                            ? 'bg-[var(--state-success-bg)] border-[var(--state-success-border)] text-[var(--state-success-text)]'
                            : 'bg-[var(--bg-canvas)] border-[var(--border-default)] text-[var(--text-muted)]'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{criterion}</span>
                      </li>
                    );
                  })}
                </ol>
                {missionEval.unitBadgeEarned && (
                  <p className="text-xs font-semibold text-[var(--accent-text)]">
                    Insignia desbloqueada: {missionEval.unitBadgeEarned}
                  </p>
                )}
                {missionEval.completed && (() => {
                  const next = getNextCurriculumMission(activeCurriculumMission.id);
                  if (!next) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => handleStartCurriculumMission(next)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-medium"
                    >
                      <span>Siguiente misión: {next.title}</span>
                    </button>
                  );
                })()}
              </>
            )
          )}
        </section>
      )}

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
            className="p-3 rounded-lg bg-[var(--state-error-bg)] border border-[var(--state-error-border)] text-xs text-[var(--state-error-text)] flex flex-wrap items-center justify-between gap-2"
          >
            <span>{errorMsg}</span>
            {(errorCode === 'USER_API_KEY_REQUIRED' ||
              errorCode === 'LIVE_REQUIRES_GEMINI_KEY') && (
              <Link
                href="/settings"
                className="shrink-0 font-semibold underline hover:opacity-80"
              >
                Configurar API Key →
              </Link>
            )}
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                  onChange={(e) => {
                    const next = e.target.value as TeacherScenario;
                    setScenario(next);
                    void handlePrepareMission({ targetScenario: next, nextSeed: missionSeed });
                  }}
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
              <div>
                <label
                  htmlFor="teacher-topic"
                  className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                >
                  Tema opcional
                </label>
                <input
                  id="teacher-topic"
                  type="text"
                  value={customTopic}
                  disabled={isActive || tokenBusy}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  placeholder="Ej. farmacia, hotel…"
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] disabled:opacity-60"
                />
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

            {isActive && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-default)]">
                <span className="text-[11px] font-medium text-[var(--text-muted)] mr-1">
                  Ayuda en vivo:
                </span>
                {(Object.keys(TEACHER_QUICK_ACTIONS) as TeacherQuickActionKey[]).map(
                  (key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleQuickAction(key)}
                      className="px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] hover:border-[#F97316] text-xs font-medium text-[var(--text-primary)] transition-colors"
                    >
                      {TEACHER_QUICK_ACTIONS[key].label}
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Dynamic AI Mission */}
      <section
        aria-label="Misión dinámica del Teacher"
        className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-4 shadow-[var(--shadow-card)] space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Misión actual: {mission.title}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">{mission.summary}</p>
          </div>
          <button
            type="button"
            disabled={preparingMission || isActive}
            onClick={() => void handlePrepareMission()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-default)] hover:border-[#F97316] text-xs font-medium text-[var(--text-primary)] disabled:opacity-50 transition-colors"
          >
            {preparingMission ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Generar otra misión</span>
          </button>
        </div>
        <ol className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1">
          {mission.steps.map((step, idx) => (
            <li
              key={idx}
              className="px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)] leading-relaxed"
            >
              <span className="font-semibold text-[var(--accent-text)] mr-1">
                {idx + 1}.
              </span>
              {step}
            </li>
          ))}
        </ol>
      </section>

      {/* Post-session AI Feedback */}
      {(feedbackLoading || feedback) && (
        <section
          aria-label="Feedback de IA de la sesión"
          className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-5 shadow-[var(--shadow-card)] space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Feedback de IA al finalizar
            </h2>
            {feedback && (
              <span className="text-[11px] text-[var(--text-muted)]">
                {feedback.source === 'gemini' ? 'Generado con Google AI Studio' : 'Resumen base'}
              </span>
            )}
          </div>

          {feedbackLoading ? (
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] py-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#F97316]" aria-hidden="true" />
              <span>Analizando tu conversación…</span>
            </div>
          ) : (
            feedback && (
              <div className="space-y-4">
                <p className="text-xs text-[var(--text-primary)] bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] rounded-lg px-3.5 py-2.5">
                  {feedback.encouragement}
                </p>

                {feedback.errors.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wide">
                      Correcciones clave
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      {feedback.errors.map((err, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-xs space-y-1"
                        >
                          <p className="text-[var(--text-muted)]">
                            Dijiste: <span className="line-through">{err.said}</span>
                          </p>
                          <p className="font-semibold text-[var(--text-primary)]">
                            Mejor di: {err.better}
                          </p>
                          <p className="text-[var(--text-secondary)]">{err.explanation}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {feedback.usefulPhrases.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wide">
                      Frases recomendadas para SRS
                    </h3>
                    <div className="space-y-2">
                      {feedback.usefulPhrases.map((phrase) => {
                        const saved = savedPhrases[phrase.term];
                        return (
                          <div
                            key={phrase.term}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-xs"
                          >
                            <div>
                              <span className="font-semibold text-[var(--text-primary)]">
                                {phrase.term}
                              </span>
                              <span className="text-[var(--text-muted)] ml-2">
                                — {phrase.translation}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={saved}
                              onClick={() => void handleSavePhraseToSrs(phrase.term, phrase.translation)}
                              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                                saved
                                  ? 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                                  : 'bg-[#F97316] hover:bg-[#EA580C] text-white'
                              }`}
                            >
                              {saved ? 'Añadida a SRS' : 'Añadir a Repaso SRS'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          )}
        </section>
      )}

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
                onClick={() => {
                  subtitlesRef.current = [];
                  setSubtitles([]);
                }}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Limpiar
              </button>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto subtle-scroll space-y-2.5 pr-1">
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
            {activeYouGlish && (
              <YouGlishWidgetCard
                query={activeYouGlish}
                langCode={languageCode}
                onClose={() => setActiveYouGlish(null)}
              />
            )}
            <div ref={subtitlesEndRef} />
          </div>

          <form onSubmit={handleSendText} className="flex flex-wrap gap-2 pt-1 border-t border-[var(--border-default)]">
            <label htmlFor="teacher-text-input" className="sr-only">
              Enviar mensaje escrito al Teacher o buscar en YouGlish
            </label>
            <input
              id="teacher-text-input"
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={
                isActive
                  ? 'Escribe un mensaje o «ejemplo en youtube de…»'
                  : 'Escribe una palabra o frase para ver en YouGlish…'
              }
              className="flex-1 min-w-[180px] px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)]"
            />
            <button
              type="button"
              disabled={!textInput.trim()}
              onClick={() => {
                const raw = textInput.trim();
                if (!raw) return;
                const extracted = extractYouGlishQueryFromText(raw) ?? raw;
                setActiveYouGlish(extracted);
              }}
              aria-label="Buscar ejemplo de pronunciación en YouGlish"
              className="px-3 py-2 rounded-lg border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-text)] text-xs font-medium hover:bg-[var(--accent-soft-surface)] disabled:opacity-40 inline-flex items-center gap-1.5"
            >
              <Video className="w-3.5 h-3.5" aria-hidden="true" />
              <span>YouGlish</span>
            </button>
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
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Palabras objetivo ({usedKeywords.length}/{keywordChips.length})
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Confirma o añade las palabras a practicar antes de iniciar.
              </p>
            </div>
            {!isActive && (
              <button
                type="button"
                disabled={preparingMission}
                onClick={() => void handlePrepareMission()}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-text)] hover:underline shrink-0"
              >
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                <span>Sugerir</span>
              </button>
            )}
          </div>

          {!isActive && (
            <div className="flex gap-1.5">
              <label htmlFor="teacher-add-keyword" className="sr-only">
                Añadir palabra objetivo
              </label>
              <input
                id="teacher-add-keyword"
                type="text"
                value={newWordInput}
                onChange={(e) => setNewWordInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomWord();
                  }
                }}
                placeholder="Añadir palabra…"
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-xs text-[var(--text-primary)]"
              />
              <button
                type="button"
                onClick={handleAddCustomWord}
                aria-label="Añadir palabra objetivo"
                className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] hover:border-[#F97316] text-xs"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {keywordChips.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {keywordChips.map((keyword) => {
                const used = usedKeywords.some(
                  (item) => item.toLowerCase() === keyword.toLowerCase()
                );
                return (
                  <span
                    key={keyword}
                    className={`inline-flex items-center gap-1 pl-2 ${
                      isActive ? 'pr-2' : 'pr-1'
                    } py-1 rounded-lg border text-xs transition-colors ${
                      used
                        ? 'bg-[#F97316] border-[#F97316] text-white font-medium'
                        : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {used && <Check className="w-3 h-3" aria-hidden="true" />}
                    <span>{keyword}</span>
                    <button
                      type="button"
                      onClick={() => setActiveYouGlish(keyword)}
                      aria-label={`Ver pronunciación de ${keyword} en YouGlish`}
                      title="Ver ejemplo en YouGlish"
                      className="p-0.5 rounded hover:bg-[var(--bg-canvas)]/40 opacity-80 hover:opacity-100"
                    >
                      <Video className="w-3 h-3" aria-hidden="true" />
                    </button>
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => handleRemoveKeyword(keyword)}
                        aria-label={`Quitar ${keyword}`}
                        className="p-0.5 rounded hover:bg-[var(--bg-canvas)] opacity-70 hover:opacity-100"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">
              Añade tus propias palabras o pulsa «Sugerir» para que Google AI Studio proponga algunas.
            </p>
          )}

          <div className="pt-2 border-t border-[var(--border-default)] text-xs text-[var(--text-muted)] space-y-1">
            <p>
              Corrección: <span className="text-[var(--text-secondary)]">Inmediata</span>
            </p>
            <p>
              Idioma objetivo:{' '}
              <span className="text-[var(--text-secondary)]">{languageCode.toUpperCase()}</span>
            </p>
            <p>
              Idioma nativo de apoyo:{' '}
              <span className="text-[var(--text-secondary)]">
                {nativeLanguageCode.toUpperCase()}
              </span>
            </p>
            <p className="text-[11px]">
              Sesión de voz con Gemini Live. En el nivel gratuito la sesión continua dura
              unos 15 minutos.
            </p>
          </div>
        </aside>
      </div>
        </div>
      )}
    </div>
  );
}
