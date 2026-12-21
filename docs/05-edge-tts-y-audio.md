# 05 · Audio Neuronal con MS Edge TTS y Caché en Supabase Storage

## Cómo funciona (`src/lib/edgeTts.ts`)

Vocaverso utiliza el paquete **`msedge-tts`** (sin API key ni costos por caracter) para generar narraciones neuronales en formato **`audio-24khz-48kbitrate-mono-mp3`**.

### Catálogo de voces neuronales por idioma

| Idioma | Voz por defecto | Voces alternativas |
|---|---|---|
| Inglés (`en`) | `en-US-AriaNeural` | `en-GB-SoniaNeural`, `en-US-GuyNeural` |
| Francés (`fr`) | `fr-FR-YvetteNeural` | `fr-FR-YvesNeural`, `fr-CA-SylvieNeural`, `fr-CA-JeanNeural`, `fr-BE-CharlineNeural`, `fr-BE-GerardNeural`, `fr-CH-ArianeNeural`, `fr-CH-FabriceNeural` |
| Alemán (`de`) | `de-DE-KatjaNeural` | `de-DE-ConradNeural` |
| Italiano (`it`) | `it-IT-IsabellaNeural` | `it-IT-DiegoNeural` |
| Portugués (`pt`) | `pt-BR-FranciscaNeural` | `pt-BR-AntonioNeural` |
| Japonés (`ja`) | `ja-JP-NanamiNeural` | `ja-JP-KeitaNeural` |
| Árabe (`ar`) | `ar-SA-ZariyahNeural` | `ar-SA-HamedNeural` |
| Español (`es`) | `es-ES-ElviraNeural` | `es-MX-DaliaNeural` |

`resolveVoiceForLanguage(preferredVoice, textLangCode)` garantiza que siempre se use una voz compatible con el idioma real de la lectura (por ejemplo, si tu voz guardada es inglesa pero abres una lectura japonesa, selecciona automáticamente `ja-JP-NanamiNeural`). Las voces heredadas (`fr-FR-DeniseNeural`, `fr-FR-HenriNeural`, `it-IT-ElsaNeural`) siguen siendo válidas mediante `LEGACY_VOICE_ALIASES` y se redirigen al catálogo activo sin romper preferencias guardadas.

## Seguridad SSML, fragmentación y caché

1. Todo texto se escapa contra caracteres XML (`&`, `<`, `>`, `"`, `'`) antes de pasarlo a `tts.toStream(...)`.
2. Textos largos se dividen en bloques de ~2.200 caracteres respetando límites de párrafo y oración, y sus fragmentos MP3 se concatenan en un único `Buffer`.
3. La duración estimada se calcula a partir del bitrate fijo (48 kbps ≈ 6.000 bytes/s) y el reproductor HTML5 ajusta la duración exacta en `onLoadedMetadata`.
4. El MP3 se guarda **una sola vez** en Supabase Storage (`tts-audio/{userId}/{textId}.mp3`) y se actualiza `texts.audio_status = 'ready'`.

## Manejo de errores y respaldo

- Si `msedge-tts` falla o sufre rate-limit temporal desde una IP serverless, `POST /api/texts/[id]/audio` marca `audio_status = 'failed'`.
- En el Lector Interactivo el usuario ve el botón **Reintentar audio** y dispone en todo momento del respaldo instantáneo **Escuchar (navegador)** con `Web Speech API`.
- La cuota diaria (`tts_syntheses`: 25/día por usuario) protege el endpoint contra abusos.
