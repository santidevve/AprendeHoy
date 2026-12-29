'use client';

import Link from 'next/link';
import {
  AlignLeft,
  BookOpen,
  Loader2,
  Mic,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  RotateCcw,
  RotateCw,
  ScrollText,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { AudioStatus } from '@/types/domain';
import type { EdgeVoiceOption } from '@/lib/edgeVoices';

export type ReadingMode = 'scroll' | 'page' | 'sentence';

interface LessonAudioDockProps {
  textId: string;
  focusMode?: boolean;
  readingMode: ReadingMode;
  onReadingModeChange: (mode: ReadingMode) => void;
  audioStatus: AudioStatus;
  audioUrl: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  voices: EdgeVoiceOption[];
  selectedVoice: string;
  onVoiceChange: (voice: string) => void;
  loopEnabled: boolean;
  onToggleLoop: () => void;
  autoAdvance: boolean;
  onToggleAutoAdvance: () => void;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onSkip: (deltaSeconds: number) => void;
  onRateChange: (rate: number) => void;
  onGenerateAudio: (force?: boolean) => void;
  onToggleBrowserSpeech: () => void;
  browserSpeechActive: boolean;
  audioError: string | null;
  timingsSource?: 'exact' | 'estimated';
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75];

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function LessonAudioDock({
  textId,
  focusMode = false,
  readingMode,
  onReadingModeChange,
  audioStatus,
  audioUrl,
  isPlaying,
  currentTime,
  duration,
  playbackRate,
  voices,
  selectedVoice,
  onVoiceChange,
  loopEnabled,
  onToggleLoop,
  autoAdvance,
  onToggleAutoAdvance,
  onTogglePlay,
  onSeek,
  onSkip,
  onRateChange,
  onGenerateAudio,
  onToggleBrowserSpeech,
  browserSpeechActive,
  audioError,
  timingsSource = 'estimated',
}: LessonAudioDockProps) {
  const modeOptions: Array<{
    id: ReadingMode;
    label: string;
    icon: typeof BookOpen;
  }> = [
    { id: 'page', label: 'Página', icon: BookOpen },
    { id: 'sentence', label: 'Oración', icon: AlignLeft },
    { id: 'scroll', label: 'Scroll', icon: ScrollText },
  ];

  const cyclePlaybackRate = () => {
    const currentIdx = SPEED_OPTIONS.indexOf(playbackRate);
    const nextRate = SPEED_OPTIONS[(currentIdx + 1) % SPEED_OPTIONS.length] ?? 1;
    onRateChange(nextRate);
  };

  return (
    <div
      data-testid="lesson-audio-dock"
      className={`fixed bottom-0 inset-x-0 z-30 ${
        focusMode ? 'md:left-0' : 'md:left-64'
      } bg-[var(--bg-card)]/95 backdrop-blur-md border-t border-[var(--border-default)] shadow-[var(--shadow-dock)] px-4 sm:px-6 lg:px-10 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] transition-[left] duration-200`}
    >
      <div className="max-w-[1160px] mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3">
        {/* Left & Center: Audio Player / Generate Audio */}
        <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
          {audioStatus === 'ready' && audioUrl ? (
            <>
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pausar audio' : 'Reproducir audio'}
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] active:scale-[0.96] text-white flex items-center justify-center shrink-0 shadow-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/40"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                )}
              </button>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onSkip(-10)}
                  aria-label="Retroceder 10 segundos"
                  title="Retroceder 10s"
                  className="p-2 rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onSkip(10)}
                  aria-label="Adelantar 10 segundos"
                  title="Adelantar 10s"
                  className="p-2 rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <RotateCw className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 min-w-[100px] flex items-center gap-3">
                <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-[var(--text-muted)] w-9 text-right shrink-0">
                  {formatClock(currentTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, duration)}
                  step={0.1}
                  value={Math.min(currentTime, Math.max(1, duration))}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  aria-label="Progreso del audio"
                  className="orange-slider w-full"
                />
                <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-[var(--text-muted)] w-9 shrink-0">
                  {formatClock(duration)}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={cyclePlaybackRate}
                  aria-label={`Velocidad de reproducción: ${playbackRate}x`}
                  title="Cambiar velocidad de audio"
                  className="h-8 px-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--border-default)] text-xs font-semibold font-mono text-[var(--text-primary)] tabular-nums transition-colors"
                >
                  {playbackRate}×
                </button>

                <button
                  type="button"
                  onClick={onToggleLoop}
                  aria-pressed={loopEnabled}
                  title={readingMode === 'sentence' ? 'Repetir oración actual' : 'Repetir audio'}
                  aria-label="Repetir audio"
                  className={`p-2 rounded-xl border transition-colors ${
                    loopEnabled
                      ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                      : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                {readingMode !== 'scroll' && (
                  <button
                    type="button"
                    onClick={onToggleAutoAdvance}
                    aria-pressed={autoAdvance}
                    title="Avanzar automáticamente con el audio"
                    className={`hidden lg:inline-flex items-center px-2.5 h-8 rounded-xl border text-[11px] font-semibold transition-colors ${
                      autoAdvance
                        ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                        : 'border-[var(--border-default)] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    Auto
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onGenerateAudio(true)}
                  title={
                    timingsSource === 'exact'
                      ? 'Regenerar audio neuronal'
                      : 'Regenerar audio para sincronización exacta'
                  }
                  aria-label="Regenerar audio"
                  className="hidden xl:inline-flex p-2 rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
              <button
                type="button"
                disabled={audioStatus === 'generating'}
                onClick={() => onGenerateAudio(audioStatus === 'failed')}
                className="inline-flex items-center gap-2 px-4 h-10 rounded-full bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-60 text-white text-xs font-semibold shadow-xs transition-all shrink-0"
              >
                {audioStatus === 'generating' ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {audioStatus === 'generating'
                    ? 'Generando narración…'
                    : audioStatus === 'failed'
                      ? 'Reintentar audio'
                      : 'Generar audio neuronal'}
                </span>
              </button>

              <select
                value={selectedVoice}
                onChange={(e) => onVoiceChange(e.target.value)}
                aria-label="Voz neuronal"
                className="hidden sm:block h-9 px-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs font-medium text-[var(--text-primary)] max-w-[180px] truncate"
              >
                {voices.map((voice) => (
                  <option key={voice.id} value={voice.id}>
                    {voice.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={onToggleBrowserSpeech}
                aria-label={browserSpeechActive ? 'Detener voz local' : 'Escuchar con voz del navegador'}
                className={`inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border text-xs font-medium transition-colors shrink-0 ${
                  browserSpeechActive
                    ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                    : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
                title={browserSpeechActive ? 'Detener voz local' : 'Escuchar (voz local)'}
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">
                  {browserSpeechActive ? 'Detener' : 'Voz local'}
                </span>
              </button>

              {audioError && (
                <span className="text-xs text-[var(--state-error-text)] truncate max-w-[240px]">
                  {audioError}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right: Mode Switcher + Teacher AI shortcut */}
        <div className="flex items-center justify-between md:justify-end gap-2.5 shrink-0">
          <div
            role="tablist"
            aria-label="Modo de lectura"
            className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)]"
          >
            {modeOptions.map((item) => {
              const active = readingMode === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`reader-mode-${item.id}`}
                  onClick={() => onReadingModeChange(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 h-7 rounded-lg text-xs font-semibold transition-all ${
                    active
                      ? 'bg-[var(--bg-card)] text-[var(--accent-text)] shadow-2xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <Link
            href={`/teacher?textId=${textId}`}
            className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] hover:bg-[var(--accent-soft-surface)] text-xs font-semibold text-[var(--accent-text)] transition-colors shrink-0"
          >
            <Mic className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Teacher</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
