/* Server-only PDF text extractor for long PDF readings using unpdf (serverless-safe). */

export const MAX_PDF_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_LONG_BODY_CHARS = 400_000; // ~65,000 words

export interface ParsedPdfResult {
  body: string;
  pageCount: number;
  truncated: boolean;
}

export class PdfParseError extends Error {
  readonly status: number;

  constructor(message: string, status = 422) {
    super(message);
    this.name = 'PdfParseError';
    this.status = status;
  }
}

/**
 * Normalizes raw text extracted from multi-page PDFs into clean, readable paragraphs:
 * - Fixes soft/hard hyphenated line breaks (`inter-\nnational` → `international`)
 * - Removes isolated page numbers (e.g. `12`, `- 12 -`, `Page 4 of 20`)
 * - Merges wrapped lines within paragraphs while preserving paragraph breaks
 */
export function normalizePdfPagesToText(pages: string[]): {
  body: string;
  truncated: boolean;
} {
  const cleanedPages: string[] = [];

  for (const rawPage of pages) {
    const normalized = rawPage.replace(/\r\n?/g, '\n').trim();
    if (!normalized) continue;

    const lines = normalized
      .split('\n')
      .map((line) => line.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim())
      .filter((line) => {
        if (!line) return true; // Keep blank lines as paragraph hints
        // Drop standalone page number markers
        if (/^[-–—]?\s*\d{1,5}\s*[-–—]?$/.test(line)) return false;
        if (/^(?:page|p[aá]gina|seite|p\.)\s*\d+(?:\s*(?:of|de|\/)\s*\d+)?$/i.test(line)) {
          return false;
        }
        return true;
      });

    // Rebuild page text merging hyphenated wraps and soft single newlines
    const paragraphs: string[] = [];
    let current = '';

    const flushCurrent = () => {
      const trimmed = current.replace(/\s+/g, ' ').trim();
      if (trimmed) paragraphs.push(trimmed);
      current = '';
    };

    for (const line of lines) {
      if (!line) {
        flushCurrent();
        continue;
      }

      if (!current) {
        current = line;
        continue;
      }

      // Join hyphenated word split across lines: "vocabu-" + "lario" -> "vocabulario"
      if (/[\p{L}]-\s*$/u.test(current) && /^[\p{Ll}]/u.test(line)) {
        current = `${current.replace(/-\s*$/, '')}${line}`;
        continue;
      }

      // Start a new paragraph if previous line clearly ended a sentence and next looks like a new block
      const prevEnded = /[.!?。！？؟:]["'»”)]*$/.test(current);
      if (prevEnded && line.length < 90 && /^[\p{Lu}]/u.test(line) && current.length > 220) {
        flushCurrent();
        current = line;
        continue;
      }

      current = `${current} ${line}`;
    }
    flushCurrent();

    if (paragraphs.length > 0) {
      cleanedPages.push(paragraphs.join('\n\n'));
    }
  }

  const combined = cleanedPages.join('\n\n').trim();
  const truncated = combined.length > MAX_LONG_BODY_CHARS;
  const body = truncated ? combined.slice(0, MAX_LONG_BODY_CHARS).trim() : combined;

  return { body, truncated };
}

export async function extractTextFromPdfBuffer(
  buffer: Buffer | Uint8Array
): Promise<ParsedPdfResult> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.byteLength === 0) {
    throw new PdfParseError('El archivo PDF está vacío.', 400);
  }

  let extracted: { totalPages: number; text: string[] };
  try {
    const { extractText } = await import('unpdf');
    const result = await extractText(bytes, { mergePages: false });
    const pages = Array.isArray(result.text)
      ? result.text
      : [String(result.text ?? '')];
    extracted = {
      totalPages: result.totalPages ?? pages.length,
      text: pages,
    };
  } catch {
    throw new PdfParseError(
      'No se pudo leer este archivo PDF. Verifica que no esté dañado ni protegido con contraseña.',
      422
    );
  }

  const { body, truncated } = normalizePdfPagesToText(extracted.text);

  if (!body || body.length < 20) {
    throw new PdfParseError(
      'Este PDF no contiene texto seleccionable (puede ser un documento escaneado como imagen).',
      422
    );
  }

  return {
    body,
    pageCount: extracted.totalPages,
    truncated,
  };
}
