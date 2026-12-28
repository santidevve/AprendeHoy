import dns from 'node:dns/promises';
import net from 'node:net';
import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';
import {
  cleanEncyclopedicPlainText,
  cleanWikipediaHtml,
  isWikipediaUrl,
} from '@/lib/textCurator';

export interface ImportedArticle {
  title: string;
  body: string;
  excerpt: string;
  sourceUrl: string;
  siteName: string | null;
  htmlLang?: string | null;
}

const FETCH_TIMEOUT_MS = 10_000;
const MAX_HTML_BYTES = 3 * 1024 * 1024; // 3 MB
const MAX_REDIRECTS = 5;
const MAX_ARTICLE_CHARS = 400_000;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

export class UrlImportError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'UrlImportError';
    this.status = status;
  }
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast / reserved
  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(clean);
  if (version === 4) {
    return isPrivateIpv4(clean);
  }
  if (version === 6) {
    if (clean === '::' || clean === '::1') return true;
    // IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1 or ::ffff:7f00:1
    if (clean.startsWith('::ffff:')) {
      const mapped = clean.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) {
        return isPrivateIpv4(mapped);
      }
      // Hex IPv4-mapped format e.g. ::ffff:7f00:1
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
          return isPrivateIpv4(ipv4);
        }
      }
      return true;
    }
    // Unique local (fc00::/7) and link-local (fe80::/10) and multicast (ff00::/8)
    const firstHextet = parseInt(clean.split(':')[0] || '0', 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10
    if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8
    return false;
  }
  return true;
}

export function validateUrlSyntax(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new UrlImportError('La URL ingresada no es válida.', 400);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new UrlImportError('Solo se permiten URLs con protocolo http:// o https://.', 400);
  }

  if (parsed.username || parsed.password) {
    throw new UrlImportError('No se permiten credenciales incrustadas en la URL.', 400);
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || BLOCKED_HOSTNAMES.has(host) || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new UrlImportError('Por seguridad, no se permiten direcciones locales o privadas.', 400);
  }

  // If hostname is a raw IP literal, verify immediately
  const bareHost = host.replace(/^\[|\]$/g, '');
  if (net.isIP(bareHost) !== 0 && isPrivateOrReservedIp(bareHost)) {
    throw new UrlImportError('Por seguridad, no se permiten IPs privadas o de loopback.', 400);
  }

  return parsed;
}

export async function assertPublicHostname(url: URL): Promise<void> {
  const bareHost = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (net.isIP(bareHost) !== 0) {
    if (isPrivateOrReservedIp(bareHost)) {
      throw new UrlImportError('Por seguridad, no se permiten IPs privadas o de loopback.', 400);
    }
    return;
  }

  let records: { address: string }[];
  try {
    records = await dns.lookup(bareHost, { all: true });
  } catch {
    throw new UrlImportError('No se pudo resolver el dominio de la URL proporcionada.', 422);
  }

  if (!records.length) {
    throw new UrlImportError('No se encontraron registros DNS para el dominio.', 422);
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new UrlImportError(
        'Por seguridad, el dominio apunta a una dirección privada o reservada.',
        400
      );
    }
  }
}

async function readResponseWithLimit(response: Response, maxBytes: number): Promise<string> {
  const contentLength = Number(response.headers.get('content-length') ?? '0');
  if (contentLength > maxBytes) {
    throw new UrlImportError('La página excede el tamaño máximo permitido (3 MB).', 413);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new UrlImportError('La página excede el tamaño máximo permitido (3 MB).', 413);
    }
    return text;
  }

  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new UrlImportError('La página excede el tamaño máximo permitido (3 MB).', 413);
      }
      chunks.push(value);
    }
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

function extractDeclaredHtmlLang(document: Document): string | null {
  const htmlLang = document.documentElement?.getAttribute('lang')?.trim();
  if (htmlLang) return htmlLang.slice(0, 35);

  const ogLocale = document
    .querySelector('meta[property="og:locale"]')
    ?.getAttribute('content')
    ?.trim();
  if (ogLocale) return ogLocale.slice(0, 35);

  const metaLang = document
    .querySelector('meta[http-equiv="content-language"]')
    ?.getAttribute('content')
    ?.trim();
  return metaLang ? metaLang.slice(0, 35) : null;
}

export function extractArticleFromHtml(html: string, sourceUrl: string): ImportedArticle {
  const { document } = parseHTML(html);
  const htmlLang = extractDeclaredHtmlLang(document as unknown as Document);

  // Clean noisy elements before Readability parses
  for (const selector of ['script', 'style', 'noscript', 'iframe', 'svg']) {
    document.querySelectorAll(selector).forEach((el) => el.remove());
  }

  const isWiki = isWikipediaUrl(sourceUrl);
  if (isWiki) {
    cleanWikipediaHtml(document as unknown as Document);
  }

  const reader = new Readability(document as unknown as Document, {
    charThreshold: 120,
  });
  const parsed = reader.parse();

  const rawText = parsed?.textContent?.trim() || '';
  const fallbackTitle =
    parsed?.title?.trim() ||
    document.querySelector('title')?.textContent?.trim() ||
    new URL(sourceUrl).hostname;

  const paragraphs = rawText
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((block) =>
      block
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((p) => p.length > 0);

  const rawBody = paragraphs.join('\n\n').slice(0, MAX_ARTICLE_CHARS).trim();
  const body = isWiki
    ? cleanEncyclopedicPlainText(rawBody).slice(0, MAX_ARTICLE_CHARS).trim()
    : rawBody;

  if (!body || body.length < 40) {
    throw new UrlImportError(
      'No se pudo extraer contenido legible de esta URL. Es posible que el sitio requiera JavaScript o inicio de sesión; puedes copiar y pegar el texto manualmente.',
      422
    );
  }

  const excerpt = (parsed?.excerpt?.trim() || body.slice(0, 200)).replace(/\s+/g, ' ');

  return {
    title: fallbackTitle.slice(0, 180),
    body,
    excerpt,
    sourceUrl,
    siteName: parsed?.siteName?.trim() || null,
    htmlLang,
  };
}

export async function importArticleFromUrl(rawUrl: string): Promise<ImportedArticle> {
  let currentUrl = validateUrlSyntax(rawUrl);

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    await assertPublicHostname(currentUrl);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; VocaversoBot/1.0; +https://vocaverso.vercel.app)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en,es;q=0.9,*;q=0.5',
        },
      });
    } catch (error) {
      clearTimeout(timer);
      if (error instanceof Error && error.name === 'AbortError') {
        throw new UrlImportError('La descarga superó el tiempo límite de 10 segundos.', 504);
      }
      throw new UrlImportError('No se pudo conectar con la URL indicada.', 502);
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new UrlImportError('La URL devolvió una redirección sin destino.', 502);
      }
      if (redirects === MAX_REDIRECTS) {
        throw new UrlImportError('Demasiadas redirecciones al intentar leer la URL.', 502);
      }
      currentUrl = validateUrlSyntax(new URL(location, currentUrl).toString());
      continue;
    }

    if (!response.ok) {
      throw new UrlImportError(
        `El sitio respondió con error HTTP ${response.status}. Puedes copiar y pegar el texto manualmente.`,
        422
      );
    }

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
    if (
      contentType &&
      !contentType.includes('text/html') &&
      !contentType.includes('application/xhtml') &&
      !contentType.includes('text/plain')
    ) {
      throw new UrlImportError(
        'La URL no apunta a una página HTML o texto plano compatible.',
        415
      );
    }

    const html = await readResponseWithLimit(response, MAX_HTML_BYTES);
    if (contentType.includes('text/plain')) {
      const cleanBody = html.trim().slice(0, MAX_ARTICLE_CHARS);
      if (cleanBody.length < 20) {
        throw new UrlImportError('El archivo de texto está vacío o es demasiado corto.', 422);
      }
      return {
        title: currentUrl.hostname,
        body: cleanBody,
        excerpt: cleanBody.slice(0, 200),
        sourceUrl: currentUrl.toString(),
        siteName: currentUrl.hostname,
        htmlLang: null,
      };
    }

    return extractArticleFromHtml(html, currentUrl.toString());
  }

  throw new UrlImportError('No se pudo completar la descarga del artículo.', 502);
}
