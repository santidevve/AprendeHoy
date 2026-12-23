'use client';

import { useEffect, useId, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  RotateCcw,
  Video,
  X,
} from 'lucide-react';
import { buildYouGlishUrl, getYouGlishLanguage } from '@/lib/youglish';

interface YouGlishWidgetInstance {
  fetch: (query: string, language: string) => void;
  previous: () => void;
  next: () => void;
  replay: () => void;
  pause?: () => void;
}

interface YouGlishApi {
  Widget: new (
    containerId: string,
    options: {
      width?: number | string;
      components?: number;
      events?: {
        onFetchDone?: (event: { totalResult?: number }) => void;
        onVideoChange?: (event: { trackNumber?: number }) => void;
        onError?: () => void;
      };
    }
  ) => YouGlishWidgetInstance;
}

declare global {
  interface Window {
    YG?: YouGlishApi;
    onYouglishAPIReady?: () => void;
    __vocaversoYouGlishPromise?: Promise<void>;
  }
}

function loadYouGlishScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YG) return Promise.resolve();
  if (window.__vocaversoYouGlishPromise) return window.__vocaversoYouGlishPromise;

  window.__vocaversoYouGlishPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://youglish.com/public/emb/widget.js"]'
    );
    const prevReady = window.onYouglishAPIReady;
    window.onYouglishAPIReady = () => {
      prevReady?.();
      resolve();
    };

    if (existing) {
      window.setTimeout(() => {
        if (window.YG) resolve();
        else reject(new Error('YouGlish timeout'));
      }, 6_000);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://youglish.com/public/emb/widget.js';
    script.async = true;
    script.onerror = () => reject(new Error('No se pudo cargar YouGlish'));
    document.head.appendChild(script);
  });

  return window.__vocaversoYouGlishPromise;
}

interface YouGlishWidgetCardProps {
  query: string;
  langCode: string;
  onClose?: () => void;
}

export function YouGlishWidgetCard({
  query,
  langCode,
  onClose,
}: YouGlishWidgetCardProps) {
  const reactId = useId().replace(/:/g, '');
  const containerId = `yg-widget-${reactId}`;
  const widgetRef = useRef<YouGlishWidgetInstance | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>(
    'loading'
  );
  const [totalResults, setTotalResults] = useState<number | null>(null);
  const [trackNumber, setTrackNumber] = useState<number>(1);

  const directUrl = buildYouGlishUrl(query, langCode);
  const ygLanguage = getYouGlishLanguage(langCode);

  useEffect(() => {
    let active = true;
    loadYouGlishScript()
      .then(() => {
        if (!active || !window.YG) return;
        const widget = new window.YG.Widget(containerId, {
          width: 480,
          components: 8415, // caption + speed + controls (minimal YouGlish UI)
          events: {
            onFetchDone: (event) => {
              if (!active) return;
              const total = event.totalResult ?? 0;
              setTotalResults(total);
              setStatus(total > 0 ? 'ready' : 'empty');
            },
            onVideoChange: (event) => {
              if (!active) return;
              if (typeof event.trackNumber === 'number') {
                setTrackNumber(event.trackNumber);
              }
            },
            onError: () => {
              if (!active) return;
              setStatus('error');
            },
          },
        });
        widgetRef.current = widget;
        widget.fetch(query, ygLanguage);
      })
      .catch(() => {
        if (active) setStatus('error');
      });

    return () => {
      active = false;
      try {
        widgetRef.current?.pause?.();
      } catch {
        // ignore
      }
      widgetRef.current = null;
    };
  }, [containerId, query, ygLanguage]);

  return (
    <div
      data-testid="youglish-card"
      className="rounded-xl border border-[var(--accent-soft-border)] bg-[var(--bg-card)] p-3 space-y-2.5 shadow-[var(--shadow-card)]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Video className="w-4 h-4 text-[#F97316] shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
            YouGlish · &ldquo;{query}&rdquo;
          </span>
          {totalResults !== null && totalResults > 0 && (
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
              ({trackNumber}/{totalResults})
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <a
            href={directUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-text)] hover:underline"
          >
            <span>Abrir</span>
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ejemplo de YouGlish"
              className="p-1 rounded hover:bg-[var(--bg-subtle)] text-[var(--text-muted)]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="rounded-lg overflow-hidden bg-[var(--bg-canvas)] border border-[var(--border-default)] min-h-[200px] flex items-center justify-center">
        <div id={containerId} className="w-full" />
      </div>

      {status === 'loading' && (
        <p className="text-[11px] text-[var(--text-muted)]">
          Cargando ejemplos reales en YouTube con subtítulos…
        </p>
      )}
      {status === 'empty' && (
        <p className="text-[11px] text-[var(--text-muted)]">
          No se encontraron clips exactos para &ldquo;{query}&rdquo;. Prueba una palabra más corta o ábrelo en YouGlish.
        </p>
      )}
      {status === 'error' && (
        <p className="text-[11px] text-[var(--text-muted)]">
          Tu navegador bloqueó el reproductor embebido. Usa{' '}
          <a
            href={directUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--accent-text)] font-medium hover:underline"
          >
            Abrir en YouGlish
          </a>{' '}
          para ver el ejemplo en YouTube con subtítulos.
        </p>
      )}

      {status === 'ready' && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => widgetRef.current?.previous()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-default)] hover:border-[#F97316] text-[11px] font-medium text-[var(--text-primary)]"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Anterior</span>
          </button>
          <button
            type="button"
            onClick={() => widgetRef.current?.replay()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-default)] hover:border-[#F97316] text-[11px] font-medium text-[var(--text-primary)]"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Repetir</span>
          </button>
          <button
            type="button"
            onClick={() => widgetRef.current?.next()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F97316] hover:bg-[#EA580C] text-white text-[11px] font-medium"
          >
            <span>Siguiente</span>
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
