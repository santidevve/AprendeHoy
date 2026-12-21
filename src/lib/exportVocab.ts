import type { ExportVocabRow } from '@/types/domain';

export type ExportFormat = 'csv' | 'tsv';

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (CSV/TSV injection) when opening in Excel/Sheets.
 */
function neutralizeFormula(value: string): string {
  if (!value) return '';
  return FORMULA_PREFIX.test(value) ? `'${value}` : value;
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = neutralizeFormula(String(raw ?? '').replace(/\r\n?/g, '\n'));
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeTsvCell(raw: string | number | null | undefined): string {
  return neutralizeFormula(
    String(raw ?? '')
      .replace(/\r\n?/g, ' ')
      .replace(/\n/g, ' ')
      .replace(/\t/g, ' ')
      .trim()
  );
}

/**
 * Exports vocabulary rows to either standard CSV (UTF-8 with BOM for Excel compatibility)
 * or Anki-compatible TSV (Front, Back, Example, Phonetic, Tags).
 */
export function serializeVocabularyExport(
  rows: ExportVocabRow[],
  format: ExportFormat
): { content: string; contentType: string; filename: string } {
  const dateStamp = new Date().toISOString().slice(0, 10);

  if (format === 'tsv') {
    const header = [
      '#separator:tab',
      '#html:false',
      '#columns:Front\tBack\tPhonetic\tExample\tNote\tTags',
    ];
    const body = rows.map((row) => {
      const backParts = [row.translation];
      if (row.explanation) backParts.push(`(${row.explanation})`);
      const tags = `vocaverso ${row.languageCode} ${row.status}`;
      return [
        escapeTsvCell(row.term),
        escapeTsvCell(backParts.join(' ')),
        escapeTsvCell(row.phonetic ?? ''),
        escapeTsvCell(row.example ?? ''),
        escapeTsvCell(row.customNote ?? ''),
        escapeTsvCell(tags),
      ].join('\t');
    });

    return {
      content: [...header, ...body].join('\n') + '\n',
      contentType: 'text/tab-separated-values; charset=utf-8',
      filename: `vocaverso-anki-${dateStamp}.tsv`,
    };
  }

  const header = [
    'term',
    'translation',
    'phonetic',
    'part_of_speech',
    'explanation',
    'example',
    'custom_note',
    'status',
    'language',
    'repetitions',
    'interval_days',
    'next_review_at',
  ].join(',');

  const body = rows.map((row) =>
    [
      escapeCsvCell(row.term),
      escapeCsvCell(row.translation),
      escapeCsvCell(row.phonetic),
      escapeCsvCell(row.partOfSpeech),
      escapeCsvCell(row.explanation),
      escapeCsvCell(row.example),
      escapeCsvCell(row.customNote),
      escapeCsvCell(row.status),
      escapeCsvCell(row.languageCode),
      escapeCsvCell(row.repetitions),
      escapeCsvCell(row.intervalDays),
      escapeCsvCell(row.nextReviewAt),
    ].join(',')
  );

  // Prefix UTF-8 BOM for seamless Spanish accents in Excel
  return {
    content: `\uFEFF${[header, ...body].join('\n')}\n`,
    contentType: 'text/csv; charset=utf-8',
    filename: `vocaverso-vocabulario-${dateStamp}.csv`,
  };
}
