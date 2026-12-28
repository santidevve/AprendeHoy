import { describe, expect, it } from 'vitest';
import { normalizePdfPagesToText } from '@/lib/pdfParser';
import {
  cleanEncyclopedicPlainText,
  curateImportedText,
  isWikipediaUrl,
} from '@/lib/textCurator';
import { extractArticleFromHtml } from '@/lib/urlImporter';

describe('pdfParser', () => {
  it('merges hyphenated line breaks, strips standalone page numbers, and keeps paragraphs', () => {
    const { body, truncated } = normalizePdfPagesToText([
      '1\n\nThis is an inter-\nnational guide to\nreading long PDFs.\n\nPage 1 of 3',
      '2\n\nSecond page starts here cleanly.\n- 2 -',
    ]);

    expect(truncated).toBe(false);
    expect(body).toContain('international guide to reading long PDFs.');
    expect(body).toContain('Second page starts here cleanly.');
    expect(body).not.toContain('Page 1 of 3');
    expect(body).not.toContain('- 2 -');
  });
});

describe('textCurator (Wikipedia & AI curation)', () => {
  it('detects Wikipedia URLs across languages and mobile subdomains', () => {
    expect(isWikipediaUrl('https://es.wikipedia.org/wiki/Idioma')).toBe(true);
    expect(isWikipediaUrl('https://en.m.wikipedia.org/wiki/Language')).toBe(true);
    expect(isWikipediaUrl('https://example.com/article')).toBe(false);
  });

  it('strips [1], [editar], citation needed, and trailing References sections', () => {
    const raw = [
      'From Wikipedia, the free encyclopedia',
      'Language is a structured system of communication [1][2] used by humans [citation needed].',
      'It evolved over thousands of years [editar].',
      'References',
      '1. Smith (2020). Some book.',
      'External links',
      'https://example.org',
    ].join('\n\n');

    const cleaned = cleanEncyclopedicPlainText(raw);
    expect(cleaned).toContain('Language is a structured system of communication used by humans.');
    expect(cleaned).toContain('It evolved over thousands of years.');
    expect(cleaned).not.toContain('[1]');
    expect(cleaned).not.toContain('[editar]');
    expect(cleaned).not.toContain('References');
    expect(cleaned).not.toContain('Smith (2020)');
  });

  it('removes Wikipedia DOM boilerplate before Readability parses', () => {
    const html = `
      <!doctype html>
      <html lang="es">
      <head><title>Idioma - Wikipedia, la enciclopedia libre</title></head>
      <body>
        <main id="content">
          <table class="infobox"><tr><td>Info box noise</td></tr></table>
          <div id="toc" class="toc">Tabla de contenidos</div>
          <p>Un idioma es un sistema de comunicación verbal o gestual <sup class="reference">[1]</sup> propio de una comunidad humana que permite transmitir ideas complejas con claridad y precisión.</p>
          <p>Existen miles de lenguas vivas en el planeta, cada una con su propia historia cultural, gramática y riqueza expresiva que merece preservarse.</p>
          <h2>Véase también <span class="mw-editsection">[editar]</span></h2>
          <ul><li>Lingüística</li></ul>
          <h2>Referencias</h2>
          <div class="reflist">1. Fuente académica.</div>
        </main>
      </body>
      </html>
    `;

    const article = extractArticleFromHtml(
      html,
      'https://es.wikipedia.org/wiki/Idioma'
    );
    expect(article.body).toContain('Un idioma es un sistema de comunicación');
    expect(article.body).not.toContain('Info box noise');
    expect(article.body).not.toContain('Tabla de contenidos');
    expect(article.body).not.toContain('[1]');
    expect(article.body).not.toContain('[editar]');
    expect(article.body).not.toContain('Fuente académica');
  });

  it('falls back cleanly to heuristic curation when user has no AI key', async () => {
    const result = await curateImportedText({
      title: 'Idioma - Wikipedia, la enciclopedia libre',
      body: 'Un idioma es un sistema de comunicación [1] muy importante para las culturas humanas.\n\nReferencias\n\n1. Nota.',
      sourceUrl: 'https://es.wikipedia.org/wiki/Idioma',
      sourceKind: 'url',
      aiConfig: { mode: 'none', isOwner: false },
    });

    expect(result.curatedBy).toBe('heuristic');
    expect(result.title).toBe('Idioma');
    expect(result.body).not.toContain('[1]');
    expect(result.body).not.toContain('Referencias');
    expect(result.changed).toBe(true);
  });
});
