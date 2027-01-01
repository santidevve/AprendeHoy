-- ============================================================================
-- Vocaverso (AprendeHoy) — Migración 0009: Crawler de lecturas sugeridas (i+1
-- de Stephen Krashen) y sistema afectivo de valoración (me gustó / no me gustó).
-- Idempotente: segura para ejecutar múltiples veces.
-- ============================================================================

-- 1. Metadatos de sugerencia, temas y valoración afectiva en public.texts
ALTER TABLE public.texts
  ADD COLUMN IF NOT EXISTS is_suggested boolean NOT NULL DEFAULT false;

ALTER TABLE public.texts
  ADD COLUMN IF NOT EXISTS topics text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.texts
  ADD COLUMN IF NOT EXISTS user_rating smallint
    CHECK (user_rating IS NULL OR user_rating IN (-1, 1));

ALTER TABLE public.texts
  ADD COLUMN IF NOT EXISTS rated_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_texts_user_rating
  ON public.texts (user_id, language_id, user_rating)
  WHERE user_rating IS NOT NULL;

-- 2. Tabla de lecturas sugeridas descubiertas por el crawler
CREATE TABLE IF NOT EXISTS public.suggested_readings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  language_id integer NOT NULL REFERENCES public.languages(id) ON DELETE RESTRICT,
  source_url text NOT NULL
    CHECK (char_length(trim(source_url)) BETWEEN 8 AND 2000),
  source_domain text NOT NULL DEFAULT '',
  title text NOT NULL
    CHECK (char_length(trim(title)) BETWEEN 1 AND 300),
  excerpt text NOT NULL DEFAULT '',
  body text NOT NULL
    CHECK (char_length(trim(body)) >= 20),
  estimated_level text NOT NULL DEFAULT 'B1'
    CHECK (estimated_level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  word_count integer NOT NULL DEFAULT 0
    CHECK (word_count >= 0),
  topics text[] NOT NULL DEFAULT '{}',
  keywords text[] NOT NULL DEFAULT '{}',
  krashen_score integer NOT NULL DEFAULT 75
    CHECK (krashen_score BETWEEN 0 AND 100),
  affinity_score integer NOT NULL DEFAULT 55
    CHECK (affinity_score BETWEEN 0 AND 100),
  overall_score integer NOT NULL DEFAULT 67
    CHECK (overall_score BETWEEN 0 AND 100),
  known_word_ratio double precision NOT NULL DEFAULT 0
    CHECK (known_word_ratio >= 0 AND known_word_ratio <= 1),
  krashen_band text NOT NULL DEFAULT 'ideal_i_plus_1'
    CHECK (krashen_band IN ('ideal_i_plus_1', 'comfort', 'stretch', 'too_easy', 'too_hard')),
  reason_es text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'suggested'
    CHECK (status IN ('suggested', 'imported', 'dismissed')),
  user_rating smallint
    CHECK (user_rating IS NULL OR user_rating IN (-1, 1)),
  imported_text_id uuid REFERENCES public.texts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uniq_suggested_readings_user_url UNIQUE (user_id, source_url)
);

CREATE INDEX IF NOT EXISTS idx_suggested_readings_user_lang_status
  ON public.suggested_readings (user_id, language_id, status, overall_score DESC);

CREATE INDEX IF NOT EXISTS idx_suggested_readings_language_id
  ON public.suggested_readings (language_id);

CREATE INDEX IF NOT EXISTS idx_suggested_readings_imported_text_id
  ON public.suggested_readings (imported_text_id);

DROP TRIGGER IF EXISTS trg_suggested_readings_set_updated_at ON public.suggested_readings;
CREATE TRIGGER trg_suggested_readings_set_updated_at
  BEFORE UPDATE ON public.suggested_readings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.suggested_readings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "suggested_readings_select_own" ON public.suggested_readings;
CREATE POLICY "suggested_readings_select_own"
  ON public.suggested_readings FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "suggested_readings_insert_own" ON public.suggested_readings;
CREATE POLICY "suggested_readings_insert_own"
  ON public.suggested_readings FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "suggested_readings_update_own" ON public.suggested_readings;
CREATE POLICY "suggested_readings_update_own"
  ON public.suggested_readings FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "suggested_readings_delete_own" ON public.suggested_readings;
CREATE POLICY "suggested_readings_delete_own"
  ON public.suggested_readings FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);
