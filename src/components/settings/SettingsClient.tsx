'use client';

import { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Moon,
  Smartphone,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useAppShell } from '@/components/AppShellContext';
import { usePwaInstall } from '@/components/PwaRegistrar';
import { AiKeyCard } from '@/components/settings/AiKeyCard';
import { useTheme } from '@/components/ThemeProvider';
import {
  getDefaultVoiceForLanguage,
  getVoicesForLanguage,
} from '@/lib/edgeVoices';
import { cefrToIndex } from '@/lib/krashen';
import type { LanguageRow, ProfileRow } from '@/types/database';
import {
  CEFR_LEVELS,
  type ActiveLanguageContext,
  type CefrLevel,
} from '@/types/domain';

const READING_LEVEL_PRESETS: Array<{
  id: string;
  label: string;
  min: CefrLevel | null;
  max: CefrLevel | null;
}> = [
  { id: 'auto', label: 'Automático (i+1)', min: null, max: null },
  { id: 'a1-a2', label: 'A1 – A2', min: 'A1', max: 'A2' },
  { id: 'b1', label: 'Solo B1', min: 'B1', max: 'B1' },
  { id: 'b2', label: 'Solo B2', min: 'B2', max: 'B2' },
  { id: 'b1-b2', label: 'B1 – B2', min: 'B1', max: 'B2' },
  { id: 'c1-c2', label: 'C1 – C2', min: 'C1', max: 'C2' },
];

interface SettingsClientProps {
  initialProfile: ProfileRow;
  initialActiveLanguage: ActiveLanguageContext;
  languages: LanguageRow[];
}

const NATIVE_LANGUAGE_OPTIONS = [
  { code: 'es', label: 'Español' },
  { code: 'en', label: 'Inglés' },
  { code: 'pt', label: 'Portugués' },
  { code: 'fr', label: 'Francés' },
  { code: 'de', label: 'Alemán' },
  { code: 'it', label: 'Italiano' },
];

const TIMEZONE_OPTIONS = [
  'America/Caracas',
  'America/Bogota',
  'America/Lima',
  'America/Mexico_City',
  'America/Santiago',
  'America/Argentina/Buenos_Aires',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/Madrid',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Rome',
  'Africa/Casablanca',
  'Asia/Tokyo',
  'Asia/Shanghai',
  'Asia/Seoul',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Australia/Sydney',
  'UTC',
];

export function SettingsClient({
  initialProfile,
  initialActiveLanguage,
  languages,
}: SettingsClientProps) {
  const { setActiveLanguage, setDueCount, setStreakDays } = useAppShell();
  const { theme, setTheme } = useTheme();
  const { canInstall, isInstalled, isIos, promptInstall } = usePwaInstall();

  const [name, setName] = useState(initialProfile.name);
  const [nativeLanguageCode, setNativeLanguageCode] = useState(
    initialProfile.native_language_code
  );
  const [targetLanguageCode, setTargetLanguageCode] = useState(
    initialActiveLanguage.code
  );
  const [level, setLevel] = useState<CefrLevel>(initialActiveLanguage.level);
  const [readingLevelMin, setReadingLevelMin] = useState<CefrLevel | null>(
    initialActiveLanguage.readingLevelMin ?? null
  );
  const [readingLevelMax, setReadingLevelMax] = useState<CefrLevel | null>(
    initialActiveLanguage.readingLevelMax ?? null
  );
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(
    initialActiveLanguage.dailyGoalMinutes
  );
  const [preferredTtsVoice, setPreferredTtsVoice] = useState(
    initialProfile.preferred_tts_voice
  );
  const [timezone, setTimezone] = useState(
    initialProfile.timezone || 'America/Caracas'
  );

  const [exportScope, setExportScope] = useState<'active' | 'all'>('active');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);

  const voiceOptions = useMemo(
    () => getVoicesForLanguage(targetLanguageCode),
    [targetLanguageCode]
  );

  const handleTargetLanguageChange = (nextCode: string) => {
    setTargetLanguageCode(nextCode);
    const nextVoices = getVoicesForLanguage(nextCode);
    if (!nextVoices.some((v) => v.id === preferredTtsVoice)) {
      setPreferredTtsVoice(getDefaultVoiceForLanguage(nextCode));
    }
  };

  const handleMinLevelChange = (nextMin: CefrLevel) => {
    setReadingLevelMin(nextMin);
    if (!readingLevelMax || cefrToIndex(nextMin) > cefrToIndex(readingLevelMax)) {
      setReadingLevelMax(nextMin);
    }
  };

  const handleMaxLevelChange = (nextMax: CefrLevel) => {
    setReadingLevelMax(nextMax);
    if (!readingLevelMin || cefrToIndex(nextMax) < cefrToIndex(readingLevelMin)) {
      setReadingLevelMin(nextMax);
    }
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSavedNotice(false);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          nativeLanguageCode,
          targetLanguageCode,
          level,
          readingLevelMin,
          readingLevelMax,
          dailyGoalMinutes: Number(dailyGoalMinutes),
          preferredTtsVoice,
          theme,
          timezone,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudieron guardar los cambios.');
        return;
      }
      if (data.activeLanguage) {
        setActiveLanguage(data.activeLanguage);
        setStreakDays(data.activeLanguage.streakDays);
        setReadingLevelMin(data.activeLanguage.readingLevelMin ?? null);
        setReadingLevelMax(data.activeLanguage.readingLevelMax ?? null);
      }
      if (typeof data.dueCount === 'number') {
        setDueCount(data.dueCount);
      }
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch {
      setErrorMsg('Error de conexión al guardar la configuración.');
    } finally {
      setSaving(false);
    }
  };

  const handleInstallPwa = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      setInstallFeedback('¡Vocaverso instalado correctamente!');
    } else if (outcome === 'dismissed') {
      setInstallFeedback('Instalación cancelada. Puedes intentarlo cuando quieras.');
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="eyebrow-label">Cuenta / Configuración</span>
          <span className="px-3 py-1 rounded-full bg-[var(--bg-card)] border border-[var(--border-default)] text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--text-primary)]">
            {initialActiveLanguage.name} / {level}
          </span>
        </div>
        <div className="space-y-1">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Perfil y preferencias
          </h1>
          <p className="text-sm sm:text-base text-[var(--text-secondary)]">
            Personaliza tu aprendizaje, tu experiencia de lectura y tus datos.
          </p>
        </div>
      </header>

      {/* Main Language & TTS Form */}
      <form
        onSubmit={handleSave}
        className="surface-card p-6 sm:p-7 space-y-6"
      >
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Perfil, idiomas y narración TTS
        </h2>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-[var(--state-error-bg)] border border-[var(--state-error-border)] text-xs text-[var(--state-error-text)]">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
              Tu nombre
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
              Idioma nativo (traducciones)
            </label>
            <select
              value={nativeLanguageCode}
              onChange={(e) => setNativeLanguageCode(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
            >
              {NATIVE_LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
              Idioma que estás estudiando
            </label>
            <select
              value={targetLanguageCode}
              onChange={(e) => handleTargetLanguageChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
            >
              {languages.map((lang) => (
                <option key={lang.id} value={lang.code}>
                  {lang.name} ({lang.native_name})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
              Nivel actual (CEFR)
            </label>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as CefrLevel)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
            >
              {CEFR_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Reading Recommendation Level Range Selector */}
        <div
          id="nivel-lectura"
          data-testid="reading-level-settings"
          className="p-4 sm:p-5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-default)] space-y-4"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span>Nivel de lecturas recomendadas</span>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              Elige si prefieres calibración automática Krashen <strong>i+1</strong> o limitar las sugerencias a un nivel o rango exacto (por ejemplo, <strong>A1–A2</strong>, <strong>Solo B1</strong> o <strong>Solo B2</strong>).
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {READING_LEVEL_PRESETS.map((preset) => {
              const isActive =
                readingLevelMin === preset.min && readingLevelMax === preset.max;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`reading-preset-${preset.id}`}
                  aria-pressed={isActive}
                  onClick={() => {
                    setReadingLevelMin(preset.min);
                    setReadingLevelMax(preset.max);
                  }}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                    isActive
                      ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white shadow-2xs'
                      : 'bg-[var(--bg-card)] border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label
                htmlFor="reading-level-min"
                className="block text-[11px] font-medium text-[var(--text-muted)] mb-1"
              >
                Nivel mínimo (Desde)
              </label>
              <select
                id="reading-level-min"
                data-testid="reading-level-min-select"
                value={readingLevelMin ?? 'AUTO'}
                onChange={(e) => {
                  if (e.target.value === 'AUTO') {
                    setReadingLevelMin(null);
                    setReadingLevelMax(null);
                  } else {
                    handleMinLevelChange(e.target.value as CefrLevel);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] text-xs sm:text-sm text-[var(--text-primary)]"
              >
                <option value="AUTO">Automático (Krashen i+1)</option>
                {CEFR_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="reading-level-max"
                className="block text-[11px] font-medium text-[var(--text-muted)] mb-1"
              >
                Nivel máximo (Hasta)
              </label>
              <select
                id="reading-level-max"
                data-testid="reading-level-max-select"
                value={readingLevelMax ?? 'AUTO'}
                onChange={(e) => {
                  if (e.target.value === 'AUTO') {
                    setReadingLevelMin(null);
                    setReadingLevelMax(null);
                  } else {
                    handleMaxLevelChange(e.target.value as CefrLevel);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] text-xs sm:text-sm text-[var(--text-primary)]"
              >
                <option value="AUTO">Automático (Krashen i+1)</option>
                {CEFR_LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-[11px] text-[var(--accent-text)] font-medium">
            {readingLevelMin && readingLevelMax
              ? readingLevelMin === readingLevelMax
                ? `Filtro activo: recibirás únicamente lecturas sugeridas de nivel ${readingLevelMin}.`
                : `Filtro activo: recibirás únicamente lecturas sugeridas entre ${readingLevelMin} y ${readingLevelMax}.`
              : `Modo automático activo: el sistema buscará lecturas calibradas justo por encima de tu nivel ${level} (Krashen i+1).`}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
              Meta diaria (minutos)
            </label>
            <input
              type="number"
              min={5}
              max={180}
              value={dailyGoalMinutes}
              onChange={(e) => setDailyGoalMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
              Voz neuronal (MS Edge TTS)
            </label>
            <select
              value={preferredTtsVoice}
              onChange={(e) => setPreferredTtsVoice(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
            >
              {voiceOptions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
              Zona horaria (para rachas y meta diaria)
            </label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
            >
              {TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
              {!TIMEZONE_OPTIONS.includes(timezone) && (
                <option value={timezone}>{timezone}</option>
              )}
            </select>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-between gap-3">
          <div>
            {savedNotice ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--state-success-text)]">
                <Check className="w-4 h-4" /> Cambios guardados
              </span>
            ) : (
              <span className="text-xs text-[var(--text-muted)]">
                Los cambios se aplican a este perfil.
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-[#1F1B16] text-sm font-bold transition-colors"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Guardar configuración</span>
          </button>
        </div>
      </form>

      {/* Theme Card */}
      <div className="surface-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            Apariencia
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Crema y naranja en modo claro o carbón cálido (#201B17) para lectura nocturna
          </p>
        </div>
        <div className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] self-start">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              theme === 'light'
                ? 'bg-[var(--accent-soft-bg)] text-[var(--accent-text)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Claro</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              theme === 'dark'
                ? 'bg-[var(--accent-soft-bg)] text-[var(--accent-text)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Moon className="w-3.5 h-3.5" />
            <span>Oscuro</span>
          </button>
        </div>
      </div>

      {/* BYOK AI API Key Card */}
      <AiKeyCard />

      {/* Export Vocabulary (CSV & Anki TSV) */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Exportar mis palabras (CSV / Anki)
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Descarga un respaldo de todas tus palabras guardadas (Aprendiendo y Conocidas)
            </p>
          </div>
          <select
            value={exportScope}
            onChange={(e) => setExportScope(e.target.value as 'active' | 'all')}
            aria-label="Alcance de exportación"
            className="px-3 py-1.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-xs text-[var(--text-primary)] self-start"
          >
            <option value="active">Solo idioma activo</option>
            <option value="all">Todos los idiomas</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <a
            href={`/api/vocabulary/export?format=csv&scope=${exportScope}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[var(--border-default)] hover:border-[#F97316] hover:text-[var(--accent-text)] text-sm font-medium text-[var(--text-primary)] transition-colors"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Descargar CSV</span>
          </a>
          <a
            href={`/api/vocabulary/export?format=tsv&scope=${exportScope}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] hover:bg-[var(--accent-soft-surface)] text-sm font-medium text-[var(--accent-text)] transition-colors"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Descargar para Anki (.tsv)</span>
          </a>
        </div>
      </div>

      {/* Install PWA Card */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 shadow-[var(--shadow-card)] space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#F97316]" aria-hidden="true" />
              <span>Instalar Vocaverso (PWA)</span>
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              {isInstalled
                ? 'Vocaverso ya está instalada en este dispositivo.'
                : isIos
                  ? 'En Safari (iPhone/iPad), toca el botón Compartir y selecciona "Añadir a pantalla de inicio".'
                  : 'Instala Vocaverso como aplicación de escritorio o móvil para acceso instantáneo y lectura con caché offline.'}
            </p>
          </div>

          {canInstall && (
            <button
              type="button"
              onClick={handleInstallPwa}
              className="shrink-0 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-medium transition-colors"
            >
              Instalar app
            </button>
          )}
        </div>
        {installFeedback && (
          <p className="text-xs text-[var(--accent-text)]">{installFeedback}</p>
        )}
      </div>
    </div>
  );
}
