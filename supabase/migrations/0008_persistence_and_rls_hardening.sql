-- ============================================================================
-- Vocaverso (AprendeHoy) — Migración 0008: persistencia de dominio 1–5,
-- traducciones personalizadas por usuario, tiempos de audio, endurecimiento
-- de RLS (initplan) e índices de claves foráneas.
-- Idempotente: segura para ejecutar múltiples veces.
-- ============================================================================

-- 1. Asegurar columnas de migraciones previas (0003 y 0006) de forma idempotente
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'America/Caracas'
  CHECK (char_length(timezone) BETWEEN 3 AND 64);

ALTER TABLE public.texts
  ADD COLUMN IF NOT EXISTS audio_timings jsonb;

-- 2. Nivel de dominio 1–5 y traducción personalizada por usuario
ALTER TABLE public.user_vocabulary
  ADD COLUMN IF NOT EXISTS mastery_level smallint
    CHECK (mastery_level IS NULL OR mastery_level BETWEEN 1 AND 5);

ALTER TABLE public.user_vocabulary
  ADD COLUMN IF NOT EXISTS custom_translation text
    CHECK (custom_translation IS NULL OR char_length(custom_translation) <= 300);

-- Backfill suave de mastery_level para filas existentes sin nivel explícito
UPDATE public.user_vocabulary
SET mastery_level = CASE
  WHEN status = 'known' THEN 5
  WHEN status = 'new' THEN 1
  WHEN repetitions >= 3 OR interval_days >= 10 THEN 4
  WHEN repetitions >= 1 OR interval_days >= 2 THEN 3
  ELSE 2
END
WHERE mastery_level IS NULL;

-- 3. Asegurar tabla text_terms e índices trigram (0003)
CREATE TABLE IF NOT EXISTS public.text_terms (
  text_id uuid NOT NULL REFERENCES public.texts(id) ON DELETE CASCADE,
  normalized_term text NOT NULL
    CHECK (char_length(normalized_term) BETWEEN 1 AND 200),
  PRIMARY KEY (text_id, normalized_term)
);

CREATE INDEX IF NOT EXISTS idx_text_terms_term
  ON public.text_terms (normalized_term);

ALTER TABLE public.text_terms ENABLE ROW LEVEL SECURITY;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_texts_title_trgm
  ON public.texts USING gin (title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_texts_body_trgm
  ON public.texts USING gin (body gin_trgm_ops);

-- 4. Índices de cobertura para claves foráneas (elimina avisos de rendimiento)
CREATE INDEX IF NOT EXISTS idx_daily_study_logs_language_id
  ON public.daily_study_logs (language_id);

CREATE INDEX IF NOT EXISTS idx_texts_language_id
  ON public.texts (language_id);

CREATE INDEX IF NOT EXISTS idx_user_languages_language_id
  ON public.user_languages (language_id);

CREATE INDEX IF NOT EXISTS idx_user_rewards_user_id
  ON public.user_rewards (user_id);

CREATE INDEX IF NOT EXISTS idx_user_vocabulary_term_id
  ON public.user_vocabulary (vocabulary_term_id);

-- 5. Endurecimiento de funciones (search_path fijo y permisos mínimos)
ALTER FUNCTION public.set_updated_at() SET search_path = public;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 6. Políticas RLS optimizadas con (select auth.uid()) y TO authenticated
--    (evita re-evaluación por fila = auth_rls_initplan)

-- profiles
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT TO authenticated
  USING ((select auth.uid()) = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE TO authenticated
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);

-- user_languages
DROP POLICY IF EXISTS "user_languages_select_own" ON public.user_languages;
CREATE POLICY "user_languages_select_own"
  ON public.user_languages FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_languages_insert_own" ON public.user_languages;
CREATE POLICY "user_languages_insert_own"
  ON public.user_languages FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_languages_update_own" ON public.user_languages;
CREATE POLICY "user_languages_update_own"
  ON public.user_languages FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_languages_delete_own" ON public.user_languages;
CREATE POLICY "user_languages_delete_own"
  ON public.user_languages FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- texts
DROP POLICY IF EXISTS "texts_select_own" ON public.texts;
CREATE POLICY "texts_select_own"
  ON public.texts FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "texts_insert_own" ON public.texts;
CREATE POLICY "texts_insert_own"
  ON public.texts FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "texts_update_own" ON public.texts;
CREATE POLICY "texts_update_own"
  ON public.texts FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "texts_delete_own" ON public.texts;
CREATE POLICY "texts_delete_own"
  ON public.texts FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- text_terms
DROP POLICY IF EXISTS "text_terms_select_own" ON public.text_terms;
CREATE POLICY "text_terms_select_own"
  ON public.text_terms FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.texts t
      WHERE t.id = text_id AND t.user_id = (select auth.uid())
    )
  );

DROP POLICY IF EXISTS "text_terms_insert_own" ON public.text_terms;
CREATE POLICY "text_terms_insert_own"
  ON public.text_terms FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.texts t
      WHERE t.id = text_id AND t.user_id = (select auth.uid())
    )
  );

-- user_vocabulary
DROP POLICY IF EXISTS "user_vocabulary_select_own" ON public.user_vocabulary;
CREATE POLICY "user_vocabulary_select_own"
  ON public.user_vocabulary FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_vocabulary_insert_own" ON public.user_vocabulary;
CREATE POLICY "user_vocabulary_insert_own"
  ON public.user_vocabulary FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_vocabulary_update_own" ON public.user_vocabulary;
CREATE POLICY "user_vocabulary_update_own"
  ON public.user_vocabulary FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_vocabulary_delete_own" ON public.user_vocabulary;
CREATE POLICY "user_vocabulary_delete_own"
  ON public.user_vocabulary FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- daily_study_logs
DROP POLICY IF EXISTS "daily_study_logs_select_own" ON public.daily_study_logs;
CREATE POLICY "daily_study_logs_select_own"
  ON public.daily_study_logs FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "daily_study_logs_insert_own" ON public.daily_study_logs;
CREATE POLICY "daily_study_logs_insert_own"
  ON public.daily_study_logs FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "daily_study_logs_update_own" ON public.daily_study_logs;
CREATE POLICY "daily_study_logs_update_own"
  ON public.daily_study_logs FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "daily_study_logs_delete_own" ON public.daily_study_logs;
CREATE POLICY "daily_study_logs_delete_own"
  ON public.daily_study_logs FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- review_logs
DROP POLICY IF EXISTS "review_logs_select_own" ON public.review_logs;
CREATE POLICY "review_logs_select_own"
  ON public.review_logs FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "review_logs_insert_own" ON public.review_logs;
CREATE POLICY "review_logs_insert_own"
  ON public.review_logs FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "review_logs_delete_own" ON public.review_logs;
CREATE POLICY "review_logs_delete_own"
  ON public.review_logs FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- api_usage_logs
DROP POLICY IF EXISTS "api_usage_logs_select_own" ON public.api_usage_logs;
CREATE POLICY "api_usage_logs_select_own"
  ON public.api_usage_logs FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

-- user_wallets
DROP POLICY IF EXISTS "user_wallets_select_own" ON public.user_wallets;
CREATE POLICY "user_wallets_select_own"
  ON public.user_wallets FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_wallets_insert_own" ON public.user_wallets;
CREATE POLICY "user_wallets_insert_own"
  ON public.user_wallets FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_wallets_update_own" ON public.user_wallets;
CREATE POLICY "user_wallets_update_own"
  ON public.user_wallets FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- teacher_mission_progress
DROP POLICY IF EXISTS "mission_progress_all_own" ON public.teacher_mission_progress;
CREATE POLICY "mission_progress_all_own"
  ON public.teacher_mission_progress FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- teacher_xp_events
DROP POLICY IF EXISTS "xp_events_select_own" ON public.teacher_xp_events;
CREATE POLICY "xp_events_select_own"
  ON public.teacher_xp_events FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "xp_events_insert_own" ON public.teacher_xp_events;
CREATE POLICY "xp_events_insert_own"
  ON public.teacher_xp_events FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

-- user_rewards
DROP POLICY IF EXISTS "user_rewards_all_own" ON public.user_rewards;
CREATE POLICY "user_rewards_all_own"
  ON public.user_rewards FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- user_ai_settings
DROP POLICY IF EXISTS "user_ai_settings_select_own" ON public.user_ai_settings;
CREATE POLICY "user_ai_settings_select_own"
  ON public.user_ai_settings FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_ai_settings_insert_own" ON public.user_ai_settings;
CREATE POLICY "user_ai_settings_insert_own"
  ON public.user_ai_settings FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_ai_settings_update_own" ON public.user_ai_settings;
CREATE POLICY "user_ai_settings_update_own"
  ON public.user_ai_settings FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_ai_settings_delete_own" ON public.user_ai_settings;
CREATE POLICY "user_ai_settings_delete_own"
  ON public.user_ai_settings FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);
