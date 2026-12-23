'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { AiProvider, MaskedUserAiSettings } from '@/lib/userAiConfig';

export function AiKeyCard() {
  const [settings, setSettings] = useState<MaskedUserAiSettings | null>(null);
  const [provider, setProvider] = useState<AiProvider>('gemini');
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1');
  const [model, setModel] = useState('gpt-4o-mini');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch('/api/settings/ai', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as MaskedUserAiSettings;
        if (!active) return;
        setSettings(data);
        setProvider(data.provider);
        if (data.baseUrl) setBaseUrl(data.baseUrl);
        if (data.model) setModel(data.model);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);
    if (apiKey.trim().length < 8) {
      setNotice({
        kind: 'err',
        text: 'Ingresa una API key válida (mínimo 8 caracteres).',
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/settings/ai', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider,
          apiKey: apiKey.trim(),
          baseUrl: provider === 'openai_compatible' ? baseUrl.trim() : null,
          model: provider === 'openai_compatible' ? model.trim() : null,
        }),
      });
      const data = (await res.json()) as MaskedUserAiSettings & { error?: string };
      if (!res.ok) {
        setNotice({
          kind: 'err',
          text: data.error || 'No se pudo guardar tu API key.',
        });
        return;
      }
      setSettings(data);
      setApiKey('');
      setNotice({
        kind: 'ok',
        text: 'API key cifrada y guardada de forma segura.',
      });
    } catch {
      setNotice({
        kind: 'err',
        text: 'Error de conexión al guardar la API key.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setNotice(null);
    try {
      const res = await fetch('/api/settings/ai', { method: 'DELETE' });
      if (!res.ok) {
        setNotice({ kind: 'err', text: 'No se pudo eliminar la API key.' });
        return;
      }
      const data = (await res.json()) as MaskedUserAiSettings;
      setSettings(data);
      setApiKey('');
      setNotice({ kind: 'ok', text: 'Tu API key fue eliminada.' });
    } catch {
      setNotice({ kind: 'err', text: 'Error de conexión al eliminar la clave.' });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section
      aria-label="Inteligencia Artificial y Teacher Virtual"
      className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 space-y-5 shadow-[var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)] inline-flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#F97316]" aria-hidden="true" />
            <span>Inteligencia Artificial y Teacher Virtual (Tu API Key)</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
            Tu clave se guarda cifrada en servidor (AES-256-GCM) y nunca se vuelve a mostrar completa.
            Recomendamos{' '}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[var(--accent-text)] font-medium hover:underline inline-flex items-center gap-0.5"
            >
              Google AI Studio
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>{' '}
            (gratis) porque desbloquea tanto la <strong>voz en vivo</strong> del Teacher como las misiones y análisis de textos.
          </p>
        </div>

        {!loading && settings?.hasApiKey && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--state-success-bg)] border border-[var(--state-success-border)] text-[11px] font-medium text-[var(--state-success-text)]">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Configurada ({settings.maskedKey})</span>
          </span>
        )}
      </div>

      {!loading && settings?.usingOwnerFallback && !settings.hasApiKey && (
        <div className="p-3 rounded-lg bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-xs text-[var(--text-secondary)] flex items-start gap-2">
          <Sparkles className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Tu cuenta de propietario está usando la clave global de Google AI Studio configurada en el servidor.
            Los demás usuarios deberán añadir su propia clave aquí.
          </span>
        </div>
      )}

      {!loading && settings && !settings.persistenceReady && (
        <div className="p-3 rounded-lg bg-[var(--state-warning-bg)] border border-[var(--state-warning-border)] text-xs text-[var(--state-warning-text)]">
          Falta aplicar la migración <code>0005_user_ai_settings.sql</code> en Supabase para persistir claves de usuarios.
        </div>
      )}

      {notice && (
        <div
          role={notice.kind === 'err' ? 'alert' : 'status'}
          className={`p-3 rounded-lg border text-xs ${
            notice.kind === 'ok'
              ? 'bg-[var(--state-success-bg)] border-[var(--state-success-border)] text-[var(--state-success-text)]'
              : 'bg-[var(--state-error-bg)] border-[var(--state-error-border)] text-[var(--state-error-text)]'
          }`}
        >
          {notice.text}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        <div
          role="radiogroup"
          aria-label="Proveedor de IA"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
        >
          <button
            type="button"
            role="radio"
            aria-checked={provider === 'gemini'}
            onClick={() => setProvider('gemini')}
            className={`text-left p-3 rounded-lg border transition-colors ${
              provider === 'gemini'
                ? 'bg-[var(--accent-soft-bg)] border-[#F97316]'
                : 'bg-[var(--bg-canvas)] border-[var(--border-default)] hover:border-[var(--border-strong)]'
            }`}
          >
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Google AI Studio (Recomendado)
            </p>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              Voz en vivo (Gemini Live) + misiones, feedback y análisis
            </p>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={provider === 'openai_compatible'}
            onClick={() => setProvider('openai_compatible')}
            className={`text-left p-3 rounded-lg border transition-colors ${
              provider === 'openai_compatible'
                ? 'bg-[var(--accent-soft-bg)] border-[#F97316]'
                : 'bg-[var(--bg-canvas)] border-[var(--border-default)] hover:border-[var(--border-strong)]'
            }`}
          >
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Compatible con OpenAI
            </p>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
              Solo texto (OpenAI, Groq, OpenRouter, etc.)
            </p>
          </button>
        </div>

        <div>
          <label
            htmlFor="user-ai-api-key"
            className="block text-xs font-medium text-[var(--text-muted)] mb-1.5"
          >
            {provider === 'gemini'
              ? 'API Key de Google AI Studio'
              : 'API Key compatible con OpenAI'}
          </label>
          <input
            id="user-ai-api-key"
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder={
              settings?.hasApiKey
                ? `Guardada (${settings.maskedKey}) — pega otra para reemplazarla`
                : provider === 'gemini'
                  ? 'AIza...'
                  : 'sk-...'
            }
            className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)]"
          />
        </div>

        {provider === 'openai_compatible' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="user-ai-base-url"
                className="block text-xs font-medium text-[var(--text-muted)] mb-1.5"
              >
                Base URL (HTTPS)
              </label>
              <input
                id="user-ai-base-url"
                type="url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://api.openai.com/v1"
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label
                htmlFor="user-ai-model"
                className="block text-xs font-medium text-[var(--text-muted)] mb-1.5"
              >
                Modelo
              </label>
              <input
                id="user-ai-model"
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="gpt-4o-mini"
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-sm text-[var(--text-primary)]"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="submit"
            disabled={saving || loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.99] disabled:opacity-50 text-white text-sm font-medium transition-all"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>Guardar API key</span>
          </button>

          {settings?.hasApiKey && (
            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--border-default)] hover:border-[var(--state-error-border)] hover:bg-[var(--state-error-bg)] hover:text-[var(--state-error-text)] text-xs font-medium text-[var(--text-secondary)] transition-colors"
            >
              {deleting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Eliminar clave</span>
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
