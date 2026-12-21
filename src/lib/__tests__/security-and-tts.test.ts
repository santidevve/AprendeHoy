import { describe, expect, it } from 'vitest';
import {
  extractArticleFromHtml,
  isPrivateOrReservedIp,
  validateUrlSyntax,
} from '@/lib/urlImporter';
import {
  escapeSsmlText,
  getDefaultVoiceForLanguage,
  getVoiceLocale,
  isValidEdgeVoice,
  resolveVoiceForLanguage,
  splitTextForTts,
} from '@/lib/edgeTts';
import { enforceDailyRateLimit, RateLimitError } from '@/lib/rateLimit';

describe('Anti-SSRF URL validation & Readability extraction', () => {
  it('blocks localhost, private IPv4, cloud metadata, and IPv6 loopback', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.4.1')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.10')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('fe80::1')).toBe(true);
    expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);

    expect(() => validateUrlSyntax('http://127.0.0.1/admin')).toThrow();
    expect(() => validateUrlSyntax('http://localhost:3000')).toThrow();
    expect(() => validateUrlSyntax('file:///etc/passwd')).toThrow();
    expect(() => validateUrlSyntax('http://169.254.169.254/latest/meta-data')).toThrow();
    expect(validateUrlSyntax('https://example.org/article').hostname).toBe('example.org');
  });

  it('extracts clean title and article text from HTML', () => {
    const html = `<!doctype html>
      <html>
        <head><title>Deep Reading Habits</title></head>
        <body>
          <nav><a href="/">Home</a><a href="/about">About</a></nav>
          <article>
            <h1>Deep Reading Habits</h1>
            <p>Reading twenty minutes every morning improves comprehension and expands your vocabulary naturally across authentic contexts.</p>
            <p>When you pair immersive reading with spaced repetition, unfamiliar words quickly become intuitive and effortless.</p>
          </article>
          <footer>Copyright 2026</footer>
        </body>
      </html>`;
    const article = extractArticleFromHtml(html, 'https://example.org/deep-reading');
    expect(article.title).toContain('Deep Reading Habits');
    expect(article.body).toContain('Reading twenty minutes every morning');
    expect(article.body).not.toContain('Copyright 2026');
  });
});

describe('MS Edge TTS catalog and SSML utilities', () => {
  it('resolves language-appropriate neural voices and escapes SSML XML', () => {
    expect(getDefaultVoiceForLanguage('ja')).toBe('ja-JP-NanamiNeural');
    expect(getDefaultVoiceForLanguage('ar')).toBe('ar-SA-ZariyahNeural');
    expect(isValidEdgeVoice('en-US-AriaNeural')).toBe(true);
    expect(isValidEdgeVoice('fake-voice')).toBe(false);
    // Switching from English voice to Japanese text falls back to Japanese voice
    expect(resolveVoiceForLanguage('en-US-AriaNeural', 'ja')).toBe('ja-JP-NanamiNeural');
    expect(escapeSsmlText('Coffee & <Tea> "hot"')).toBe(
      'Coffee &amp; &lt;Tea&gt; &quot;hot&quot;'
    );
    expect(splitTextForTts('Para 1.\n\nPara 2.', 10)).toHaveLength(2);
  });

  it('supports verified French and Italian voices, regional locales, and legacy aliases', () => {
    expect(getDefaultVoiceForLanguage('fr')).toBe('fr-FR-YvetteNeural');
    expect(getDefaultVoiceForLanguage('it')).toBe('it-IT-IsabellaNeural');

    expect(isValidEdgeVoice('fr-CA-SylvieNeural')).toBe(true);
    expect(isValidEdgeVoice('fr-BE-CharlineNeural')).toBe(true);
    expect(isValidEdgeVoice('fr-CH-ArianeNeural')).toBe(true);
    expect(isValidEdgeVoice('it-IT-IsabellaNeural')).toBe(true);
    expect(isValidEdgeVoice('it-IT-DiegoNeural')).toBe(true);

    // Legacy IDs remain valid and resolve to current catalog defaults
    expect(isValidEdgeVoice('fr-FR-DeniseNeural')).toBe(true);
    expect(isValidEdgeVoice('fr-FR-HenriNeural')).toBe(true);
    expect(isValidEdgeVoice('it-IT-ElsaNeural')).toBe(true);
    expect(resolveVoiceForLanguage('fr-FR-DeniseNeural', 'fr')).toBe('fr-FR-YvetteNeural');
    expect(resolveVoiceForLanguage('fr-FR-HenriNeural', 'fr')).toBe('fr-FR-YvesNeural');
    expect(resolveVoiceForLanguage('it-IT-ElsaNeural', 'it')).toBe('it-IT-IsabellaNeural');

    // Cross-language fallback
    expect(resolveVoiceForLanguage('en-US-AriaNeural', 'fr')).toBe('fr-FR-YvetteNeural');
    expect(resolveVoiceForLanguage('en-US-AriaNeural', 'it')).toBe('it-IT-IsabellaNeural');

    // Regional locale helper for browser speech fallback
    expect(getVoiceLocale('fr-CA-SylvieNeural', 'fr-FR')).toBe('fr-CA');
    expect(getVoiceLocale('fr-BE-CharlineNeural', 'fr-FR')).toBe('fr-BE');
    expect(getVoiceLocale('fr-CH-ArianeNeural', 'fr-FR')).toBe('fr-CH');
    expect(getVoiceLocale('it-IT-IsabellaNeural', 'it-IT')).toBe('it-IT');
    expect(getVoiceLocale('fr-FR-DeniseNeural', 'fr-FR')).toBe('fr-FR');

    // Escapes French/Italian apostrophes & ampersands cleanly while preserving accents
    expect(escapeSsmlText("L'école d'été à Paris & l'caffè è ottimo")).toBe(
      'L&apos;école d&apos;été à Paris &amp; l&apos;caffè è ottimo'
    );
  });
});

describe('Daily per-user rate limiter', () => {
  it('throws RateLimitError (HTTP 429) once daily quota is exceeded', async () => {
    const testUser = `00000000-0000-4000-8000-${Date.now().toString().slice(-12)}`;
    const first = await enforceDailyRateLimit(testUser, 'url_imports', 2);
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);

    const second = await enforceDailyRateLimit(testUser, 'url_imports', 2);
    expect(second.remaining).toBe(0);

    await expect(enforceDailyRateLimit(testUser, 'url_imports', 2)).rejects.toBeInstanceOf(
      RateLimitError
    );
  });
});
