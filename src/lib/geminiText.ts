import type { z } from 'zod';
import { GEMINI_API_BASE, getLangModel } from '@/lib/languageDetector';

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

/**
 * Server-only helper to call Google AI Studio REST generateContent
 * with strict JSON parsing and Zod schema validation.
 * Never logs or exposes GEMINI_API_KEY.
 */
export async function generateGeminiJson<T>(
  input: GenerateGeminiJsonInput<T>
): Promise<GeminiJsonResult<T>> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, reason: 'no_key' };
  }

  const model = input.model?.trim() || getLangModel();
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
            ...(input.maxOutputTokens ? { maxOutputTokens: input.maxOutputTokens } : {}),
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
      parsedJson = JSON.parse(rawText);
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
