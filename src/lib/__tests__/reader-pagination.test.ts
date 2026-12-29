import { describe, expect, it } from 'vitest';
import {
  findPageIndexForTime,
  findStartTimeMsForPage,
  paginateParagraphs,
} from '@/lib/readerPagination';

describe('readerPagination', () => {
  it('returns empty array for empty input', () => {
    expect(paginateParagraphs([])).toEqual([]);
  });

  it('splits long lessons into balanced pages without losing paragraphs', () => {
    const paragraphs = Array.from({ length: 12 }, (_, idx) => ({
      pIndex: idx,
      raw: `Paragraph ${idx} ` + 'word '.repeat(55),
    }));

    const pages = paginateParagraphs(paragraphs, 180);
    expect(pages.length).toBeGreaterThanOrEqual(4);

    const totalParagraphs = pages.reduce((acc, p) => acc + p.paragraphs.length, 0);
    expect(totalParagraphs).toBe(12);
    expect(pages[0].pageIndex).toBe(0);
    expect(pages[pages.length - 1].pageIndex).toBe(pages.length - 1);
  });

  it('maps playback timestamps to the correct page via sentence text or ratio fallback', () => {
    const pages = paginateParagraphs(
      [
        { pIndex: 0, raw: 'First unique opening sentence here. ' + 'alpha '.repeat(60) },
        { pIndex: 1, raw: 'Second unique middle sentence here. ' + 'beta '.repeat(60) },
        { pIndex: 2, raw: 'Third unique closing sentence here. ' + 'gamma '.repeat(60) },
      ],
      60
    );

    const timings = [
      { index: 0, text: 'First unique opening sentence here.', startMs: 0, endMs: 4000 },
      { index: 1, text: 'Second unique middle sentence here.', startMs: 4000, endMs: 8000 },
      { index: 2, text: 'Third unique closing sentence here.', startMs: 8000, endMs: 12000 },
    ];

    expect(findPageIndexForTime(pages, timings, 1000)).toBe(0);
    expect(findPageIndexForTime(pages, timings, 5000)).toBe(1);
    expect(findPageIndexForTime(pages, timings, 9000)).toBe(2);
    expect(findStartTimeMsForPage(pages, 0, timings)).toBe(0);
    expect(findStartTimeMsForPage(pages, 1, timings)).toBe(4000);
    expect(findStartTimeMsForPage(pages, 2, timings)).toBe(8000);
  });
});
