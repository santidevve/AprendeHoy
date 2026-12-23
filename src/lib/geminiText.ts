import type { z } from 'zod';
import { GEMINI_API_BASE, getLangModel } from '@/lib/languageDetector';
import type { ResolvedUserAiConfig } from '@/lib/userAiConfig';

export type GeminiJsonFailureReason =
  | 'no_key'
  | 'timeout'
  | 'http_error'
  | 'invalid_json';

export type GeminiJsonResult<T> =
  | { ok: true; data: T; model: string }
  | { ok: false; reason: GeminiJsonFailureReason; status?: number };

export interface GenerateGeminiJsonInput<T> {
  prompt: string;
  schema: z.ZodType<T>;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  model?: string;
}

const DEFAULT_TIMEOUT_MS = 5_000;

function extractJsonObjectString(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

async function callGeminiWithKey<T>(
  input: GenerateGeminiJsonInput<T>,
  apiKey: string,
  model: string
): Promise<GeminiJsonResult<T>> {
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(
      `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: input.prompt }] }],
          generationConfig: {
            temperature: input.temperature ?? 0.5,
            ...(input.maxOutputTokens
              ? { maxOutputTokens: input.maxOutputTokens }
              : {}),
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      }
    );

    if (!response.ok) {
      return { ok: false, reason: 'http_error', status: response.status };
    }

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!rawText) {
      return { ok: false, reason: 'invalid_json' };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(extractJsonObjectString(rawText));
    } catch {
      return { ok: false, reason: 'invalid_json' };
    }

    const validated = input.schema.safeParse(parsedJson);
    if (!validated.success) {
      return { ok: false, reason: 'invalid_json' };
    }

    return { ok: true, data: validated.data, model };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return { ok: false, reason: 'timeout' };
    }
    return { ok: false, reason: 'http_error' };
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenAiCompatible<T>(
  input: GenerateGeminiJsonInput<T>,
  config: Extract<ResolvedUserAiConfig, { mode: 'openai_compatible' }>
): Promise<GeminiJsonResult<T>> {
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const model = input.model?.trim() || config.model;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: input.temperature ?? 0.5,
        ...(input.maxOutputTokens ? { max_tokens: input.maxOutputTokens } : {}),
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Responde únicamente con un objeto JSON válido que cumpla la estructura solicitada.',
          },
          { role: 'user', content: input.prompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return { ok: false, reason: 'http_error', status: response.status };
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    const rawText = payload.choices?.[0]?.message?.content?.trim();
    if (!rawText) {
      return { ok: false, reason: 'invalid_json' };
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(extractJsonObjectString(rawText));
    } catch {
      return { ok: false, reason: 'invalid_json' };
    }

    const validated = input.schema.safeParse(parsedJson);
    if (!validated.success) {
      return { ok: false, reason: 'invalid_json' };
    }

    return { ok: true, data: validated.data, model };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      return { ok: false, reason: 'timeout' };
    }
    return { ok: false, reason: 'http_error' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Server-only helper that dispatches JSON generation to either Google AI Studio
 * or any user-configured OpenAI-compatible Chat Completions endpoint.
 */
export async function generateAiJson<T>(
  input: GenerateGeminiJsonInput<T>,
  aiConfig: ResolvedUserAiConfig
): Promise<GeminiJsonResult<T>> {
  if (aiConfig.mode === 'none') {
    return { ok: false, reason: 'no_key' };
  }
  if (aiConfig.mode === 'openai_compatible') {
    return callOpenAiCompatible(input, aiConfig);
  }
  const model = input.model?.trim() || aiConfig.model || getLangModel();
  return callGeminiWithKey(input, aiConfig.apiKey, model);
}

/**
 * Legacy helper using the server GEMINI_API_KEY directly.
 * Kept for backwards compatibility in tests and non-user-scoped utilities.
 */
export async function generateGeminiJson<T>(
  input: GenerateGeminiJsonInput<T>
): Promise<GeminiJsonResult<T>> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, reason: 'no_key' };
  }
  const model = input.model?.trim() || getLangModel();
  return callGeminiWithKey(input, apiKey, model);
}
