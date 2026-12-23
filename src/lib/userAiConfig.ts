/* Per-user BYOK AI configuration resolver.
   - Owner accounts (TEACHER_OWNER_EMAILS) may fall back to the server GEMINI_API_KEY.
   - All other accounts NEVER fall back to the server GEMINI_API_KEY. */

import {
  decryptApiKey,
  encryptApiKey,
  formatMaskedKey,
  getKeyLast4,
} from '@/lib/aiKeyCrypto';
import { getLangModel } from '@/lib/languageDetector';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';

export type AiProvider = 'gemini' | 'openai_compatible';

export const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';

export interface MaskedUserAiSettings {
  provider: AiProvider;
  hasApiKey: boolean;
  maskedKey: string | null;
  baseUrl: string | null;
  model: string | null;
  isOwner: boolean;
  usingOwnerFallback: boolean;
  persistenceReady: boolean;
}

export type ResolvedUserAiConfig =
  | {
      mode: 'gemini';
      apiKey: string;
      model: string;
      source: 'user' | 'owner_env';
    }
  | {
      mode: 'openai_compatible';
      apiKey: string;
      baseUrl: string;
      model: string;
      source: 'user';
    }
  | {
      mode: 'none';
      isOwner: boolean;
    };

interface DemoAiRecord {
  provider: AiProvider;
  apiKey: string;
  keyLast4: string;
  baseUrl: string | null;
  model: string | null;
}

declare global {
  var __vocaversoUserAiDemo: Map<string, DemoAiRecord> | undefined;
}

function getDemoAiMap(): Map<string, DemoAiRecord> {
  if (!globalThis.__vocaversoUserAiDemo) {
    globalThis.__vocaversoUserAiDemo = new Map();
  }
  return globalThis.__vocaversoUserAiDemo;
}

export function isOwnerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;

  const raw = process.env.TEACHER_OWNER_EMAILS?.trim();
  if (!raw) return false;

  return raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .includes(normalized);
}

/**
 * Validates user-supplied OpenAI-compatible base URLs to prevent SSRF.
 * Only HTTPS public hosts are permitted (no localhost, loopback, or private IP ranges).
 */
export function validateOpenAiBaseUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return null;
  }

  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
}

function hasServerGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export async function getUserAiSettingsMasked(
  userId: string,
  userEmail?: string | null
): Promise<MaskedUserAiSettings> {
  const owner = isOwnerEmail(userEmail);
  const serverKeyAvailable = hasServerGeminiKey();

  if (!isSupabaseConfigured()) {
    const rec = getDemoAiMap().get(userId);
    if (rec) {
      return {
        provider: rec.provider,
        hasApiKey: true,
        maskedKey: formatMaskedKey(rec.keyLast4),
        baseUrl: rec.baseUrl,
        model: rec.model,
        isOwner: owner,
        usingOwnerFallback: false,
        persistenceReady: true,
      };
    }
    return {
      provider: 'gemini',
      hasApiKey: false,
      maskedKey: null,
      baseUrl: null,
      model: null,
      isOwner: owner,
      usingOwnerFallback: owner && serverKeyAvailable,
      persistenceReady: true,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('user_ai_settings')
    .select('provider, key_last4, base_url, model')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    return {
      provider: 'gemini',
      hasApiKey: false,
      maskedKey: null,
      baseUrl: null,
      model: null,
      isOwner: owner,
      usingOwnerFallback: owner && serverKeyAvailable,
      persistenceReady: false,
    };
  }

  if (!data) {
    return {
      provider: 'gemini',
      hasApiKey: false,
      maskedKey: null,
      baseUrl: null,
      model: null,
      isOwner: owner,
      usingOwnerFallback: owner && serverKeyAvailable,
      persistenceReady: true,
    };
  }

  const row = data as {
    provider: AiProvider;
    key_last4: string;
    base_url: string | null;
    model: string | null;
  };

  return {
    provider: row.provider,
    hasApiKey: true,
    maskedKey: formatMaskedKey(row.key_last4),
    baseUrl: row.base_url,
    model: row.model,
    isOwner: owner,
    usingOwnerFallback: false,
    persistenceReady: true,
  };
}

export async function saveUserAiSettings(input: {
  userId: string;
  userEmail?: string | null;
  provider: AiProvider;
  apiKey: string;
  baseUrl?: string | null;
  model?: string | null;
}): Promise<
  | { ok: true; settings: MaskedUserAiSettings }
  | { ok: false; status: number; error: string }
> {
  const cleanKey = input.apiKey.trim();
  if (cleanKey.length < 8 || cleanKey.length > 300) {
    return {
      ok: false,
      status: 400,
      error: 'La API key debe tener entre 8 y 300 caracteres.',
    };
  }

  let validatedBaseUrl: string | null = null;
  if (input.provider === 'openai_compatible') {
    const candidate = input.baseUrl?.trim() || DEFAULT_OPENAI_BASE_URL;
    validatedBaseUrl = validateOpenAiBaseUrl(candidate);
    if (!validatedBaseUrl) {
      return {
        ok: false,
        status: 400,
        error:
          'La Base URL debe usar HTTPS y apuntar a un dominio público válido (sin localhost ni IPs privadas).',
      };
    }
  }

  const cleanModel =
    input.model?.trim() ||
    (input.provider === 'openai_compatible' ? DEFAULT_OPENAI_MODEL : getLangModel());
  const keyLast4 = getKeyLast4(cleanKey);

  if (!isSupabaseConfigured()) {
    getDemoAiMap().set(input.userId, {
      provider: input.provider,
      apiKey: cleanKey,
      keyLast4,
      baseUrl: validatedBaseUrl,
      model: cleanModel,
    });
    return {
      ok: true,
      settings: await getUserAiSettingsMasked(input.userId, input.userEmail),
    };
  }

  let encrypted: string;
  try {
    encrypted = encryptApiKey(cleanKey);
  } catch {
    return {
      ok: false,
      status: 503,
      error:
        'El cifrado del servidor no está configurado todavía (falta AI_KEY_ENCRYPTION_SECRET).',
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from('user_ai_settings').upsert(
    {
      user_id: input.userId,
      provider: input.provider,
      encrypted_api_key: encrypted,
      key_last4: keyLast4,
      base_url: validatedBaseUrl,
      model: cleanModel,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    return {
      ok: false,
      status: 503,
      error:
        'No se pudo guardar tu API key. Aplica la migración 0005 en Supabase y vuelve a intentarlo.',
    };
  }

  return {
    ok: true,
    settings: await getUserAiSettingsMasked(input.userId, input.userEmail),
  };
}

export async function deleteUserAiSettings(
  userId: string,
  userEmail?: string | null
): Promise<MaskedUserAiSettings> {
  if (!isSupabaseConfigured()) {
    getDemoAiMap().delete(userId);
    return getUserAiSettingsMasked(userId, userEmail);
  }

  const supabase = await createClient();
  await supabase.from('user_ai_settings').delete().eq('user_id', userId);
  return getUserAiSettingsMasked(userId, userEmail);
}

/**
 * Resolves which AI credentials may be used for a given user.
 * Non-owner users NEVER fall back to the server GEMINI_API_KEY.
 */
export async function resolveUserAiConfig(
  userId: string,
  userEmail?: string | null
): Promise<ResolvedUserAiConfig> {
  const owner = isOwnerEmail(userEmail);

  if (!isSupabaseConfigured()) {
    const rec = getDemoAiMap().get(userId);
    if (rec) {
      if (rec.provider === 'openai_compatible' && rec.baseUrl) {
        return {
          mode: 'openai_compatible',
          apiKey: rec.apiKey,
          baseUrl: rec.baseUrl,
          model: rec.model || DEFAULT_OPENAI_MODEL,
          source: 'user',
        };
      }
      return {
        mode: 'gemini',
        apiKey: rec.apiKey,
        model: rec.model || getLangModel(),
        source: 'user',
      };
    }
  } else {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('user_ai_settings')
      .select('provider, encrypted_api_key, base_url, model')
      .eq('user_id', userId)
      .maybeSingle();

    if (!error && data) {
      const row = data as {
        provider: AiProvider;
        encrypted_api_key: string;
        base_url: string | null;
        model: string | null;
      };
      try {
        const apiKey = decryptApiKey(row.encrypted_api_key);
        if (row.provider === 'openai_compatible' && row.base_url) {
          return {
            mode: 'openai_compatible',
            apiKey,
            baseUrl: row.base_url,
            model: row.model || DEFAULT_OPENAI_MODEL,
            source: 'user',
          };
        }
        return {
          mode: 'gemini',
          apiKey,
          model: row.model || getLangModel(),
          source: 'user',
        };
      } catch {
        // Fall through to owner check only (never leak another key)
      }
    }
  }

  // Only the owner account may fall back to the server GEMINI_API_KEY
  if (owner) {
    const serverKey = process.env.GEMINI_API_KEY?.trim();
    if (serverKey) {
      return {
        mode: 'gemini',
        apiKey: serverKey,
        model: getLangModel(),
        source: 'owner_env',
      };
    }
  }

  return { mode: 'none', isOwner: owner };
}
