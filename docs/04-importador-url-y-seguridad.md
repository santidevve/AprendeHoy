# 04 · Importador de URL, Seguridad Anti-SSRF y Parser `.txt/.srt`

## Extracción de artículos desde URL (`src/lib/urlImporter.ts`)

Para ofrecer una experiencia limpia en Vercel serverless sin depender de un navegador headless, Vocaverso combina **`linkedom`** (DOM ligero en memoria) con **`@mozilla/readability`**.

### Controles de seguridad (Anti-SSRF)

Antes de abrir cualquier conexión HTTP —y de nuevo en cada redirección `3xx` (máximo 5 saltos)— el importador verifica:

1. **Esquema estricto:** solo `http://` y `https://` (rechaza `file://`, `ftp://`, `data://`, credenciales incrustadas).
2. **Hostnames bloqueados:** rechaza `localhost`, `*.local`, `*.internal` y `metadata.google.internal`.
3. **Resolución DNS (`dns.lookup(..., { all: true })`):** bloquea cualquier IPv4 o IPv6 privada, reservada o de metadatos:
   - `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10` (CGNAT), `127.0.0.0/8` (loopback)
   - `169.254.0.0/16` (link-local / metadatos cloud), `172.16.0.0/12`, `192.168.0.0/16`
   - IPv6 `::`, `::1`, `fc00::/7`, `fe80::/10`, `ff00::/8` y direcciones IPv4-mapped `::ffff:*`
4. **Límites de red:** timeout de **10 segundos** (`AbortController`), máximo **3 MB** de HTML y verificación de `Content-Type` (`text/html`, `application/xhtml`, `text/plain`).
5. **Cuota diaria:** `enforceDailyRateLimit(userId, 'url_imports')` limita a 30 importaciones/día por usuario (HTTP `429`).

## Parser de subtítulos `.srt` y texto `.txt` (`src/lib/subtitleParser.ts`)

- Límite máximo de archivo: **2 MB**.
- En `.srt`: elimina índices numéricos, líneas de tiempo (`HH:MM:SS,mmm --> HH:MM:SS,mmm`), cabeceras `WEBVTT`, etiquetas HTML (`<i>`, `<b>`) y códigos ASS (`{\an8}`).
- Deduplica líneas consecutivas idénticas y agrupa las intervenciones en párrafos naturales de lectura.

## Tokenización multilingüe (`src/lib/tokenizer.ts`)

- Usa `Intl.Segmenter(langCode, { granularity: 'word' })` para segmentar palabras con precisión en idiomas sin espacios (japonés, chino, tailandés).
- Activa `dir="rtl"` automáticamente en árabe, hebreo, persa y urdu (`isRtlLanguage`).
- Normaliza términos eliminando signos diacríticos árabes (*tashkeel*) y puntuación externa para maximizar aciertos de caché en `vocabulary_terms`.
