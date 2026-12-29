'use client';

import Link from 'next/link';
import {
  AlignLeft,
  BookOpen,
  Loader2,
  Mic,
  Pause,
  Play,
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
}: LessonAudioDockProps) {
  const modeOptions: Array<{
    id: ReadingMode;
    label: string;
    icon: typeof BookOpen;
  }> = [
    { id: 'scroll', label: 'Scroll', icon: ScrollText },
    { id: 'page', label: 'Página', icon: BookOpen },
    { id: 'sentence', label: 'Oración', icon: AlignLeft },
  ];

  return (
    <div
      data-testid="lesson-audio-dock"
      className="fixed bottom-0 inset-x-0 z-30 md:left-64 bg-[var(--bg-card)]/95 backdrop-blur-sm border-t border-[var(--border-default)] shadow-[0_-4px_20px_rgba(0,0,0,0.06)] px-3 sm:px-6 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]"
    >
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        {/* Left: Audio controls / Generate CTA */}
        <div className="flex items-center gap-2 flex-1 min-w-0">
          {audioStatus === 'ready' && audioUrl ? (
            <>
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pausar audio' : 'Reproducir audio'}
                className="w-9 h-9 rounded-full bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.97] text-white flex items-center justify-center shrink-0 transition-all"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onSkip(-10)}
                aria-label="Retroceder 10 segundos"
                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onSkip(10)}
                aria-label="Adelantar 10 segundos"
                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] shrink-0"
              >
                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              <div className="flex-1 min-w-[80px] flex items-center gap-2">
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
                <span className="hidden lg:inline text-[11px] font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                  {formatClock(currentTime)} / {formatClock(duration)}
                </span>
              </div>

              <select
                value={playbackRate}
                onChange={(e) => onRateChange(Number(e.target.value))}
                aria-label="Velocidad de reproducción"
                className="h-8 px-1.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[11px] font-medium text-[var(--text-primary)] tabular-nums shrink-0"
              >
                {SPEED_OPTIONS.map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}×
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={onToggleLoop}
                aria-pressed={loopEnabled}
                title={readingMode === 'sentence' ? 'Repetir oración actual' : 'Repetir audio'}
                aria-label="Repetir audio"
                className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                  loopEnabled
                    ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                    : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]'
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
                  className={`hidden md:inline-flex items-center px-2 h-7 rounded-lg border text-[11px] font-medium transition-colors shrink-0 ${
                    autoAdvance
                      ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                      : 'border-[var(--border-default)] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  Auto
                </button>
              )}
            </>
          ) : (
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <button
                type="button"
                disabled={audioStatus === 'generating'}
                onClick={() => onGenerateAudio(audioStatus === 'failed')}
                className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-white text-xs font-medium transition-colors shrink-0"
              >
                {audioStatus === 'generating' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {audioStatus === 'generating'
                    ? 'Generando audio…'
                    : audioStatus === 'failed'
                      ? 'Reintentar audio'
                      : 'Generar audio'}
                </span>
              </button>

              <select
                value={selectedVoice}
                onChange={(e) => onVoiceChange(e.target.value)}
                aria-label="Voz neuronal"
                className="hidden sm:block h-8 px-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[11px] text-[var(--text-primary)] max-w-[160px] truncate"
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
                aria-label={browserSpeechActive ? 'Detener voz local' : 'Escuchar con navegador'}
                className="p-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[#F97316] shrink-0"
                title={browserSpeechActive ? 'Detener voz local' : 'Escuchar (voz local)'}
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>

              {audioError && (
                <span className="hidden lg:inline text-[11px] text-[var(--state-error-text)] truncate max-w-[200px]">
                  {audioError}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Center/Right: Mode Switcher + Teacher AI shortcut */}
        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Modo de lectura"
            className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)]"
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
                  className={`inline-flex items-center gap-1 px-2.5 h-7 rounded-md text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-[var(--bg-card)] text-[var(--accent-text)] shadow-xs'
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
            className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] hover:bg-[var(--accent-soft-surface)] text-[11px] font-semibold text-[var(--accent-text)] transition-colors shrink-0"
          >
            <Mic className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Teacher</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
