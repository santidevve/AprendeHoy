'use client';

import { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Moon,
  Smartphone,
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
import type { LanguageRow, ProfileRow } from '@/types/database';
import {
  CEFR_LEVELS,
  type ActiveLanguageContext,
  type CefrLevel,
} from '@/types/domain';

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
    <div className="space-y-6 max-w-2xl">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Configuración
        </h1>
        <p className="text-sm text-[var(--text-muted)] mt-0.5">
          Idiomas, meta diaria, voz neuronal MS Edge TTS, tema y respaldo de vocabulario
        </p>
      </header>

      {/* Main Language & TTS Form */}
      <form
        onSubmit={handleSave}
        className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 space-y-5 shadow-[var(--shadow-card)]"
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
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--state-success-text)]">
                <Check className="w-4 h-4" /> Cambios guardados
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white text-sm font-medium transition-colors"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Guardar configuración</span>
          </button>
        </div>
      </form>

      {/* Theme Card */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Apariencia
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Paleta naranja y gris en modo claro o carbón oscuro para lectura nocturna
          </p>
        </div>
        <div className="inline-flex items-center p-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] self-start">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              theme === 'light'
                ? 'bg-[#F97316] text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Sun className="w-3.5 h-3.5" />
            <span>Claro</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              theme === 'dark'
                ? 'bg-[#F97316] text-white'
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
