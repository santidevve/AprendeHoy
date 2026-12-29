import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import {
  DEFAULT_EDGE_VOICES,
  isValidEdgeVoice,
} from './edgeVoices';
import {
  estimateSentenceTimings,
  estimateWordTimings,
  parseEdgeMetadataChunks,
  parseEdgeWordMetadataChunks,
  type SentenceTiming,
  type WordTiming,
} from './sentenceTimings';

export {
  DEFAULT_EDGE_VOICES,
  EDGE_VOICE_CATALOG,
  LEGACY_VOICE_ALIASES,
  getDefaultVoiceForLanguage,
  getVoiceLocale,
  getVoicesForLanguage,
  isValidEdgeVoice,
  resolveVoiceForLanguage,
  type EdgeVoiceOption,
} from './edgeVoices';

export function escapeSsmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function splitTextForTts(text: string, maxChunkChars = 2200): string[] {
  const cleaned = text.replace(/\r\n?/g, '\n').trim();
  if (!cleaned) return [];

  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buffer = '';

  for (const para of paragraphs) {
    if (para.length > maxChunkChars) {
      if (buffer) {
        chunks.push(buffer);
        buffer = '';
      }
      const sentences = para.split(/(?<=[.!?。！？؟])\s+/u);
      let sentenceBuf = '';
      for (const sentence of sentences) {
        if ((sentenceBuf + ' ' + sentence).trim().length > maxChunkChars) {
          if (sentenceBuf) chunks.push(sentenceBuf.trim());
          sentenceBuf = sentence.slice(0, maxChunkChars);
        } else {
          sentenceBuf = (sentenceBuf ? `${sentenceBuf} ` : '') + sentence;
        }
      }
      if (sentenceBuf.trim()) chunks.push(sentenceBuf.trim());
      continue;
    }

    if ((buffer + '\n\n' + para).length > maxChunkChars) {
      if (buffer) chunks.push(buffer);
      buffer = para;
    } else {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    }
  }

  if (buffer) chunks.push(buffer);
  return chunks;
}

interface SynthesizedChunkResult {
  buffer: Buffer;
  rawMetadata: string[];
}

async function synthesizeChunk(
  tts: MsEdgeTTS,
  chunk: string
): Promise<SynthesizedChunkResult> {
  const escaped = escapeSsmlText(chunk);
  const { audioStream, metadataStream } = tts.toStream(escaped);

  const rawMetadata: string[] = [];
  if (metadataStream) {
    metadataStream.on('data', (data: Buffer | Uint8Array | string) => {
      rawMetadata.push(
        typeof data === 'string'
          ? data
          : Buffer.isBuffer(data)
            ? data.toString('utf8')
            : Buffer.from(data).toString('utf8')
      );
    });
    metadataStream.on('error', () => {
      // Non-fatal: fall back to proportional sentence estimates if metadata drops
    });
  }

  return new Promise<SynthesizedChunkResult>((resolve, reject) => {
    const buffers: Buffer[] = [];
    audioStream.on('data', (data: Buffer | Uint8Array) => {
      buffers.push(Buffer.isBuffer(data) ? data : Buffer.from(data));
    });
    audioStream.on('end', () => {
      resolve({ buffer: Buffer.concat(buffers), rawMetadata });
    });
    audioStream.on('error', (err: Error) => {
      reject(err);
    });
  });
}

const TTS_CHUNK_ATTEMPTS = 3;
const TTS_CONCURRENT_CHUNKS = 3;

async function synthesizeChunkWithRetry(
  tts: MsEdgeTTS,
  chunk: string,
  attempts = TTS_CHUNK_ATTEMPTS
): Promise<SynthesizedChunkResult> {
  // msedge-tts rides an undocumented endpoint: transient drops are common,
  // so retry with exponential backoff before giving up on a chunk.
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await synthesizeChunk(tts, chunk);
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** attempt));
      }
    }
  }
  throw lastError;
}

export interface TtsSynthesisResult {
  buffer: Buffer;
  durationSeconds: number;
  voice: string;
  timings: SentenceTiming[];
  timingsSource: 'exact' | 'estimated';
  wordTimings: WordTiming[];
  wordTimingsSource: 'exact' | 'estimated';
}

/**
 * Synthesizes text to an MP3 Buffer using MS Edge Neural TTS (48kbps 24kHz mono)
 * and captures exact sentence and word boundary timestamps via metadataStream.
 * Server-only module.
 */
export async function synthesizeToMp3Buffer(
  text: string,
  voice: string
): Promise<TtsSynthesisResult> {
  const chunks = splitTextForTts(text);
  if (chunks.length === 0) {
    throw new Error('No hay texto disponible para sintetizar audio.');
  }

  const chosenVoice = isValidEdgeVoice(voice) ? voice : DEFAULT_EDGE_VOICES.en;
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 12_000,
    synthesisTimeoutMs: 30_000,
  });

  try {
    await tts.setMetadata(
      chosenVoice,
      OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
      { sentenceBoundaryEnabled: true, wordBoundaryEnabled: true }
    );

    const results: SynthesizedChunkResult[] = new Array<SynthesizedChunkResult>(
      chunks.length
    );
    let nextIndex = 0;
    const worker = async (): Promise<void> => {
      while (nextIndex < chunks.length) {
        const index = nextIndex;
        nextIndex += 1;
        results[index] = await synthesizeChunkWithRetry(tts, chunks[index]);
      }
    };
    await Promise.all(
      Array.from(
        { length: Math.min(TTS_CONCURRENT_CHUNKS, chunks.length) },
        () => worker()
      )
    );
    const mp3Parts = results
      .map((item) => item?.buffer)
      .filter((part): part is Buffer => Boolean(part && part.length > 0));

    const buffer = Buffer.concat(mp3Parts);
    if (buffer.length === 0) {
      throw new Error('MS Edge TTS devolvió un flujo de audio vacío.');
    }

    // 48 kbps = 6000 bytes/second
    const durationSeconds = Math.max(1, Math.round(buffer.length / 6000));

    const mergedTimings: SentenceTiming[] = [];
    const mergedWordTimings: WordTiming[] = [];
    let offsetMs = 0;
    for (const part of results) {
      if (!part || part.buffer.length === 0) continue;
      const chunkTimings = parseEdgeMetadataChunks(part.rawMetadata, offsetMs);
      for (const item of chunkTimings) {
        mergedTimings.push({
          ...item,
          index: mergedTimings.length,
        });
      }
      const chunkWordTimings = parseEdgeWordMetadataChunks(part.rawMetadata, offsetMs);
      for (const w of chunkWordTimings) {
        mergedWordTimings.push({
          ...w,
          index: mergedWordTimings.length,
        });
      }
      offsetMs += Math.round((part.buffer.length / 6000) * 1000);
    }

    const finalTimings =
      mergedTimings.length > 0
        ? mergedTimings
        : estimateSentenceTimings(text, durationSeconds);
    const timingsSource: 'exact' | 'estimated' =
      mergedTimings.length > 0 ? 'exact' : 'estimated';

    const finalWordTimings =
      mergedWordTimings.length > 0
        ? mergedWordTimings
        : estimateWordTimings(finalTimings);
    const wordTimingsSource: 'exact' | 'estimated' =
      mergedWordTimings.length > 0 ? 'exact' : 'estimated';

    return {
      buffer,
      durationSeconds,
      voice: chosenVoice,
      timings: finalTimings,
      timingsSource,
      wordTimings: finalWordTimings,
      wordTimingsSource,
    };
  } finally {
    tts.close();
  }
}
