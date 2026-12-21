export interface ParsedFileResult {
  title: string;
  body: string;
  format: 'srt' | 'txt';
}

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_BODY_CHARS = 120_000;

const SRT_TIMESTAMP_LINE =
  /^\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}(?:\s+.*)?$/;

function stripSubtitleMarkup(line: string): string {
  return line
    // Remove ASS/SSA override tags like {\an8} or {\i1}
    .replace(/\{\\[^}]+\}/g, '')
    // Remove HTML formatting tags like <i>, <b>, <font color="...">
    .replace(/<\/?[a-zA-Z][^>]*>/g, '')
    // Decode common HTML entities
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanSrtContent(raw: string): string {
  const normalized = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cueTexts: string[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0) continue;

    // Skip WEBVTT header if a VTT-like block sneaks in
    if (lines[0].toUpperCase().startsWith('WEBVTT')) continue;

    const textLines: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Skip numeric cue index immediately preceding a timestamp
      if (i === 0 && /^\d+$/.test(line) && lines[1] && SRT_TIMESTAMP_LINE.test(lines[1])) {
        continue;
      }
      if (SRT_TIMESTAMP_LINE.test(line)) {
        continue;
      }
      const cleaned = stripSubtitleMarkup(line);
      if (cleaned) {
        textLines.push(cleaned);
      }
    }

    if (textLines.length > 0) {
      const mergedCue = textLines.join(' ').replace(/\s+/g, ' ').trim();
      // Deduplicate consecutive identical subtitle lines (common in auto-generated captions)
      if (mergedCue && cueTexts[cueTexts.length - 1] !== mergedCue) {
        cueTexts.push(mergedCue);
      }
    }
  }

  // Group subtitle cues into readable paragraphs (every ~4 cues or when ending a strong thought)
  const paragraphs: string[] = [];
  let current: string[] = [];

  for (const cue of cueTexts) {
    current.push(cue);
    const endsSentence = /[.!?。！？؟]$/.test(cue);
    if ((current.length >= 4 && endsSentence) || current.length >= 6) {
      paragraphs.push(current.join(' '));
      current = [];
    }
  }
  if (current.length > 0) {
    paragraphs.push(current.join(' '));
  }

  return paragraphs.join('\n\n').slice(0, MAX_BODY_CHARS).trim();
}

export function cleanTxtContent(raw: string): string {
  const normalized = raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) =>
      p
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean);

  return paragraphs.join('\n\n').slice(0, MAX_BODY_CHARS).trim();
}

export function deriveTitleFromFilename(filename: string): string {
  const base = filename
    .replace(/^.*[\\/]/, '')
    .replace(/\.(srt|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return base || 'Lectura importada';
}

export function parseSubtitleOrText(
  filename: string,
  content: string
): ParsedFileResult {
  const lower = filename.trim().toLowerCase();
  const isSrtByExt = lower.endsWith('.srt');
  const isTxtByExt = lower.endsWith('.txt');

  if (!isSrtByExt && !isTxtByExt) {
    throw new Error('Formato no soportado. Sube un archivo .txt o .srt.');
  }

  const body = isSrtByExt ? cleanSrtContent(content) : cleanTxtContent(content);
  if (!body || body.length < 10) {
    throw new Error('El archivo no contiene suficiente texto legible.');
  }

  return {
    title: deriveTitleFromFilename(filename),
    body,
    format: isSrtByExt ? 'srt' : 'txt',
  };
}
