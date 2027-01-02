'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  FileText,
  FileUp,
  Globe,
  Link2,
  Loader2,
  Search,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { useAppShell } from '@/components/AppShellContext';
import { SuggestedReadingsSection } from '@/components/texts/SuggestedReadingsSection';
import { getTopicLabel } from '@/lib/krashen';
import {
  CEFR_LEVELS,
  type AffectiveTasteSummary,
  type CefrLevel,
  type SuggestedReadingItem,
  type TextSource,
  type TextListItem,
} from '@/types/domain';
import type { LanguageRow } from '@/types/database';

interface TextsLibraryClientProps {
  initialTexts: TextListItem[];
  languages: LanguageRow[];
  initialSuggestions?: SuggestedReadingItem[];
  initialTasteSummary?: AffectiveTasteSummary;
}

interface DetectedLanguageInfo {
  code: string;
  name: string;
  nativeName: string;
  confidence: number;
  source: string;
  languageId: number | null;
}

interface TextAiAnalysis {
  detectedLanguage: DetectedLanguageInfo;
  differsFromActive: boolean;
  suggestedLevel: CefrLevel | null;
  suggestedTitle: string | null;
  summaryEs: string | null;
  keywords: string[];
  formattedText: string | null;
  source: 'gemini' | 'fallback';
}

const SOURCE_LABELS: Record<TextSource, string> = {
  url: 'URL',
  file: 'Archivo',
  manual: 'Manual',
};

function LanguageSuggestionBanner({
  detected,
  currentLanguageId,
  onAccept,
}: {
  detected: DetectedLanguageInfo | null;
  currentLanguageId: number;
  onAccept: () => void;
}) {
  if (!detected || detected.languageId === null || detected.languageId === currentLanguageId) {
    return null;
  }
  return (
    <div
      role="status"
      className="p-3 rounded-lg bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] flex flex-wrap items-center justify-between gap-2 text-xs"
    >
      <span className="text-[var(--text-primary)]">
        Idioma detectado: <strong>{detected.name}</strong> ({detected.nativeName}).
      </span>
      <button
        type="button"
        onClick={onAccept}
        className="px-3 py-1.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40"
      >
        Cambiar a {detected.name}
      </button>
    </div>
  );
}

function AiTextAnalysisCard({
  analysis,
  currentLevel,
  onApplyLevel,
  onApplyTitle,
  cleanedApplied,
  onApplyCleanup,
  onRestoreOriginal,
}: {
  analysis: TextAiAnalysis | null;
  currentLevel: CefrLevel;
  onApplyLevel: (level: CefrLevel) => void;
  onApplyTitle?: (title: string) => void;
  cleanedApplied?: boolean;
  onApplyCleanup?: (formatted: string) => void;
  onRestoreOriginal?: () => void;
}) {
  if (!analysis) return null;
  const hasContent =
    analysis.summaryEs ||
    (analysis.suggestedLevel && analysis.suggestedLevel !== currentLevel) ||
    (analysis.suggestedTitle && onApplyTitle) ||
    analysis.keywords.length > 0 ||
    (analysis.formattedText && onApplyCleanup);
  if (!hasContent) return null;

  return (
    <div className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--accent-text)]">
          <Sparkles className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
          <span>
            {analysis.source === 'gemini'
              ? 'Análisis con Google AI Studio'
              : 'Análisis rápido local'}
          </span>
        </span>
        {analysis.suggestedLevel && analysis.suggestedLevel !== currentLevel && (
          <button
            type="button"
            onClick={() => onApplyLevel(analysis.suggestedLevel!)}
            className="px-2 py-0.5 rounded-md bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[var(--accent-text)] font-medium hover:bg-[var(--accent-soft-surface)] transition-colors"
          >
            Usar nivel {analysis.suggestedLevel}
          </button>
        )}
      </div>

      {analysis.summaryEs && (
        <p className="text-[var(--text-secondary)] leading-relaxed">{analysis.summaryEs}</p>
      )}

      {analysis.suggestedTitle && onApplyTitle && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[var(--text-muted)]">
            Título sugerido: <strong className="text-[var(--text-primary)]">{analysis.suggestedTitle}</strong>
          </span>
          <button
            type="button"
            onClick={() => onApplyTitle(analysis.suggestedTitle!)}
            className="text-[var(--accent-text)] font-medium hover:underline"
          >
            Aplicar título
          </button>
        </div>
      )}

      {analysis.keywords.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[var(--text-muted)] mr-0.5">Claves:</span>
          {analysis.keywords.slice(0, 6).map((kw) => (
            <span
              key={kw}
              className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
            >
              {kw}
            </span>
          ))}
        </div>
      )}

      {analysis.formattedText && onApplyCleanup && (
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--border-default)]">
          {cleanedApplied ? (
            <>
              <span className="text-[var(--state-success-text)] font-medium">
                Formato limpio aplicado
              </span>
              {onRestoreOriginal && (
                <button
                  type="button"
                  onClick={onRestoreOriginal}
                  className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline"
                >
                  Restaurar original
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => onApplyCleanup(analysis.formattedText!)}
              className="px-2.5 py-1 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-default)] hover:border-[#F97316] text-[var(--text-primary)] font-medium transition-colors"
            >
              Limpiar saltos de línea con IA
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const EMPTY_TASTE_SUMMARY: AffectiveTasteSummary = {
  likedCount: 0,
  dislikedCount: 0,
  topLikedTopics: [],
  topDislikedTopics: [],
};

export function TextsLibraryClient({
  initialTexts,
  languages,
  initialSuggestions = [],
  initialTasteSummary = EMPTY_TASTE_SUMMARY,
}: TextsLibraryClientProps) {
  const router = useRouter();
  const { activeLanguage } = useAppShell();
  const [texts, setTexts] = useState<TextListItem[]>(initialTexts);
  const [suggestions, setSuggestions] = useState<SuggestedReadingItem[]>(initialSuggestions);
  const [tasteSummary, setTasteSummary] = useState<AffectiveTasteSummary>(initialTasteSummary);
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [onlySuggested, setOnlySuggested] = useState(false);
  const [showAllLanguages, setShowAllLanguages] = useState(false);
  const [ratingBusyId, setRatingBusyId] = useState<string | null>(null);

  // Active modal: null | 'url' | 'file' | 'manual'
  const [modal, setModal] = useState<'url' | 'file' | 'manual' | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // URL import state
  const [importUrl, setImportUrl] = useState('');
  const [extractedPreview, setExtractedPreview] = useState<{
    title: string;
    body: string;
    sourceUrl: string;
    wordCount: number;
  } | null>(null);
  const [urlOriginalBody, setUrlOriginalBody] = useState<string | null>(null);
  const [urlLevel, setUrlLevel] = useState<CefrLevel>(activeLanguage.level);
  const [urlLanguageId, setUrlLanguageId] = useState<number>(activeLanguage.languageId);
  const [urlDetection, setUrlDetection] = useState<DetectedLanguageInfo | null>(null);
  const [urlAnalysis, setUrlAnalysis] = useState<TextAiAnalysis | null>(null);
  const [autoGenerateTts, setAutoGenerateTts] = useState(false);

  // File upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileTitle, setFileTitle] = useState('');
  const [fileLevel, setFileLevel] = useState<CefrLevel>(activeLanguage.level);
  const [fileLanguageId, setFileLanguageId] = useState<number>(activeLanguage.languageId);
  const [fileDetection, setFileDetection] = useState<DetectedLanguageInfo | null>(null);
  const [fileAnalysis, setFileAnalysis] = useState<TextAiAnalysis | null>(null);

  // Manual text state
  const [manualTitle, setManualTitle] = useState('');
  const [manualBody, setManualBody] = useState('');
  const [manualOriginalBody, setManualOriginalBody] = useState<string | null>(null);
  const [manualLevel, setManualLevel] = useState<CefrLevel>(activeLanguage.level);
  const [manualLanguageId, setManualLanguageId] = useState<number>(activeLanguage.languageId);
  const [manualDetection, setManualDetection] = useState<DetectedLanguageInfo | null>(null);
  const [manualAnalysis, setManualAnalysis] = useState<TextAiAnalysis | null>(null);

  const filteredTexts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return texts.filter((t) => {
      if (!showAllLanguages && t.language_id !== activeLanguage.languageId) {
        return false;
      }
      if (onlySuggested && !t.is_suggested) return false;
      if (levelFilter !== 'ALL' && t.level !== levelFilter) return false;
      if (sourceFilter !== 'ALL' && t.source !== sourceFilter) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !(t.body ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    texts,
    search,
    levelFilter,
    sourceFilter,
    onlySuggested,
    showAllLanguages,
    activeLanguage.languageId,
  ]);

  const handleSuggestionsChange = useCallback(
    (nextSuggestions: SuggestedReadingItem[], nextTaste: AffectiveTasteSummary) => {
      setSuggestions(nextSuggestions);
      setTasteSummary(nextTaste);
    },
    []
  );

  const handleRateText = useCallback(
    async (item: TextListItem, rating: 1 | -1) => {
      if (ratingBusyId) return;
      const nextRating = item.user_rating === rating ? null : rating;
      setRatingBusyId(item.id);
      try {
        const res = await fetch(`/api/texts/${item.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userRating: nextRating }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          text?: TextListItem;
          suggestions?: SuggestedReadingItem[];
          tasteSummary?: AffectiveTasteSummary;
        };
        setTexts((prev) =>
          prev.map((t) =>
            t.id === item.id
              ? { ...t, user_rating: data.text?.user_rating ?? nextRating }
              : t
          )
        );
        if (Array.isArray(data.suggestions) && data.tasteSummary) {
          setSuggestions(data.suggestions);
          setTasteSummary(data.tasteSummary);
        }
      } catch {
        // Ignore transient network errors
      } finally {
        setRatingBusyId(null);
      }
    },
    [ratingBusyId]
  );

  const languageName = useCallback(
    (id: number) => languages.find((l) => l.id === id)?.name ?? activeLanguage.name,
    [languages, activeLanguage.name]
  );

  const refreshTexts = useCallback(async () => {
    const res = await fetch('/api/texts?all=1', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { texts: TextListItem[] };
      setTexts(data.texts);
    }
  }, []);

  // Lists no longer carry full bodies: server-side search covers title AND
  // body via the API or-filter, so refetch (debounced) while searching.
  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const q = search.trim();
        const url = q
          ? `/api/texts?all=1&q=${encodeURIComponent(q)}`
          : '/api/texts?all=1';
        const res = await fetch(url, { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as { texts: TextListItem[] };
          setTexts(data.texts);
        }
      } catch {
        // Offline or transient failure: keep the current list.
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const runAnalysis = useCallback(
    async (
      text: string,
      opts?: { title?: string; htmlLang?: string | null; includeCleanup?: boolean }
    ): Promise<TextAiAnalysis | null> => {
      if (text.trim().length < 15) return null;
      try {
        const res = await fetch('/api/texts/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: text.slice(0, 12_000),
            title: opts?.title || undefined,
            htmlLang: opts?.htmlLang ?? null,
            includeCleanup: opts?.includeCleanup ?? true,
          }),
        });
        if (!res.ok) return null;
        return (await res.json()) as TextAiAnalysis;
      } catch {
        return null;
      }
    },
    []
  );

  const openModal = (type: 'url' | 'file' | 'manual') => {
    setErrorMsg(null);
    if (type === 'url') {
      setUrlLanguageId(activeLanguage.languageId);
      setUrlDetection(null);
      setUrlAnalysis(null);
      setUrlOriginalBody(null);
    } else if (type === 'file') {
      setFileLanguageId(activeLanguage.languageId);
      setFileDetection(null);
      setFileAnalysis(null);
      setSelectedFile(null);
      setFileTitle('');
    } else {
      setManualLanguageId(activeLanguage.languageId);
      setManualDetection(null);
      setManualAnalysis(null);
      setManualOriginalBody(null);
    }
    setModal(type);
  };

  const closeModal = () => {
    if (busy) return;
    setModal(null);
    setErrorMsg(null);
  };

  // Escape closes the active modal (unless a request is in progress)
  useEffect(() => {
    if (!modal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        setModal(null);
        setErrorMsg(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, busy]);

  // Debounced live AI analysis for pasted manual text
  useEffect(() => {
    if (modal !== 'manual') return;
    const text = manualBody.trim();
    if (text.length < 25 || manualOriginalBody !== null) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void runAnalysis(text, { title: manualTitle, includeCleanup: true }).then((result) => {
        if (!cancelled && result) {
          setManualAnalysis(result);
          setManualDetection(result.detectedLanguage);
        }
      });
    }, 800);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [manualBody, manualTitle, manualOriginalBody, modal, runAnalysis]);

  const handleExtractUrl = async () => {
    if (!importUrl.trim()) {
      setErrorMsg('Pega una URL válida (https://...).');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setUrlDetection(null);
    setUrlAnalysis(null);
    setUrlOriginalBody(null);
    try {
      const res = await fetch('/api/texts/import-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: importUrl.trim(), save: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo extraer el artículo.');
        return;
      }
      setExtractedPreview({
        title: data.article.title,
        body: data.article.body,
        sourceUrl: data.article.sourceUrl,
        wordCount: data.wordCount,
      });
      if (data.detectedLanguage) {
        setUrlDetection(data.detectedLanguage as DetectedLanguageInfo);
      }
      void runAnalysis(data.article.body, {
        title: data.article.title,
        htmlLang: data.article.htmlLang ?? null,
        includeCleanup: true,
      }).then((analysis) => {
        if (analysis) {
          setUrlAnalysis(analysis);
          setUrlDetection(analysis.detectedLanguage);
        }
      });
    } catch {
      setErrorMsg('Error de red al intentar extraer la URL.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveExtractedUrl = async () => {
    if (!extractedPreview) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/texts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: extractedPreview.title,
          body: extractedPreview.body,
          level: urlLevel,
          source: 'url',
          sourceUrl: extractedPreview.sourceUrl,
          languageId: urlLanguageId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo guardar la lectura.');
        return;
      }

      const createdId = data.text?.id as string | undefined;
      if (autoGenerateTts && createdId) {
        void fetch(`/api/texts/${createdId}/audio`, { method: 'POST' }).catch(() => {});
      }

      setExtractedPreview(null);
      setImportUrl('');
      setModal(null);
      await refreshTexts();
      if (createdId) {
        router.push(`/texts/${createdId}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (file: File | null) => {
    setSelectedFile(file);
    setFileDetection(null);
    setFileAnalysis(null);
    if (!file) return;
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
      // Binary PDFs are extracted and curated server-side via unpdf + Google AI Studio
      return;
    }
    try {
      const content = await file.text();
      const analysis = await runAnalysis(content.slice(0, 12_000), {
        title: file.name.replace(/\.(txt|srt)$/i, ''),
        includeCleanup: false,
      });
      if (analysis) {
        setFileAnalysis(analysis);
        setFileDetection(analysis.detectedLanguage);
      }
    } catch {
      // Ignore unreadable preview; analysis is only a suggestion
    }
  };

  const handleUploadFile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedFile) {
      setErrorMsg('Selecciona un archivo .pdf, .txt o .srt.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('level', fileLevel);
      formData.append('languageId', String(fileLanguageId));
      if (fileTitle.trim()) formData.append('title', fileTitle.trim());

      const res = await fetch('/api/texts/import-file', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo importar el archivo.');
        return;
      }
      setSelectedFile(null);
      setFileTitle('');
      setModal(null);
      await refreshTexts();
      if (data.text?.id) {
        router.push(`/texts/${data.text.id}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveManual = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/texts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: manualTitle,
          body: manualBody,
          level: manualLevel,
          source: 'manual',
          languageId: manualLanguageId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo guardar el texto.');
        return;
      }
      setManualTitle('');
      setManualBody('');
      setModal(null);
      await refreshTexts();
      if (data.text?.id) {
        router.push(`/texts/${data.text.id}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!window.confirm(`¿Eliminar la lectura "${title}" y su audio asociado?`)) {
      return;
    }
    const res = await fetch(`/api/texts/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setTexts((prev) => prev.filter((item) => item.id !== id));
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="eyebrow-label">Lecturas / Biblioteca</span>
          <span className="px-3 py-1 rounded-full bg-[var(--bg-card)] border border-[var(--border-default)] text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--text-primary)]">
            {activeLanguage.name} / {activeLanguage.level}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-5">
          <div className="space-y-1">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-primary)]">
              Lecturas
            </h1>
            <p className="text-sm sm:text-base text-[var(--text-secondary)]">
              Importa artículos web, sube .pdf / .txt / .srt o explora lecturas recomendadas a tu nivel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => openModal('url')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[#1F1B16] text-sm font-bold transition-colors"
            >
              <Link2 className="w-4 h-4" aria-hidden="true" />
              <span>Importar URL</span>
            </button>

            <button
              type="button"
              onClick={() => openModal('file')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-sm font-semibold transition-colors"
            >
              <FileUp className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
              <span>Subir archivo</span>
            </button>

            <button
              type="button"
              onClick={() => openModal('manual')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] text-sm font-semibold transition-colors"
            >
              <FileText className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
              <span>Pegar texto</span>
            </button>
          </div>
        </div>
      </header>

      {/* Krashen i+1 Suggested Readings Crawler Panel */}
      <SuggestedReadingsSection
        suggestions={suggestions}
        tasteSummary={tasteSummary}
        onSuggestionsChange={handleSuggestionsChange}
        onImportedText={refreshTexts}
      />

      {/* Library Section Header & Filter Bar */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
            Tu biblioteca
          </h2>
          <span className="text-xs text-[var(--text-muted)] tabular-nums">
            {filteredTexts.length}{' '}
            {filteredTexts.length === 1 ? 'lectura' : 'lecturas'}
          </span>
        </div>

        <div className="surface-card p-3 sm:p-4 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar lectura por título o contenido..."
              aria-label="Buscar lectura por título o contenido"
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/30 focus:border-[var(--accent-primary)]"
            />
          </div>

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            aria-label="Filtrar por nivel"
            className="px-3.5 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
          >
            <option value="ALL">Nivel: Todos</option>
            {CEFR_LEVELS.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="Filtrar por origen"
            className="px-3.5 py-2 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
          >
            <option value="ALL">Origen: Todos</option>
            <option value="url">URL</option>
            <option value="file">Archivo (.pdf/.txt/.srt)</option>
            <option value="manual">Manual</option>
          </select>

          <button
            type="button"
            data-testid="filter-only-suggested-btn"
            aria-pressed={onlySuggested}
            onClick={() => setOnlySuggested((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
              onlySuggested
                ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                : 'bg-[var(--bg-canvas)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Solo sugeridas</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAllLanguages((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
              showAllLanguages
                ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)] text-[var(--accent-text)]'
                : 'bg-[var(--bg-canvas)] border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{showAllLanguages ? 'Todos los idiomas' : `Solo ${activeLanguage.name}`}</span>
          </button>
        </div>
      </div>

      {/* Readings Grid */}
      {filteredTexts.length === 0 ? (
        <div className="surface-card p-12 text-center space-y-3">
          <BookOpen className="w-9 h-9 mx-auto text-[var(--text-faint)]" aria-hidden="true" />
          <p className="text-base font-semibold text-[var(--text-primary)]">
            No se encontraron lecturas con estos filtros.
          </p>
          <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto">
            {onlySuggested
              ? 'Aún no has importado una lectura sugerida en tu biblioteca. Pulsa «Leer ahora» en cualquiera de las recomendaciones i+1 arriba.'
              : 'Prueba importando una URL, subiendo un archivo o activando todos los idiomas.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredTexts.map((text) => {
            const isRatingBusy = ratingBusyId === text.id;
            return (
              <div
                key={text.id}
                data-testid="library-reading-card"
                className="surface-card-interactive p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {text.is_suggested && (
                      <span
                        data-testid="suggested-library-badge"
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft-bg)] text-[var(--accent-text)] border border-[var(--accent-soft-border)] font-semibold"
                      >
                        <Sparkles className="w-3 h-3" aria-hidden="true" />
                        Lectura sugerida
                      </span>
                    )}
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-medium ${
                        text.source === 'url'
                          ? 'bg-[var(--accent-soft-bg)] text-[var(--accent-text)] border border-[var(--accent-soft-border)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {SOURCE_LABELS[text.source]}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-semibold">
                      {text.level}
                    </span>
                    {showAllLanguages && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                        {text.languageName}
                      </span>
                    )}
                    <span className="ml-auto inline-flex items-center gap-1">
                      {text.audio_status === 'ready' ? (
                        <span className="inline-flex items-center gap-1 text-[var(--accent-text)] font-semibold">
                          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Audio
                        </span>
                      ) : (
                        <span className="text-[var(--text-faint)]">{text.estimatedMinutes} min</span>
                      )}
                    </span>
                  </div>

                  <Link
                    href={`/texts/${text.id}`}
                    className="block group"
                  >
                    <h2
                      dir={text.isRtl ? 'rtl' : 'ltr'}
                      className="font-reader text-lg font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-text)] leading-snug line-clamp-2 transition-colors"
                    >
                      {text.title}
                    </h2>
                  </Link>

                  {Array.isArray(text.topics) && text.topics.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {text.topics.slice(0, 2).map((topicId) => (
                        <span
                          key={topicId}
                          className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[11px] font-medium text-[var(--text-muted)]"
                        >
                          {getTopicLabel(topicId)}
                        </span>
                      ))}
                    </div>
                  )}

                  {text.source_url && (
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {text.source_url.replace(/^https?:\/\//, '')}
                    </p>
                  )}
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent-primary)] rounded-full transition-all"
                        style={{ width: `${text.knownPercentage}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mt-2 tabular-nums">
                      <span>{text.knownPercentage}% conocidas</span>
                      <span>
                        {text.word_count} pal. · {text.estimatedMinutes} min
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/texts/${text.id}`}
                      className="flex-1 text-center py-2.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--accent-primary)] text-[var(--text-primary)] hover:text-white text-sm font-semibold transition-colors"
                    >
                      Abrir lectura
                    </Link>

                    <button
                      type="button"
                      disabled={isRatingBusy}
                      aria-pressed={text.user_rating === 1}
                      aria-label={`Me gustó ${text.title}`}
                      title="Me gustó (recomendar más lecturas similares)"
                      onClick={() => void handleRateText(text, 1)}
                      className={`p-2.5 rounded-xl border transition-colors disabled:opacity-50 ${
                        text.user_rating === 1
                          ? 'bg-[var(--state-success-bg)] border-[var(--state-success-border)] text-[var(--state-success-text)]'
                          : 'border-[var(--border-default)] text-[var(--text-muted)] hover:border-[var(--state-success-border)] hover:text-[var(--state-success-text)]'
                      }`}
                    >
                      <ThumbsUp className="w-4 h-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      disabled={isRatingBusy}
                      aria-pressed={text.user_rating === -1}
                      aria-label={`No me gustó ${text.title}`}
                      title="No me gustó (evitar lecturas similares)"
                      onClick={() => void handleRateText(text, -1)}
                      className={`p-2.5 rounded-xl border transition-colors disabled:opacity-50 ${
                        text.user_rating === -1
                          ? 'bg-[var(--state-error-bg)] border-[var(--state-error-border)] text-[var(--state-error-text)]'
                          : 'border-[var(--border-default)] text-[var(--text-muted)] hover:border-[var(--state-error-border)] hover:text-[var(--state-error-text)]'
                      }`}
                    >
                      <ThumbsDown className="w-4 h-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(text.id, text.title)}
                      aria-label={`Eliminar ${text.title}`}
                      className="p-2.5 rounded-xl border border-[var(--border-default)] text-[var(--text-muted)] hover:bg-[var(--state-error-bg)] hover:text-[var(--state-error-text)] hover:border-[var(--state-error-border)] transition-colors"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL: IMPORT URL */}
      {modal === 'url' && (
        <div
          className="fixed inset-0 z-50 bg-[var(--bg-backdrop)] flex items-center justify-center p-4"
          onClick={() => {
            if (!busy) closeModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Importar lectura desde URL"
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-[var(--shadow-modal)] max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                Importar lectura desde URL
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Cerrar"
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-[var(--state-error-bg)] border border-[var(--state-error-border)] text-xs text-[var(--state-error-text)]">
                {errorMsg}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="url-import-input"
                  className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                >
                  Enlace público del artículo (http:// o https://)
                </label>
                <div className="flex gap-2">
                  <input
                    id="url-import-input"
                    type="url"
                    value={importUrl}
                    onChange={(e) => setImportUrl(e.target.value)}
                    placeholder="https://en.wikipedia.org/wiki/..."
                    className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#F97316]"
                  />
                  <button
                    type="button"
                    onClick={handleExtractUrl}
                    disabled={busy}
                    className="px-4 py-2 rounded-lg bg-[var(--text-primary)] text-[var(--bg-card)] text-xs font-medium hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1.5 shrink-0"
                  >
                    {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Extraer</span>
                  </button>
                </div>
              </div>

              {extractedPreview && (
                <div className="space-y-3 p-4 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--accent-text)]">
                      Vista previa editable (Readability)
                    </span>
                    <span className="text-[var(--text-muted)]">
                      {extractedPreview.wordCount} palabras
                    </span>
                  </div>

                  <LanguageSuggestionBanner
                    detected={urlDetection}
                    currentLanguageId={urlLanguageId}
                    onAccept={() => {
                      if (urlDetection?.languageId) setUrlLanguageId(urlDetection.languageId);
                    }}
                  />

                  <div>
                    <label
                      htmlFor="url-preview-title"
                      className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                    >
                      Título
                    </label>
                    <input
                      id="url-preview-title"
                      type="text"
                      value={extractedPreview.title}
                      onChange={(e) =>
                        setExtractedPreview({ ...extractedPreview, title: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="url-level-select"
                        className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                      >
                        Nivel CEFR estimado
                      </label>
                      <select
                        id="url-level-select"
                        value={urlLevel}
                        onChange={(e) => setUrlLevel(e.target.value as CefrLevel)}
                        className="w-full px-3 py-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
                      >
                        {CEFR_LEVELS.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="url-language-select"
                        className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                      >
                        Idioma
                      </label>
                      <select
                        id="url-language-select"
                        value={urlLanguageId}
                        onChange={(e) => setUrlLanguageId(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
                      >
                        {languages.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="url-preview-body"
                      className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                    >
                      Texto extraído
                    </label>
                    <textarea
                      id="url-preview-body"
                      rows={6}
                      value={extractedPreview.body}
                      onChange={(e) =>
                        setExtractedPreview({ ...extractedPreview, body: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] leading-relaxed"
                    />
                  </div>

                  <AiTextAnalysisCard
                    analysis={urlAnalysis}
                    currentLevel={urlLevel}
                    onApplyLevel={(lvl) => setUrlLevel(lvl)}
                    cleanedApplied={urlOriginalBody !== null}
                    onApplyCleanup={(formatted) => {
                      setUrlOriginalBody(extractedPreview.body);
                      setExtractedPreview({ ...extractedPreview, body: formatted });
                    }}
                    onRestoreOriginal={() => {
                      if (urlOriginalBody !== null) {
                        setExtractedPreview({ ...extractedPreview, body: urlOriginalBody });
                        setUrlOriginalBody(null);
                      }
                    }}
                  />

                  <label
                    htmlFor="url-auto-tts"
                    className="flex items-center gap-2 text-xs text-[var(--text-secondary)]"
                  >
                    <input
                      id="url-auto-tts"
                      type="checkbox"
                      checked={autoGenerateTts}
                      onChange={(e) => setAutoGenerateTts(e.target.checked)}
                      className="accent-[#F97316]"
                    />
                    <span>Generar audio MS Edge TTS automáticamente al guardar</span>
                  </label>
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 rounded-lg border border-[var(--border-default)] text-sm font-medium text-[var(--text-primary)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveExtractedUrl}
                disabled={!extractedPreview || busy}
                className="px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white text-sm font-medium"
              >
                Guardar lectura
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: UPLOAD .TXT / .SRT */}
      {modal === 'file' && (
        <div
          className="fixed inset-0 z-50 bg-[var(--bg-backdrop)] flex items-center justify-center p-4"
          onClick={() => {
            if (!busy) closeModal();
          }}
        >
          <form
            onSubmit={handleUploadFile}
            role="dialog"
            aria-modal="true"
            aria-label="Subir archivo .pdf, .txt o .srt"
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-[var(--shadow-modal)] max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                Subir archivo .pdf, .txt o .srt
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Cerrar"
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-[var(--state-error-bg)] border border-[var(--state-error-border)] text-xs text-[var(--state-error-text)]">
                {errorMsg}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="file-upload-input"
                  className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                >
                  Archivo PDF (máx. 10 MB), texto o subtítulos (máx. 2 MB)
                </label>
                <input
                  id="file-upload-input"
                  type="file"
                  accept=".pdf,.txt,.srt,application/pdf,text/plain"
                  onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
                  className="w-full text-sm text-[var(--text-secondary)] file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-[var(--accent-soft-bg)] file:text-[var(--accent-text)] file:text-xs file:font-medium"
                />
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Los PDFs largos y artículos se limpian y curan automáticamente con Google AI Studio (si tienes clave configurada) y en .srt se eliminan marcas de tiempo y etiquetas HTML.
                </p>
              </div>

              <LanguageSuggestionBanner
                detected={fileDetection}
                currentLanguageId={fileLanguageId}
                onAccept={() => {
                  if (fileDetection?.languageId) setFileLanguageId(fileDetection.languageId);
                }}
              />

              <AiTextAnalysisCard
                analysis={fileAnalysis}
                currentLevel={fileLevel}
                onApplyLevel={(lvl) => setFileLevel(lvl)}
                onApplyTitle={(title) => setFileTitle(title)}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="file-title-input"
                    className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                  >
                    Título personalizado (opcional)
                  </label>
                  <input
                    id="file-title-input"
                    type="text"
                    value={fileTitle}
                    onChange={(e) => setFileTitle(e.target.value)}
                    placeholder="Se toma del nombre del archivo"
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="file-level-select"
                    className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                  >
                    Nivel CEFR
                  </label>
                  <select
                    id="file-level-select"
                    value={fileLevel}
                    onChange={(e) => setFileLevel(e.target.value as CefrLevel)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
                  >
                    {CEFR_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="file-language-select"
                    className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                  >
                    Idioma
                  </label>
                  <select
                    id="file-language-select"
                    value={fileLanguageId}
                    onChange={(e) => setFileLanguageId(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
                  >
                    {languages.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 rounded-lg border border-[var(--border-default)] text-sm font-medium text-[var(--text-primary)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!selectedFile || busy}
                className="px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-1.5"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Importar archivo</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: MANUAL PASTE */}
      {modal === 'manual' && (
        <div
          className="fixed inset-0 z-50 bg-[var(--bg-backdrop)] flex items-center justify-center p-4"
          onClick={() => {
            if (!busy) closeModal();
          }}
        >
          <form
            onSubmit={handleSaveManual}
            role="dialog"
            aria-modal="true"
            aria-label="Pegar texto manual"
            onClick={(e) => e.stopPropagation()}
            className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-[var(--shadow-modal)] max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                Pegar texto manual
              </h2>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Cerrar"
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-[var(--state-error-bg)] border border-[var(--state-error-border)] text-xs text-[var(--state-error-text)]">
                {errorMsg}
              </div>
            )}

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="manual-title-input"
                    className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                  >
                    Título
                  </label>
                  <input
                    id="manual-title-input"
                    type="text"
                    required
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    placeholder="Ej. A Quiet Morning in London"
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="manual-level-select"
                    className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                  >
                    Nivel CEFR
                  </label>
                  <select
                    id="manual-level-select"
                    value={manualLevel}
                    onChange={(e) => setManualLevel(e.target.value as CefrLevel)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
                  >
                    {CEFR_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="manual-language-select"
                    className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                  >
                    Idioma
                  </label>
                  <select
                    id="manual-language-select"
                    value={manualLanguageId}
                    onChange={(e) => setManualLanguageId(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
                  >
                    {languages.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <LanguageSuggestionBanner
                detected={manualDetection}
                currentLanguageId={manualLanguageId}
                onAccept={() => {
                  if (manualDetection?.languageId) setManualLanguageId(manualDetection.languageId);
                }}
              />

              <AiTextAnalysisCard
                analysis={manualAnalysis}
                currentLevel={manualLevel}
                onApplyLevel={(lvl) => setManualLevel(lvl)}
                onApplyTitle={(title) => setManualTitle(title)}
                cleanedApplied={manualOriginalBody !== null}
                onApplyCleanup={(formatted) => {
                  setManualOriginalBody(manualBody);
                  setManualBody(formatted);
                }}
                onRestoreOriginal={() => {
                  if (manualOriginalBody !== null) {
                    setManualBody(manualOriginalBody);
                    setManualOriginalBody(null);
                  }
                }}
              />

              <div>
                <label
                  htmlFor="manual-body-input"
                  className="block text-xs font-medium text-[var(--text-muted)] mb-1"
                >
                  Contenido de la lectura ({languageName(manualLanguageId)})
                </label>
                <textarea
                  id="manual-body-input"
                  rows={8}
                  required
                  value={manualBody}
                  onChange={(e) => {
                    const value = e.target.value;
                    setManualBody(value);
                    if (value.trim().length < 20) {
                      setManualDetection(null);
                      setManualAnalysis(null);
                      setManualOriginalBody(null);
                    }
                  }}
                  placeholder="Pega aquí un artículo, cuento o diálogo..."
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] leading-relaxed"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 rounded-lg border border-[var(--border-default)] text-sm font-medium text-[var(--text-primary)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-1.5"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Guardar lectura</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
