# 02 · Supabase, Esquema SQL y Row Level Security (RLS)

Toda la definición idempotente de base de datos, triggers, índices, funciones RPC y políticas de seguridad se encuentra en [`supabase/migrations/0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql).

## Tablas principales

| Tabla | Propósito | RLS |
|---|---|---|
| `profiles` | Nombre, idioma nativo (`es`), voz TTS preferida y tema (`light`/`dark`). | `auth.uid() = id` |
| `languages` | Catálogo de 8 idiomas soportados (`en`, `fr`, `de`, `it`, `pt`, `ja`, `ar`, `es`) con `is_rtl` y `default_tts_voice`. | Lectura compartida |
| `user_languages` | Idiomas en estudio por usuario, nivel CEFR (`A1`–`C2`), meta diaria, racha e índice único parcial `uniq_user_active_language`. | `auth.uid() = user_id` |
| `texts` | Lecturas importadas (`url`, `file`, `manual`), conteo de palabras, `audio_path`, `audio_status`, progreso y última lectura. | `auth.uid() = user_id` |
| `vocabulary_terms` | Caché global de traducciones (`UNIQUE(language_id, normalized_term, target_lang_code)`) con fonética, explicación y ejemplo. | Lectura/inserción autenticada |
| `user_vocabulary` | Estado personal (`new`, `learning`, `known`), nota personalizada y campos SM-2 (`ease_factor`, `interval_days`, `repetitions`, `next_review_at`). | `auth.uid() = user_id` |
| `daily_study_logs` | Agregado diario (`UNIQUE(user_id, language_id, studied_on)`) de segundos de lectura/repaso y contadores de vocabulario. | `auth.uid() = user_id` |
| `review_logs` | Historial granular de cada calificación SM-2 (`quality` 1–4) para calcular la tasa de retención. | `auth.uid() = user_id` |
| `api_usage_logs` | Cuotas diarias por usuario (`translation_lookups`, `url_imports`, `tts_syntheses`) para rate limiting HTTP `429`. | `auth.uid() = user_id` |

## Automatizaciones en PostgreSQL

- **Trigger `handle_new_user`:** Al registrarse un usuario en `auth.users`, crea automáticamente su fila en `profiles` y su primer idioma activo (`en`, nivel `B1`, meta `20 min`).
- **RPC `increment_daily_study_log` y `consume_daily_quota`:** Operaciones atómicas `INSERT ... ON CONFLICT DO UPDATE` que evitan condiciones de carrera en heartbeats concurrentes y cuotas diarias.

## Configuración del bucket `tts-audio` (Supabase Storage)

1. Crea un bucket privado llamado **`tts-audio`** en **Supabase Dashboard → Storage** (o aplica la migración `0001_initial_schema.sql`).
2. Los archivos se guardan bajo la ruta `{userId}/{textId}.mp3`.
3. El servidor usa `SUPABASE_SERVICE_ROLE_KEY` en `src/lib/supabase/admin.ts` para subir el MP3 y generar URLs firmadas temporales (1 hora) servidas desde `/api/texts/[id]/audio`.
