# 03 · Referencia de API (`/api/*`)

Todos los Route Handlers exigen sesión válida (o sesión Demo automática cuando Supabase no está configurado), validan entradas con **`zod`** y devuelven respuestas JSON con códigos HTTP estándar (`200`, `201`, `400`, `401`, `404`, `413`, `415`, `422`, `429`, `500`).

## Configuración y Estadísticas

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/settings` | Devuelve `profile`, `activeLanguage`, `languages` y `dueCount`. |
| `PATCH` | `/api/settings` | Actualiza `name`, `nativeLanguageCode`, `targetLanguageCode`, `level`, `dailyGoalMinutes`, `preferredTtsVoice`, `theme`. |
| `GET` | `/api/stats?range=7d\|30d\|90d` | Devuelve `stats` (`DashboardStats`), `recentText` y `activeLanguage`. |

## Lecturas y Audio

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/texts?level=&source=&q=&all=1` | Lista lecturas enriquecidas con porcentaje de palabras conocidas y minutos estimados. |
| `POST` | `/api/texts` | Crea lectura (`title`, `body`, `level`, `source`, `sourceUrl?`). |
| `POST` | `/api/texts/import-url` | Extrae artículo desde `{ url, save?, level?, languageId? }`. Protegido con anti-SSRF, cuota diaria (`url_imports`) y detección de idioma. |
| `POST` | `/api/texts/import-file` | Acepta `multipart/form-data` (`file`, `title?`, `level?`, `languageId?`) o JSON para archivos `.txt` / `.srt` (máx. 2 MB) con detección de idioma. |
| `POST` | `/api/texts/detect-language` | Detecta el idioma dominante con `gemini-3.5-flash-lite` y fallback determinístico (`htmlLang` → Unicode → *stop words*). |
| `POST` | `/api/texts/analyze` | Análisis completo vía Google AI Studio (`gemini-3.5-flash-lite`): idioma, nivel CEFR sugerido, título, resumen en español, palabras clave y limpieza opcional de saltos de línea (`formattedText`). |
| `GET` | `/api/texts/[id]` | Obtiene una lectura junto con `vocabMap`. |
| `PATCH` | `/api/texts/[id]` | Actualiza título, nivel o `lastReadProgress`. |
| `DELETE` | `/api/texts/[id]` | Elimina la lectura y su archivo MP3 cacheado en Storage. |
| `GET` | `/api/texts/[id]/audio` | Transmite el MP3 (Demo) o redirige `302` a la URL firmada de Supabase Storage. |
| `POST` | `/api/texts/[id]/audio` | Sintetiza o reintenta (`{ voice?, force? }`) el audio con **MS Edge TTS** (cuota `tts_syntheses`). |
| `POST` | `/api/texts/[id]/heartbeat` | Registra `{ seconds: 1..300, progress?: 0..100 }` en `daily_study_logs` y recalcula racha. |

## Vocabulario y Repaso SRS

| Método | Ruta | Descripción |
|---|---|---|
| `POST` | `/api/vocabulary/lookup` | Busca `{ term, languageId?, contextSentence? }` en caché `vocabulary_terms` o consulta MyMemory / Free Dictionary API (cuota `translation_lookups` solo en cache miss). |
| `POST` | `/api/vocabulary/status` | Actualiza estado (`new` \| `learning` \| `known`) o nivel `masteryLevel` (`1..5`) y devuelve el nuevo `dueCount` y `masteryLevel`. |
| `PATCH` | `/api/vocabulary/note` | Guarda `{ vocabularyTermId, customNote, manualTranslation? }`. |
| `GET` | `/api/vocabulary/export?format=csv\|tsv&scope=active\|all` | Descarga respaldo en CSV (UTF-8 BOM) o Anki TSV. |
| `GET` | `/api/review?sort=priority\|due&limit=50` | Lista tarjetas `learning` vencidas ordenadas por prioridad SM-2 (`priority`, por defecto) o fecha (`due`). |
| `POST` | `/api/review/[id]` | Aplica SM-2 (`{ quality: 1\|2\|3\|4, elapsedSeconds }`), inserta en `review_logs` y devuelve `remainingDue` y `streakDays`. |

## Teacher Virtual (Gemini Live + Flash-Lite)

| Método | Ruta | Descripción |
|---|---|---|
| `POST` | `/api/teacher/prepare` | Genera una **misión dinámica** de 3 pasos y palabras objetivo sugeridas con `gemini-3.5-flash-lite` (fallback local rotativo si falta `GEMINI_API_KEY`). |
| `POST` | `/api/teacher/token` | Emite un **token efímero** de Gemini Live (`gemini-live-1`, cuota `live_teacher_sessions`), inyectando misión dinámica, palabras confirmadas y **corrección inmediata**. Devuelve HTTP `503` si falta `GEMINI_API_KEY`. |
| `POST` | `/api/teacher/feedback` | Analiza la transcripción final con `gemini-3.5-flash-lite`: hasta 3 errores clave, 3 frases útiles para SRS y frase motivadora. |
| `POST` | `/api/teacher/session` | Registra `{ seconds: 5..900 }` de práctica oral en `daily_study_logs` y actualiza la racha. |
