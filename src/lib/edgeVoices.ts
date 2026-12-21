export interface EdgeVoiceOption {
  id: string;
  label: string;
  locale: string;
  gender: 'Femenina' | 'Masculina';
}

export const EDGE_VOICE_CATALOG: Record<string, EdgeVoiceOption[]> = {
  en: [
    { id: 'en-US-AriaNeural', label: 'Aria (EE. UU. · Natural)', locale: 'en-US', gender: 'Femenina' },
    { id: 'en-GB-SoniaNeural', label: 'Sonia (Reino Unido · Clara)', locale: 'en-GB', gender: 'Femenina' },
    { id: 'en-US-GuyNeural', label: 'Guy (EE. UU. · Cálida)', locale: 'en-US', gender: 'Masculina' },
  ],
  fr: [
    { id: 'fr-FR-DeniseNeural', label: 'Denise (Francia · Natural)', locale: 'fr-FR', gender: 'Femenina' },
    { id: 'fr-FR-HenriNeural', label: 'Henri (Francia · Clara)', locale: 'fr-FR', gender: 'Masculina' },
  ],
  de: [
    { id: 'de-DE-KatjaNeural', label: 'Katja (Alemania · Natural)', locale: 'de-DE', gender: 'Femenina' },
    { id: 'de-DE-ConradNeural', label: 'Conrad (Alemania · Clara)', locale: 'de-DE', gender: 'Masculina' },
  ],
  it: [
    { id: 'it-IT-ElsaNeural', label: 'Elsa (Italia · Natural)', locale: 'it-IT', gender: 'Femenina' },
    { id: 'it-IT-DiegoNeural', label: 'Diego (Italia · Clara)', locale: 'it-IT', gender: 'Masculina' },
  ],
  pt: [
    { id: 'pt-BR-FranciscaNeural', label: 'Francisca (Brasil · Natural)', locale: 'pt-BR', gender: 'Femenina' },
    { id: 'pt-BR-AntonioNeural', label: 'Antônio (Brasil · Clara)', locale: 'pt-BR', gender: 'Masculina' },
  ],
  ja: [
    { id: 'ja-JP-NanamiNeural', label: 'Nanami (Japón · Natural)', locale: 'ja-JP', gender: 'Femenina' },
    { id: 'ja-JP-KeitaNeural', label: 'Keita (Japón · Clara)', locale: 'ja-JP', gender: 'Masculina' },
  ],
  ar: [
    { id: 'ar-SA-ZariyahNeural', label: 'Zariyah (Árabe · Natural)', locale: 'ar-SA', gender: 'Femenina' },
    { id: 'ar-SA-HamedNeural', label: 'Hamed (Árabe · Clara)', locale: 'ar-SA', gender: 'Masculina' },
  ],
  es: [
    { id: 'es-ES-ElviraNeural', label: 'Elvira (España · Natural)', locale: 'es-ES', gender: 'Femenina' },
    { id: 'es-MX-DaliaNeural', label: 'Dalia (México · Natural)', locale: 'es-MX', gender: 'Femenina' },
  ],
};

export const DEFAULT_EDGE_VOICES: Record<string, string> = {
  en: 'en-US-AriaNeural',
  fr: 'fr-FR-DeniseNeural',
  de: 'de-DE-KatjaNeural',
  it: 'it-IT-ElsaNeural',
  pt: 'pt-BR-FranciscaNeural',
  ja: 'ja-JP-NanamiNeural',
  ar: 'ar-SA-ZariyahNeural',
  es: 'es-ES-ElviraNeural',
};

const ALL_VOICES_SET = new Set(
  Object.values(EDGE_VOICE_CATALOG)
    .flat()
    .map((v) => v.id)
);

export function getVoicesForLanguage(langCode: string): EdgeVoiceOption[] {
  const base = langCode.trim().toLowerCase().split(/[-_]/)[0];
  return EDGE_VOICE_CATALOG[base] ?? EDGE_VOICE_CATALOG.en;
}

export function getDefaultVoiceForLanguage(langCode: string): string {
  const base = langCode.trim().toLowerCase().split(/[-_]/)[0];
  return DEFAULT_EDGE_VOICES[base] ?? DEFAULT_EDGE_VOICES.en;
}

export function isValidEdgeVoice(voice: string): boolean {
  return ALL_VOICES_SET.has(voice.trim());
}

/**
 * Resolves a voice that matches the text's language (so an English voice isn't used to read Japanese).
 */
export function resolveVoiceForLanguage(
  preferredVoice: string | null | undefined,
  langCode: string
): string {
  const base = langCode.trim().toLowerCase().split(/[-_]/)[0];
  const voices = getVoicesForLanguage(base);
  if (preferredVoice && voices.some((v) => v.id === preferredVoice)) {
    return preferredVoice;
  }
  return getDefaultVoiceForLanguage(base);
}
