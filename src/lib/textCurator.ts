/* Deterministic Wikipedia/article cleaner + Google AI Studio text curation.
   Removes encyclopedic boilerplate ([1], [editar], See also, References, infoboxes)
   and formats long texts/PDFs into crisp, readable prose without altering meaning. */

import { z } from 'zod';
import { generateAiJson } from '@/lib/geminiText';
import type { ResolvedUserAiConfig } from '@/lib/userAiConfig';

const MAX_AI_CURATION_CHUNK_CHARS = 18_000;
const MAX_AI_CURATION_CHUNKS = 3; // Keep latency bounded inside serverless timeout

const curationChunkSchema = z.object({
  title: z.string().trim().min(1).max(180).nullable().optional(),
  body: z.string().min(10).max(28_000),
});

export function isWikipediaUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'wikipedia.org' ||
      host.endsWith('.wikipedia.org') ||
      host.endsWith('.m.wikipedia.org')
    );
  } catch {
    return false;
  }
}

const WIKI_NOISE_SELECTORS = [
  '.mw-editsection',
  '.mw-jump-link',
  '.mw-empty-elt',
  '.mw-indicators',
  '.reference',
  'sup.reference',
  'sup.noprint',
  '.reflist',
  '.refbegin',
  '.infobox',
  '.infobox_v2',
  '.navbox',
  '.navbox-styles',
  '.vertical-navbox',
  '.sidebar',
  '.sistersitebox',
  '.toc',
  '#toc',
  '.metadata',
  '.ambox',
  '.hatnote',
  '.dablink',
  '.rellink',
  '.shortdescription',
  '.catlinks',
  '#catlinks',
  '.noprint',
  '.portal',
  '.portal-bar',
  '.authority-control',
  'table.wikitable.collapsible',
  'figure.mw-default-size figcaption .magnify',
  '.magnify',
  '[role="navigation"]',
];

const TRAILING_BOILERPLATE_HEADINGS_RE =
  /^(?:see also|references|external links|further reading|notes|bibliography|citations|sources|works cited|véase también|referencias|enlaces externos|bibliografía|notas|lecturas adicionales|fuentes|voir aussi|références|liens externes|bibliographie|notes et références|siehe auch|einzelnachweise|weblinks|literatur|vedi anche|note|bibliografia|collegamenti esterni|ver também|referências|ligações externas|bibliografia|関連項目|脚注|参考文献|外部リンク|انظر أيضًا|المراجع|وصلات خارجية)(?:\s*\[(?:edit|editar|modifier|bearbeiten|modifica)\])?$/i;

/**
 * Strips Wikipedia navigation, citation brackets, edit buttons, infoboxes, and
 * trailing Reference/See Also sections from a DOM Document before Readability runs.
 */
export function cleanWikipediaHtml(document: Document): void {
  for (const selector of WIKI_NOISE_SELECTORS) {
    try {
      document.querySelectorAll(selector).forEach((el) => el.remove());
    } catch {
      // Ignore unsupported selector edge cases in linkedom
    }
  }

  // Remove trailing boilerplate sections starting from headings like "References" / "Referencias"
  const headings = Array.from(document.querySelectorAll('h2, h3'));
  for (const heading of headings) {
    const label = (heading.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!TRAILING_BOILERPLATE_HEADINGS_RE.test(label)) continue;

    // Remove the heading wrapper (MediaWiki 2024+ wraps headings in .mw-heading)
    const startNode =
      heading.parentElement?.classList?.contains('mw-heading')
        ? heading.parentElement
        : heading;

    let cursor: ChildNode | null = startNode;
    while (cursor) {
      const next: ChildNode | null = cursor.nextSibling;
      cursor.remove();
      cursor = next;
    }
    break;
  }
}

/**
 * Deterministic plain-text cleanup for Wikipedia articles and noisy copied/PDF text.
 */
export function cleanEncyclopedicPlainText(text: string): string {
  const normalized = text.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return '';

  const cleanedParagraphs: string[] = [];
  const rawParagraphs = normalized.split(/\n{2,}/);

  for (const block of rawParagraphs) {
    let para = block.trim();
    if (!para) continue;

    // Stop at trailing encyclopedic boilerplate section headings
    if (TRAILING_BOILERPLATE_HEADINGS_RE.test(para.replace(/\s+/g, ' '))) {
      break;
    }

    // Strip inline citation brackets like [1], [23], [a], [editar], [edit], [cita requerida]
    para = para
      .replace(/\[(?:editar|edit|modifier|bearbeiten|modifica|cita requerida|citation needed|who\?|when\?|clarification needed|needs update)\]/gi, '')
      .replace(/\[\d{1,4}\]/g, '')
      .replace(/\[[a-z]\]/g, '')
      .replace(/\s+([,.;:!?])/g, '$1')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

    if (!para) continue;

    // Drop lonely wiki navigation noise lines
    if (
      /^(?:jump to navigation|jump to search|from wikipedia, the free encyclopedia|de wikipedia, la enciclopedia libre|toggle the table of contents)$/i.test(
        para
      )
    ) {
      continue;
    }

    // Drop isolated Wikimedia/section markers like "^" or "↑"
    if (/^[↑^•·|–—-]+$/.test(para)) continue;

    cleanedParagraphs.push(para);
  }

  return cleanedParagraphs.join('\n\n').trim();
}

function splitIntoCurationChunks(text: string, maxChars: number): string[] {
  const paragraphs = text.split(/\n{2,}/).filter(Boolean);
  const chunks: string[] = [];
  let buffer = '';

  for (const para of paragraphs) {
    if ((buffer + '\n\n' + para).length > maxChars && buffer) {
      chunks.push(buffer);
      buffer = para;
    } else {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks;
}

export interface CurateTextResult {
  title: string;
  body: string;
  curatedBy: 'gemini' | 'openai_compatible' | 'heuristic';
  changed: boolean;
}

/**
 * Curates an imported article (Wikipedia, URL, or PDF) using deterministic cleanup
 * plus Google AI Studio / BYOK AI formatting when available.
 */
export async function curateImportedText(input: {
  title: string;
  body: string;
  sourceUrl?: string | null;
  sourceKind: 'url' | 'pdf' | 'file';
  aiConfig: ResolvedUserAiConfig;
}): Promise<CurateTextResult> {
  const isWiki = isWikipediaUrl(input.sourceUrl);
  const preCleaned = cleanEncyclopedicPlainText(input.body);
  const baseBody = preCleaned.length >= 40 ? preCleaned : input.body.trim();
  const baseTitle = input.title
    .replace(/\s*[-–—]\s*wikipedia.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (input.aiConfig.mode === 'none') {
    return {
      title: baseTitle || input.title,
      body: baseBody,
      curatedBy: 'heuristic',
      changed: baseBody !== input.body.trim() || baseTitle !== input.title.trim(),
    };
  }

  const chunks = splitIntoCurationChunks(baseBody, MAX_AI_CURATION_CHUNK_CHARS);
  const curatedChunks: string[] = [];
  let suggestedTitle: string | null = null;
  let aiUsed = false;

  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    if (i >= MAX_AI_CURATION_CHUNKS) {
      // Keep remaining chunks pre-cleaned without risking a serverless timeout
      curatedChunks.push(chunk);
      continue;
    }

    const prompt = [
      'Eres un editor profesional de textos para Vocaverso (app de lectura inmersiva de idiomas).',
      isWiki
        ? 'El siguiente fragmento viene de WIKIPEDIA. Elimina cualquier resto de encabezados de navegación, tablas de contenido, referencias [1], enlaces [editar], leyendas de pie de foto aisladas, categorías o secciones tipo "Véase también / Referencias / Enlaces externos".'
        : input.sourceKind === 'pdf'
          ? 'El siguiente fragmento fue extraído de un PDF. Corrige saltos de línea rotos, encabezados/pies de página repetidos, números de página sueltos y une los párrafos para que se lea de forma fluida y natural.'
          : 'Limpia y da formato legible al siguiente artículo importado, eliminando menús, encabezados repetitivos o ruido editorial.',
      'REGLAS ESTRICTAS:',
      '1. Conserva el 100% del idioma original y del contenido informativo real. NO traduzcas ni resumas.',
      '2. Organiza el texto en párrafos limpios separados por una línea en blanco (\\n\\n), sin sintaxis Markdown (#, **, *).',
      i === 0
        ? '3. Devuelve también un "title" limpio y legible (sin "- Wikipedia").'
        : '3. Devuelve "title": null.',
      'Responde SOLO con JSON válido: {"title": string | null, "body": "..."}',
      '',
      'TEXTO:',
      '"""',
      chunk,
      '"""',
    ].join('\n');

    const result = await generateAiJson(
      {
        prompt,
        schema: curationChunkSchema,
        temperature: 0.1,
        maxOutputTokens: 8_192,
        timeoutMs: 12_000,
      },
      input.aiConfig
    );

    if (result.ok) {
      const candidate = result.data.body.trim();
      // Safety guardrail: reject pathological truncation or runaway expansion
      const minRatio = isWiki ? 0.25 : 0.45;
      if (
        candidate.length >= chunk.length * minRatio &&
        candidate.length <= chunk.length * 1.3
      ) {
        curatedChunks.push(candidate);
        aiUsed = true;
        if (i === 0 && result.data.title?.trim()) {
          suggestedTitle = result.data.title
            .replace(/\s*[-–—]\s*wikipedia.*$/i, '')
            .trim();
        }
        continue;
      }
    }

    curatedChunks.push(chunk);
  }

  const finalBody = curatedChunks.join('\n\n').trim();
  const finalTitle = (suggestedTitle || baseTitle || input.title).slice(0, 180);

  return {
    title: finalTitle,
    body: finalBody,
    curatedBy: aiUsed ? input.aiConfig.mode : 'heuristic',
    changed: finalBody !== input.body.trim() || finalTitle !== input.title.trim(),
  };
}
