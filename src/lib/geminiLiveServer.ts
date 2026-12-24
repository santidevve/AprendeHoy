import { GEMINI_API_BASE } from '@/lib/languageDetector';
import { DEFAULT_LIVE_VOICE, type LiveVoice } from '@/lib/teacherPrompt';

export const DEFAULT_LIVE_MODEL = 'gemini-live-1';
const TOKEN_TIMEOUT_MS = 10_000;

export class GeminiLiveTokenError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = 'GeminiLiveTokenError';
    this.status = status;
  }
}

export interface CreateLiveTokenInput {
  apiKey: string;
  model: string;
  voice?: string;
  systemInstruction: string;
  languageCode: string;
}

export interface LiveEphemeralToken {
  token: string;
  model: string;
  expiresAt: string;
  newSessionExpiresAt: string;
}

export function getLiveModel(): string {
  return process.env.GEMINI_LIVE_MODEL?.trim() || DEFAULT_LIVE_MODEL;
}

/**
 * Mints a short-lived, configuration-bound ephemeral token for Gemini Live.
 * The real GEMINI_API_KEY never leaves the server.
 */
export async function createLiveEphemeralToken(
  input: CreateLiveTokenInput
): Promise<LiveEphemeralToken> {
  const now = Date.now();
  const expiresAt = new Date(now + 30 * 60 * 1000).toISOString();
  const newSessionExpiresAt = new Date(now + 2 * 60 * 1000).toISOString();
  const voice = input.voice?.trim() || DEFAULT_LIVE_VOICE;

  const requestBody = {
    uses: 1,
    expireTime: expiresAt,
    newSessionExpireTime: newSessionExpiresAt,
    bidiGenerateContentSetup: {
      model: `models/${input.model}`,
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: voice },
          },
        },
      },
      systemInstruction: { parts: [{ text: input.systemInstruction }] },
      tools: [
        {
          functionDeclarations: [
            {
              name: 'open_youglish',
              description:
                'Opens an embedded YouGlish pronunciation widget with public YouTube videos and subtitles directly inside the conversation chat whenever the learner asks to hear a word, phrase, or expression pronounced on YouGlish or YouTube (including saying "esta expresión" or "that phrase").',
              parameters: {
                type: 'OBJECT',
                properties: {
                  expression: {
                    type: 'STRING',
                    description:
                      'The exact word or short phrase in the target language to search on YouGlish.',
                  },
                },
                required: ['expression'],
              },
            },
          ],
        },
      ],
      inputAudioTranscription: { languageCodes: [input.languageCode] },
      outputAudioTranscription: {},
    },
  };

  let response: Response;
  try {
    response = await fetch(`${GEMINI_API_BASE}/auth_tokens`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': input.apiKey,
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
  } catch {
    throw new GeminiLiveTokenError(
      'No se pudo conectar con Gemini Live para crear el token efímero.'
    );
  }

  const data = (await response.json().catch(() => ({}))) as {
    name?: string;
    error?: { message?: string };
  };

  if (!response.ok || !data.name) {
    throw new GeminiLiveTokenError(
      data.error?.message || `Gemini Live respondió con error HTTP ${response.status}.`
    );
  }

  return {
    token: data.name,
    model: input.model,
    expiresAt,
    newSessionExpiresAt,
  };
}

export type { LiveVoice };
