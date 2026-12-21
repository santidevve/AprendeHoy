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
| `POST` | `/api/texts/import-url` | Extrae artículo desde `{ url, save?, level? }`. Protegido con anti-SSRF y cuota diaria (`url_imports`). |
| `POST` | `/api/texts/import-file` | Acepta `multipart/form-data` (`file`, `title?`, `level?`) o JSON para archivos `.txt` / `.srt` (máx. 2 MB). |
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
| `POST` | `/api/vocabulary/status` | Actualiza estado (`new` \| `learning` \| `known`) y devuelve el nuevo `dueCount`. |
| `PATCH` | `/api/vocabulary/note` | Guarda `{ vocabularyTermId, customNote, manualTranslation? }`. |
| `GET` | `/api/vocabulary/export?format=csv\|tsv&scope=active\|all` | Descarga respaldo en CSV (UTF-8 BOM) o Anki TSV. |
| `GET` | `/api/review?limit=50` | Lista tarjetas `learning` vencidas para repasar. |
| `POST` | `/api/review/[id]` | Aplica SM-2 (`{ quality: 1\|2\|3\|4, elapsedSeconds }`), inserta en `review_logs` y devuelve `remainingDue` y `streakDays`. |
