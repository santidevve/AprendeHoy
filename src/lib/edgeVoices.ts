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
    { id: 'fr-FR-YvetteNeural', label: 'Yvette (Francia · Natural)', locale: 'fr-FR', gender: 'Femenina' },
    { id: 'fr-FR-YvesNeural', label: 'Yves (Francia · Clara)', locale: 'fr-FR', gender: 'Masculina' },
    { id: 'fr-CA-SylvieNeural', label: 'Sylvie (Canadá · Natural)', locale: 'fr-CA', gender: 'Femenina' },
    { id: 'fr-CA-JeanNeural', label: 'Jean (Canadá · Cálida)', locale: 'fr-CA', gender: 'Masculina' },
    { id: 'fr-BE-CharlineNeural', label: 'Charline (Bélgica · Natural)', locale: 'fr-BE', gender: 'Femenina' },
    { id: 'fr-BE-GerardNeural', label: 'Gérard (Bélgica · Clara)', locale: 'fr-BE', gender: 'Masculina' },
    { id: 'fr-CH-ArianeNeural', label: 'Ariane (Suiza · Natural)', locale: 'fr-CH', gender: 'Femenina' },
    { id: 'fr-CH-FabriceNeural', label: 'Fabrice (Suiza · Clara)', locale: 'fr-CH', gender: 'Masculina' },
  ],
  de: [
    { id: 'de-DE-KatjaNeural', label: 'Katja (Alemania · Natural)', locale: 'de-DE', gender: 'Femenina' },
    { id: 'de-DE-ConradNeural', label: 'Conrad (Alemania · Clara)', locale: 'de-DE', gender: 'Masculina' },
  ],
  it: [
    { id: 'it-IT-IsabellaNeural', label: 'Isabella (Italia · Natural)', locale: 'it-IT', gender: 'Femenina' },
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
  fr: 'fr-FR-YvetteNeural',
  de: 'de-DE-KatjaNeural',
  it: 'it-IT-IsabellaNeural',
  pt: 'pt-BR-FranciscaNeural',
  ja: 'ja-JP-NanamiNeural',
  ar: 'ar-SA-ZariyahNeural',
  es: 'es-ES-ElviraNeural',
};

/**
 * Legacy voice IDs kept valid so previously saved user preferences never fail validation.
 */
export const LEGACY_VOICE_ALIASES: Record<string, string> = {
  'fr-FR-DeniseNeural': 'fr-FR-YvetteNeural',
  'fr-FR-HenriNeural': 'fr-FR-YvesNeural',
  'it-IT-ElsaNeural': 'it-IT-IsabellaNeural',
};

const ALL_VOICES_LIST = Object.values(EDGE_VOICE_CATALOG).flat();
const ALL_VOICES_SET = new Set([
  ...ALL_VOICES_LIST.map((v) => v.id),
  ...Object.keys(LEGACY_VOICE_ALIASES),
]);
const VOICE_LOCALE_MAP = new Map(ALL_VOICES_LIST.map((v) => [v.id, v.locale]));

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

export function getVoiceLocale(voiceId: string, fallbackLocale: string): string {
  const trimmed = voiceId.trim();
  const canonical = LEGACY_VOICE_ALIASES[trimmed] ?? trimmed;
  return VOICE_LOCALE_MAP.get(canonical) ?? fallbackLocale;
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
  if (preferredVoice) {
    const trimmed = preferredVoice.trim();
    if (voices.some((v) => v.id === trimmed)) {
      return trimmed;
    }
    const alias = LEGACY_VOICE_ALIASES[trimmed];
    if (alias && voices.some((v) => v.id === alias)) {
      return alias;
    }
  }
  return getDefaultVoiceForLanguage(base);
}
