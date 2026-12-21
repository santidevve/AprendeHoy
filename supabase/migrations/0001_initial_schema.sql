-- ============================================================================
-- Vocaverso (AprendeHoy) — Migración Inicial de Base de Datos, RLS y Storage
-- Archivo: supabase/migrations/0001_initial_schema.sql
-- Idempotente: segura para ejecutar múltiples veces sobre PostgreSQL / Supabase.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. FUNCIÓN UTILITARIA: set_updated_at()
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. TABLAS PRINCIPALES (9 TABLAS)
-- ----------------------------------------------------------------------------

-- 2.1 profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  native_language_code text NOT NULL DEFAULT 'es'
    CHECK (char_length(native_language_code) BETWEEN 2 AND 10),
  preferred_tts_voice text NOT NULL DEFAULT 'en-US-AriaNeural'
    CHECK (char_length(preferred_tts_voice) BETWEEN 3 AND 100),
  theme text NOT NULL DEFAULT 'light'
    CHECK (theme IN ('light', 'dark')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.2 languages (catálogo compartido de idiomas soportados)
CREATE TABLE IF NOT EXISTS public.languages (
  id serial PRIMARY KEY,
  code text NOT NULL UNIQUE
    CHECK (char_length(code) BETWEEN 2 AND 10),
  name text NOT NULL,
  native_name text NOT NULL,
  is_rtl boolean NOT NULL DEFAULT false,
  default_tts_voice text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.3 user_languages (idiomas estudiados por usuario, exactamente 1 activo)
CREATE TABLE IF NOT EXISTS public.user_languages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  language_id integer NOT NULL REFERENCES public.languages(id) ON DELETE RESTRICT,
  level text NOT NULL DEFAULT 'B1'
    CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  daily_goal_minutes integer NOT NULL DEFAULT 20
    CHECK (daily_goal_minutes BETWEEN 5 AND 240),
  streak_days integer NOT NULL DEFAULT 0
    CHECK (streak_days >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uniq_user_languages_user_lang UNIQUE (user_id, language_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_user_active_language
  ON public.user_languages (user_id)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_user_languages_user_id
  ON public.user_languages (user_id);

-- 2.4 texts (biblioteca de lecturas: url | file | manual — SIN IA)
CREATE TABLE IF NOT EXISTS public.texts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  language_id integer NOT NULL REFERENCES public.languages(id) ON DELETE RESTRICT,
  title text NOT NULL
    CHECK (char_length(trim(title)) BETWEEN 1 AND 300),
  body text NOT NULL
    CHECK (char_length(trim(body)) >= 1),
  level text NOT NULL DEFAULT 'B1'
    CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  source text NOT NULL
    CHECK (source IN ('url', 'file', 'manual')),
  source_url text,
  word_count integer NOT NULL DEFAULT 0
    CHECK (word_count >= 0),
  audio_path text,
  audio_status text NOT NULL DEFAULT 'none'
    CHECK (audio_status IN ('none', 'generating', 'ready', 'failed')),
  audio_duration_seconds integer
    CHECK (audio_duration_seconds IS NULL OR audio_duration_seconds >= 0),
  last_read_progress integer NOT NULL DEFAULT 0
    CHECK (last_read_progress BETWEEN 0 AND 100),
  last_read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_texts_user_lang_recent
  ON public.texts (user_id, language_id, last_read_at DESC NULLS LAST, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_texts_user_created
  ON public.texts (user_id, created_at DESC);

-- 2.5 vocabulary_terms (caché compartida de traducciones / diccionario gratuito)
CREATE TABLE IF NOT EXISTS public.vocabulary_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  language_id integer NOT NULL REFERENCES public.languages(id) ON DELETE RESTRICT,
  normalized_term text NOT NULL
    CHECK (char_length(trim(normalized_term)) BETWEEN 1 AND 200),
  display_term text NOT NULL
    CHECK (char_length(trim(display_term)) BETWEEN 1 AND 200),
  target_lang_code text NOT NULL
    CHECK (char_length(target_lang_code) BETWEEN 2 AND 10),
  phonetic text,
  part_of_speech text,
  cached_translation text NOT NULL DEFAULT '',
  cached_explanation text,
  cached_example text,
  source text NOT NULL DEFAULT 'mymemory'
    CHECK (source IN ('mymemory', 'freedict', 'manual')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uniq_vocab_term_lookup UNIQUE (language_id, normalized_term, target_lang_code)
);

-- 2.6 user_vocabulary (estado de dominio, notas manuales y campos SM-2 por usuario)
CREATE TABLE IF NOT EXISTS public.user_vocabulary (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  vocabulary_term_id uuid NOT NULL REFERENCES public.vocabulary_terms(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'learning', 'known')),
  custom_note text
    CHECK (custom_note IS NULL OR char_length(custom_note) <= 1000),
  ease_factor double precision NOT NULL DEFAULT 2.5
    CHECK (ease_factor >= 1.3),
  interval_days integer NOT NULL DEFAULT 0
    CHECK (interval_days >= 0),
  repetitions integer NOT NULL DEFAULT 0
    CHECK (repetitions >= 0),
  next_review_at timestamptz NOT NULL DEFAULT now(),
  learned_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uniq_user_vocabulary_user_term UNIQUE (user_id, vocabulary_term_id)
);

CREATE INDEX IF NOT EXISTS idx_user_vocab_due
  ON public.user_vocabulary (user_id, status, next_review_at ASC);

CREATE INDEX IF NOT EXISTS idx_user_vocab_user_updated
  ON public.user_vocabulary (user_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_vocab_learned_at
  ON public.user_vocabulary (user_id, learned_at)
  WHERE status = 'known';

-- 2.7 daily_study_logs (métricas diarias para /dashboard y racha)
CREATE TABLE IF NOT EXISTS public.daily_study_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  language_id integer NOT NULL REFERENCES public.languages(id) ON DELETE RESTRICT,
  studied_on date NOT NULL DEFAULT CURRENT_DATE,
  reading_seconds integer NOT NULL DEFAULT 0
    CHECK (reading_seconds >= 0),
  review_seconds integer NOT NULL DEFAULT 0
    CHECK (review_seconds >= 0),
  words_marked_known integer NOT NULL DEFAULT 0
    CHECK (words_marked_known >= 0),
  words_marked_learning integer NOT NULL DEFAULT 0
    CHECK (words_marked_learning >= 0),
  reviews_completed integer NOT NULL DEFAULT 0
    CHECK (reviews_completed >= 0),
  reviews_correct integer NOT NULL DEFAULT 0
    CHECK (reviews_correct >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uniq_daily_study_logs_user_lang_date UNIQUE (user_id, language_id, studied_on)
);

CREATE INDEX IF NOT EXISTS idx_daily_study_logs_user_date
  ON public.daily_study_logs (user_id, language_id, studied_on DESC);

-- 2.8 review_logs (registro inmutable de repasos SRS para tasa de retención)
CREATE TABLE IF NOT EXISTS public.review_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_vocabulary_id uuid NOT NULL REFERENCES public.user_vocabulary(id) ON DELETE CASCADE,
  quality smallint NOT NULL
    CHECK (quality BETWEEN 1 AND 4),
  previous_interval_days integer NOT NULL
    CHECK (previous_interval_days >= 0),
  new_interval_days integer NOT NULL
    CHECK (new_interval_days >= 0),
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_review_logs_user_date
  ON public.review_logs (user_id, reviewed_at DESC);

CREATE INDEX IF NOT EXISTS idx_review_logs_vocab
  ON public.review_logs (user_vocabulary_id, reviewed_at DESC);

-- 2.9 api_usage_logs (cuotas diarias anti-abuso — solo lectura para el usuario)
CREATE TABLE IF NOT EXISTS public.api_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  usage_date date NOT NULL DEFAULT CURRENT_DATE,
  translation_lookups integer NOT NULL DEFAULT 0
    CHECK (translation_lookups >= 0),
  url_imports integer NOT NULL DEFAULT 0
    CHECK (url_imports >= 0),
  tts_syntheses integer NOT NULL DEFAULT 0
    CHECK (tts_syntheses >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uniq_api_usage_logs_user_date UNIQUE (user_id, usage_date)
);

CREATE INDEX IF NOT EXISTS idx_api_usage_logs_user_date
  ON public.api_usage_logs (user_id, usage_date DESC);

-- ----------------------------------------------------------------------------
-- 3. SEED INICIAL DE IDIOMAS (8 IDIOMAS EXACTOS)
-- ----------------------------------------------------------------------------
INSERT INTO public.languages (code, name, native_name, is_rtl, default_tts_voice)
VALUES
  ('en', 'Inglés',    'English',   false, 'en-US-AriaNeural'),
  ('fr', 'Francés',   'Français',  false, 'fr-FR-YvetteNeural'),
  ('de', 'Alemán',    'Deutsch',   false, 'de-DE-KatjaNeural'),
  ('it', 'Italiano',  'Italiano',  false, 'it-IT-IsabellaNeural'),
  ('pt', 'Portugués', 'Português', false, 'pt-BR-FranciscaNeural'),
  ('ja', 'Japonés',   '日本語',     false, 'ja-JP-NanamiNeural'),
  ('ar', 'Árabe',     'العربية',    true,  'ar-SA-ZariyahNeural'),
  ('es', 'Español',   'Español',   false, 'es-ES-ElviraNeural')
ON CONFLICT (code) DO UPDATE
SET
  name              = EXCLUDED.name,
  native_name       = EXCLUDED.native_name,
  is_rtl            = EXCLUDED.is_rtl,
  default_tts_voice = EXCLUDED.default_tts_voice;

-- ----------------------------------------------------------------------------
-- 4. TRIGGERS DE updated_at EN TODAS LAS TABLAS MUTABLES
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_profiles_set_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_user_languages_set_updated_at ON public.user_languages;
CREATE TRIGGER trg_user_languages_set_updated_at
  BEFORE UPDATE ON public.user_languages
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_texts_set_updated_at ON public.texts;
CREATE TRIGGER trg_texts_set_updated_at
  BEFORE UPDATE ON public.texts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_vocabulary_terms_set_updated_at ON public.vocabulary_terms;
CREATE TRIGGER trg_vocabulary_terms_set_updated_at
  BEFORE UPDATE ON public.vocabulary_terms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_user_vocabulary_set_updated_at ON public.user_vocabulary;
CREATE TRIGGER trg_user_vocabulary_set_updated_at
  BEFORE UPDATE ON public.user_vocabulary
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_daily_study_logs_set_updated_at ON public.daily_study_logs;
CREATE TRIGGER trg_daily_study_logs_set_updated_at
  BEFORE UPDATE ON public.daily_study_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_api_usage_logs_set_updated_at ON public.api_usage_logs;
CREATE TRIGGER trg_api_usage_logs_set_updated_at
  BEFORE UPDATE ON public.api_usage_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. TRIGGER DE REGISTRO AUTOMÁTICO: handle_new_user() ON auth.users
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_default_lang_id integer;
  v_display_name text;
  v_has_active boolean;
BEGIN
  v_display_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'name'), ''),
    split_part(COALESCE(NEW.email, 'Estudiante'), '@', 1)
  );

  INSERT INTO public.profiles (id, name, native_language_code, preferred_tts_voice, theme)
  VALUES (NEW.id, v_display_name, 'es', 'en-US-AriaNeural', 'light')
  ON CONFLICT (id) DO NOTHING;

  SELECT id INTO v_default_lang_id
  FROM public.languages
  WHERE code = 'en'
  LIMIT 1;

  IF v_default_lang_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.user_languages
      WHERE user_id = NEW.id AND is_active = true
    ) INTO v_has_active;

    INSERT INTO public.user_languages (
      user_id,
      language_id,
      level,
      daily_goal_minutes,
      streak_days,
      is_active
    )
    VALUES (
      NEW.id,
      v_default_lang_id,
      'B1',
      20,
      0,
      NOT v_has_active
    )
    ON CONFLICT (user_id, language_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 6. RPCs ATÓMICOS SECURITY DEFINER (ANTI-RACE-CONDITION Y ANTI-SQL-INJECTION)
-- ----------------------------------------------------------------------------

-- 6.1 increment_api_usage: consumo atómico de cuota diaria
--     - Valida p_column contra lista blanca estricta (sin SQL dinámico)
--     - Serializa por fila con FOR UPDATE para evitar race conditions
--     - Si es llamado con rol authenticated, fuerza p_user_id = auth.uid() y tope duro
CREATE OR REPLACE FUNCTION public.increment_api_usage(
  p_user_id uuid,
  p_usage_date date,
  p_column text,
  p_limit integer
)
RETURNS TABLE (
  allowed boolean,
  current_count integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_date date := COALESCE(p_usage_date, CURRENT_DATE);
  v_hard_ceiling integer;
  v_effective_limit integer;
  v_current integer := 0;
  v_new_count integer := 0;
  v_translation integer := 0;
  v_url integer := 0;
  v_tts integer := 0;
BEGIN
  -- 1. Lista blanca estricta de columnas permitidas
  IF p_column = 'translation_lookups' THEN
    v_hard_ceiling := 200;
  ELSIF p_column = 'url_imports' THEN
    v_hard_ceiling := 30;
  ELSIF p_column = 'tts_syntheses' THEN
    v_hard_ceiling := 15;
  ELSE
    RAISE EXCEPTION 'Invalid api_usage_logs column: %', p_column
      USING ERRCODE = '22023';
  END IF;

  -- 2. Verificación de identidad del llamador
  IF auth.role() <> 'service_role' THEN
    IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'Forbidden: cannot mutate another user api_usage_logs'
        USING ERRCODE = '42501';
    END IF;
    v_effective_limit := LEAST(GREATEST(COALESCE(p_limit, 0), 0), v_hard_ceiling);
  ELSE
    v_effective_limit := GREATEST(COALESCE(p_limit, 0), 0);
  END IF;

  -- 3. Asegurar fila existente e inmovilizarla con FOR UPDATE
  INSERT INTO public.api_usage_logs (user_id, usage_date)
  VALUES (p_user_id, v_date)
  ON CONFLICT (user_id, usage_date) DO NOTHING;

  SELECT translation_lookups, url_imports, tts_syntheses
  INTO v_translation, v_url, v_tts
  FROM public.api_usage_logs
  WHERE user_id = p_user_id AND usage_date = v_date
  FOR UPDATE;

  IF p_column = 'translation_lookups' THEN
    v_current := v_translation;
  ELSIF p_column = 'url_imports' THEN
    v_current := v_url;
  ELSE
    v_current := v_tts;
  END IF;

  -- 4. Evaluar cuota y actualizar con ramas estáticas (cero SQL dinámico)
  IF v_current >= v_effective_limit THEN
    RETURN QUERY SELECT false, v_current;
    RETURN;
  END IF;

  IF p_column = 'translation_lookups' THEN
    UPDATE public.api_usage_logs
    SET translation_lookups = translation_lookups + 1, updated_at = now()
    WHERE user_id = p_user_id AND usage_date = v_date
    RETURNING translation_lookups INTO v_new_count;
  ELSIF p_column = 'url_imports' THEN
    UPDATE public.api_usage_logs
    SET url_imports = url_imports + 1, updated_at = now()
    WHERE user_id = p_user_id AND usage_date = v_date
    RETURNING url_imports INTO v_new_count;
  ELSE
    UPDATE public.api_usage_logs
    SET tts_syntheses = tts_syntheses + 1, updated_at = now()
    WHERE user_id = p_user_id AND usage_date = v_date
    RETURNING tts_syntheses INTO v_new_count;
  END IF;

  RETURN QUERY SELECT true, v_new_count;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_api_usage(uuid, date, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_api_usage(uuid, date, text, integer) TO authenticated, service_role;

-- 6.2 increment_daily_study_log: suma atómica de métricas diarias de estudio
CREATE OR REPLACE FUNCTION public.increment_daily_study_log(
  p_user_id uuid,
  p_language_id integer,
  p_studied_on date DEFAULT CURRENT_DATE,
  p_reading_seconds integer DEFAULT 0,
  p_review_seconds integer DEFAULT 0,
  p_words_marked_known integer DEFAULT 0,
  p_words_marked_learning integer DEFAULT 0,
  p_reviews_completed integer DEFAULT 0,
  p_reviews_correct integer DEFAULT 0
)
RETURNS public.daily_study_logs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_date date := COALESCE(p_studied_on, CURRENT_DATE);
  v_reading integer := GREATEST(0, COALESCE(p_reading_seconds, 0));
  v_review integer := GREATEST(0, COALESCE(p_review_seconds, 0));
  v_known integer := GREATEST(0, COALESCE(p_words_marked_known, 0));
  v_learning integer := GREATEST(0, COALESCE(p_words_marked_learning, 0));
  v_completed integer := GREATEST(0, COALESCE(p_reviews_completed, 0));
  v_correct integer := GREATEST(0, COALESCE(p_reviews_correct, 0));
  v_row public.daily_study_logs;
BEGIN
  IF auth.role() <> 'service_role' THEN
    IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'Forbidden: cannot mutate another user daily_study_logs'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO public.daily_study_logs (
    user_id,
    language_id,
    studied_on,
    reading_seconds,
    review_seconds,
    words_marked_known,
    words_marked_learning,
    reviews_completed,
    reviews_correct
  )
  VALUES (
    p_user_id,
    p_language_id,
    v_date,
    v_reading,
    v_review,
    v_known,
    v_learning,
    v_completed,
    v_correct
  )
  ON CONFLICT (user_id, language_id, studied_on) DO UPDATE
  SET
    reading_seconds       = public.daily_study_logs.reading_seconds + EXCLUDED.reading_seconds,
    review_seconds        = public.daily_study_logs.review_seconds + EXCLUDED.review_seconds,
    words_marked_known    = public.daily_study_logs.words_marked_known + EXCLUDED.words_marked_known,
    words_marked_learning = public.daily_study_logs.words_marked_learning + EXCLUDED.words_marked_learning,
    reviews_completed     = public.daily_study_logs.reviews_completed + EXCLUDED.reviews_completed,
    reviews_correct       = public.daily_study_logs.reviews_correct + EXCLUDED.reviews_correct,
    updated_at            = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_daily_study_log(uuid, integer, date, integer, integer, integer, integer, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_daily_study_log(uuid, integer, date, integer, integer, integer, integer, integer, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY (RLS) EN TODAS LAS 9 TABLAS
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.languages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_languages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.texts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vocabulary_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_vocabulary ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_study_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_usage_logs ENABLE ROW LEVEL SECURITY;

-- 7.1 profiles (DELETE denegado; cascade desde auth.users)
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles FOR SELECT TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 7.2 languages (lectura pública/autenticada; mutaciones denegadas)
DROP POLICY IF EXISTS "languages_select_all" ON public.languages;
CREATE POLICY "languages_select_all"
  ON public.languages FOR SELECT TO anon, authenticated
  USING (true);

-- 7.3 user_languages
DROP POLICY IF EXISTS "user_languages_select_own" ON public.user_languages;
CREATE POLICY "user_languages_select_own"
  ON public.user_languages FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_languages_insert_own" ON public.user_languages;
CREATE POLICY "user_languages_insert_own"
  ON public.user_languages FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_languages_update_own" ON public.user_languages;
CREATE POLICY "user_languages_update_own"
  ON public.user_languages FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_languages_delete_own" ON public.user_languages;
CREATE POLICY "user_languages_delete_own"
  ON public.user_languages FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 7.4 texts
DROP POLICY IF EXISTS "texts_select_own" ON public.texts;
CREATE POLICY "texts_select_own"
  ON public.texts FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "texts_insert_own" ON public.texts;
CREATE POLICY "texts_insert_own"
  ON public.texts FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "texts_update_own" ON public.texts;
CREATE POLICY "texts_update_own"
  ON public.texts FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "texts_delete_own" ON public.texts;
CREATE POLICY "texts_delete_own"
  ON public.texts FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 7.5 vocabulary_terms (caché compartida; DELETE denegado)
DROP POLICY IF EXISTS "vocabulary_terms_select_authenticated" ON public.vocabulary_terms;
CREATE POLICY "vocabulary_terms_select_authenticated"
  ON public.vocabulary_terms FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "vocabulary_terms_insert_authenticated" ON public.vocabulary_terms;
CREATE POLICY "vocabulary_terms_insert_authenticated"
  ON public.vocabulary_terms FOR INSERT TO authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "vocabulary_terms_update_authenticated" ON public.vocabulary_terms;
CREATE POLICY "vocabulary_terms_update_authenticated"
  ON public.vocabulary_terms FOR UPDATE TO authenticated
  USING (true)
  WITH CHECK (true);

-- 7.6 user_vocabulary
DROP POLICY IF EXISTS "user_vocabulary_select_own" ON public.user_vocabulary;
CREATE POLICY "user_vocabulary_select_own"
  ON public.user_vocabulary FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_vocabulary_insert_own" ON public.user_vocabulary;
CREATE POLICY "user_vocabulary_insert_own"
  ON public.user_vocabulary FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_vocabulary_update_own" ON public.user_vocabulary;
CREATE POLICY "user_vocabulary_update_own"
  ON public.user_vocabulary FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_vocabulary_delete_own" ON public.user_vocabulary;
CREATE POLICY "user_vocabulary_delete_own"
  ON public.user_vocabulary FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 7.7 daily_study_logs
DROP POLICY IF EXISTS "daily_study_logs_select_own" ON public.daily_study_logs;
CREATE POLICY "daily_study_logs_select_own"
  ON public.daily_study_logs FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "daily_study_logs_insert_own" ON public.daily_study_logs;
CREATE POLICY "daily_study_logs_insert_own"
  ON public.daily_study_logs FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "daily_study_logs_update_own" ON public.daily_study_logs;
CREATE POLICY "daily_study_logs_update_own"
  ON public.daily_study_logs FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "daily_study_logs_delete_own" ON public.daily_study_logs;
CREATE POLICY "daily_study_logs_delete_own"
  ON public.daily_study_logs FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 7.8 review_logs (UPDATE denegado: auditoría inmutable de repasos)
DROP POLICY IF EXISTS "review_logs_select_own" ON public.review_logs;
CREATE POLICY "review_logs_select_own"
  ON public.review_logs FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "review_logs_insert_own" ON public.review_logs;
CREATE POLICY "review_logs_insert_own"
  ON public.review_logs FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "review_logs_delete_own" ON public.review_logs;
CREATE POLICY "review_logs_delete_own"
  ON public.review_logs FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 7.9 api_usage_logs (SOLO LECTURA para el usuario; escrituras exclusivamente
--     vía service_role o RPC public.increment_api_usage para impedir manipulación)
DROP POLICY IF EXISTS "api_usage_logs_select_own" ON public.api_usage_logs;
CREATE POLICY "api_usage_logs_select_own"
  ON public.api_usage_logs FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 8. SUPABASE STORAGE: BUCKET PRIVADO tts-audio Y 4 POLÍTICAS RLS
--    Ruta por objeto: tts-audio/{userId}/{textId}.mp3
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('tts-audio', 'tts-audio', false, 15728640, ARRAY['audio/mpeg'])
ON CONFLICT (id) DO UPDATE
SET
  public             = EXCLUDED.public,
  file_size_limit    = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Users can read own tts audio" ON storage.objects;
CREATE POLICY "Users can read own tts audio"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'tts-audio'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can upload own tts audio" ON storage.objects;
CREATE POLICY "Users can upload own tts audio"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'tts-audio'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can update own tts audio" ON storage.objects;
CREATE POLICY "Users can update own tts audio"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'tts-audio'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'tts-audio'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users can delete own tts audio" ON storage.objects;
CREATE POLICY "Users can delete own tts audio"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'tts-audio'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
