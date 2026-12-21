import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import { createText, getProfileAndActiveLanguage } from '@/lib/data/repository';
import { MAX_UPLOAD_BYTES, parseSubtitleOrText } from '@/lib/subtitleParser';
import { countWords } from '@/lib/tokenizer';
import { CEFR_LEVELS, type CefrLevel } from '@/types/domain';

const jsonUploadSchema = z.object({
  filename: z.string().trim().min(1),
  content: z.string().min(1),
  title: z.string().trim().max(180).optional(),
  level: z.enum(CEFR_LEVELS).optional(),
  save: z.boolean().optional().default(true),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
    let filename = '';
    let rawContent = '';
    let customTitle: string | undefined;
    let level: CefrLevel | undefined;
    let save = true;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: 'Debes seleccionar un archivo .txt o .srt.' },
          { status: 400 }
        );
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: 'El archivo excede el tamaño máximo permitido de 2 MB.' },
          { status: 413 }
        );
      }
      filename = file.name;
      rawContent = await file.text();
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
    } else {
      const parsedJson = jsonUploadSchema.parse(await request.json());
      if (Buffer.byteLength(parsedJson.content, 'utf8') > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: 'El archivo excede el tamaño máximo permitido de 2 MB.' },
          { status: 413 }
        );
      }
      filename = parsedJson.filename;
      rawContent = parsedJson.content;
      customTitle = parsedJson.title || undefined;
      level = parsedJson.level;
      save = parsedJson.save;
    }

    const parsed = parseSubtitleOrText(filename, rawContent);
    const { activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);
    const finalTitle = (customTitle || parsed.title).slice(0, 180);
    const wordCount = countWords(parsed.body, activeLanguage.code);

    if (!save) {
      return NextResponse.json({
        parsed: { ...parsed, title: finalTitle },
        wordCount,
      });
    }

    const created = await createText(auth.user.id, {
      languageId: activeLanguage.languageId,
      title: finalTitle,
      body: parsed.body,
      level: level ?? activeLanguage.level,
      source: 'file',
      sourceUrl: null,
      wordCount,
    });

    return NextResponse.json({ text: created, format: parsed.format, wordCount }, { status: 201 });
  } catch (error) {
    return handleApiError(error, 'No se pudo procesar el archivo subido.');
  }
}
