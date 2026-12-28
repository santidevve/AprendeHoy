import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { createText, getProfileAndActiveLanguage } from '@/lib/data/repository';
import { detectLanguage } from '@/lib/languageDetector';
import {
  extractTextFromPdfBuffer,
  MAX_PDF_UPLOAD_BYTES,
  PdfParseError,
} from '@/lib/pdfParser';
import {
  deriveTitleFromFilename,
  MAX_UPLOAD_BYTES,
  parseSubtitleOrText,
} from '@/lib/subtitleParser';
import { curateImportedText } from '@/lib/textCurator';
import { countWords } from '@/lib/tokenizer';
import { resolveUserAiConfig } from '@/lib/userAiConfig';
import { CEFR_LEVELS, type CefrLevel } from '@/types/domain';

export const runtime = 'nodejs';
export const maxDuration = 60;

const jsonUploadSchema = z.object({
  filename: z.string().trim().min(1),
  content: z.string().min(1),
  title: z.string().trim().max(180).optional(),
  level: z.enum(CEFR_LEVELS).optional(),
  save: z.boolean().optional().default(true),
  curate: z.boolean().optional().default(true),
  languageId: z.number().int().positive().optional(),
});

function isPdfUpload(filename: string, mimeType: string): boolean {
  return (
    /\.pdf$/i.test(filename.trim()) ||
    mimeType.toLowerCase().includes('application/pdf')
  );
}

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
    let filename = '';
    let parsedTitle = '';
    let parsedBody = '';
    let format: 'srt' | 'txt' | 'pdf' = 'txt';
    let pageCount: number | undefined;
    let truncated = false;
    let customTitle: string | undefined;
    let level: CefrLevel | undefined;
    let save = true;
    let curate = true;
    let languageId: number | undefined;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: 'Debes seleccionar un archivo .pdf, .txt o .srt.' },
          { status: 400 }
        );
      }

      filename = file.name;
      const pdf = isPdfUpload(file.name, file.type);
      const maxAllowed = pdf ? MAX_PDF_UPLOAD_BYTES : MAX_UPLOAD_BYTES;
      if (file.size > maxAllowed) {
        return NextResponse.json(
          {
            error: pdf
              ? 'El PDF excede el tamaño máximo permitido de 10 MB.'
              : 'El archivo excede el tamaño máximo permitido de 2 MB.',
          },
          { status: 413 }
        );
      }

      const titleField = formData.get('title');
      if (typeof titleField === 'string' && titleField.trim()) {
        customTitle = titleField.trim();
      }
      const levelField = formData.get('level');
      if (typeof levelField === 'string' && CEFR_LEVELS.includes(levelField as CefrLevel)) {
        level = levelField as CefrLevel;
      }
      const saveField = formData.get('save');
      if (saveField === 'false') save = false;
      const curateField = formData.get('curate');
      if (curateField === 'false') curate = false;
      const langField = formData.get('languageId');
      if (typeof langField === 'string' && /^\d+$/.test(langField)) {
        const parsedLang = Number(langField);
        if (parsedLang > 0) languageId = parsedLang;
      }

      if (pdf) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const extracted = await extractTextFromPdfBuffer(bytes);
        parsedTitle = deriveTitleFromFilename(filename.replace(/\.pdf$/i, ''));
        parsedBody = extracted.body;
        format = 'pdf';
        pageCount = extracted.pageCount;
        truncated = extracted.truncated;
      } else {
        const rawContent = await file.text();
        const parsed = parseSubtitleOrText(filename, rawContent);
        parsedTitle = parsed.title;
        parsedBody = parsed.body;
        format = parsed.format;
      }
    } else {
      const parsedJson = jsonUploadSchema.parse(await request.json());
      if (Buffer.byteLength(parsedJson.content, 'utf8') > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: 'El archivo excede el tamaño máximo permitido de 2 MB.' },
          { status: 413 }
        );
      }
      filename = parsedJson.filename;
      customTitle = parsedJson.title || undefined;
      level = parsedJson.level;
      save = parsedJson.save;
      curate = parsedJson.curate;
      languageId = parsedJson.languageId;
      const parsed = parseSubtitleOrText(filename, parsedJson.content);
      parsedTitle = parsed.title;
      parsedBody = parsed.body;
      format = parsed.format;
    }

    let curatedBy: 'gemini' | 'openai_compatible' | 'heuristic' | 'none' = 'none';
    if (curate) {
      const aiConfig = await resolveUserAiConfig(auth.user.id, auth.user.email);
      const curated = await curateImportedText({
        title: customTitle || parsedTitle,
        body: parsedBody,
        sourceKind: format === 'pdf' ? 'pdf' : 'file',
        aiConfig,
      });
      if (!customTitle && curated.title) parsedTitle = curated.title;
      parsedBody = curated.body;
      curatedBy = curated.curatedBy;
    }

    const { activeLanguage, languages } = await getProfileAndActiveLanguage(auth.user.id);
    const targetLang =
      (languageId ? languages.find((l) => l.id === languageId) : undefined) ??
      languages.find((l) => l.id === activeLanguage.languageId);
    const targetCode = targetLang?.code ?? activeLanguage.code;

    const detected = await detectLanguage({
      text: parsedBody,
      activeLanguageCode: targetCode,
    });
    const detectedRow = languages.find(
      (lang) => lang.code.toLowerCase() === detected.code
    );

    const finalTitle = (customTitle || parsedTitle).slice(0, 180);
    const wordCount = countWords(parsedBody, targetCode);

    if (!save) {
      return NextResponse.json({
        parsed: { title: finalTitle, body: parsedBody, format },
        wordCount,
        pageCount,
        truncated,
        curatedBy,
        detectedLanguage: detected,
        detectedLanguageId: detectedRow?.id ?? null,
      });
    }

    const created = await createText(auth.user.id, {
      languageId: targetLang?.id ?? activeLanguage.languageId,
      title: finalTitle,
      body: parsedBody,
      level: level ?? activeLanguage.level,
      source: 'file',
      sourceUrl: null,
      wordCount,
    });

    return NextResponse.json(
      {
        text: created,
        format,
        wordCount,
        pageCount,
        truncated,
        curatedBy,
        detectedLanguage: detected,
        detectedLanguageId: detectedRow?.id ?? null,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof PdfParseError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return handleApiError(error, 'No se pudo procesar el archivo subido.');
  }
}
