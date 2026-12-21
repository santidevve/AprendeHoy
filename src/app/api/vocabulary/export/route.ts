import { NextResponse } from 'next/server';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  getProfileAndActiveLanguage,
  listExportVocabulary,
} from '@/lib/data/repository';
import {
  serializeVocabularyExport,
  type ExportFormat,
} from '@/lib/exportVocab';

export async function GET(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const url = new URL(request.url);
    const formatParam = (url.searchParams.get('format') ?? 'csv').toLowerCase();
    const format: ExportFormat = formatParam === 'tsv' ? 'tsv' : 'csv';
    const scope = url.searchParams.get('scope') ?? 'active';

    let languageId: number | undefined;
    if (scope !== 'all') {
      const { activeLanguage } = await getProfileAndActiveLanguage(auth.user.id);
      languageId = activeLanguage.languageId;
    }

    const rows = await listExportVocabulary(auth.user.id, languageId);
    const exported = serializeVocabularyExport(rows, format);

    return new NextResponse(exported.content, {
      status: 200,
      headers: {
        'Content-Type': exported.contentType,
        'Content-Disposition': `attachment; filename="${exported.filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return handleApiError(error, 'No se pudo exportar el vocabulario.');
  }
}
