-- ============================================================================
-- Vocaverso (AprendeHoy) — Migración 0003: cuotas alineadas, RLS del caché,
-- zona horaria de perfil, palabras únicas por lectura e índices trigram.
-- Idempotente: segura para ejecutar múltiples veces.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ALINEAR TECHOS DUROS DE CUOTA CON DAILY_RATE_LIMITS (src/lib/rateLimit.ts)
--    translation_lookups = 200 | url_imports = 30 | tts_syntheses = 25
--    live_teacher_sessions = 10
--    Antes el RPC clampeaba tts_syntheses a 15 mientras la app anunciaba 25.
-- ----------------------------------------------------------------------------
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
  v_live integer := 0;
BEGIN
  -- 1. Lista blanca estricta de columnas permitidas (techos = app config)
  IF p_column = 'translation_lookups' THEN
    v_hard_ceiling := 200;
  ELSIF p_column = 'url_imports' THEN
    v_hard_ceiling := 30;
  ELSIF p_column = 'tts_syntheses' THEN
    v_hard_ceiling := 25;
  ELSIF p_column = 'live_teacher_sessions' THEN
    v_hard_ceiling := 10;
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

  SELECT translation_lookups, url_imports, tts_syntheses, live_teacher_sessions
  INTO v_translation, v_url, v_tts, v_live
  FROM public.api_usage_logs
  WHERE user_id = p_user_id AND usage_date = v_date
  FOR UPDATE;

  IF p_column = 'translation_lookups' THEN
    v_current := v_translation;
  ELSIF p_column = 'url_imports' THEN
    v_current := v_url;
  ELSIF p_column = 'tts_syntheses' THEN
    v_current := v_tts;
  ELSE
    v_current := v_live;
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
  ELSIF p_column = 'tts_syntheses' THEN
    UPDATE public.api_usage_logs
    SET tts_syntheses = tts_syntheses + 1, updated_at = now()
    WHERE user_id = p_user_id AND usage_date = v_date
    RETURNING tts_syntheses INTO v_new_count;
  ELSE
    UPDATE public.api_usage_logs
    SET live_teacher_sessions = live_teacher_sessions + 1, updated_at = now()
    WHERE user_id = p_user_id AND usage_date = v_date
    RETURNING live_teacher_sessions INTO v_new_count;
  END IF;

  RETURN QUERY SELECT true, v_new_count;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_api_usage(uuid, date, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_api_usage(uuid, date, text, integer) TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. CERRAR ESCRITURA CLIENTE SOBRE vocabulary_terms (caché compartido)
--    La escritura pasa exclusivamente por service_role (createAdminClient en
--    src/lib/data/repository.ts), para impedir el envenenamiento del caché:
--    cualquier usuario autenticado podía reescribir cached_translation y esa
--    traducción la veían todos.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "vocabulary_terms_insert_authenticated" ON public.vocabulary_terms;
DROP POLICY IF EXISTS "vocabulary_terms_update_authenticated" ON public.vocabulary_terms;

-- ----------------------------------------------------------------------------
-- 3. ZONA HORARIA POR PERFIL (día de estudio local, no UTC)
--    El "día de estudio" se calculaba con UTC: con UTC-4 el día cambia a las
--    20:00 y la racha se rompe de madrugada. Ahora cada perfil define su tz.
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'America/Caracas'
  CHECK (char_length(timezone) BETWEEN 3 AND 64);

-- ----------------------------------------------------------------------------
-- 4. TÉRMINOS NORMALIZADOS POR LECTURA (text_terms)
--    Permite calcular palabras únicas y % conocido sin tokenizar body en cada
--    visita a /texts, y habilita búsqueda full-text ligera por término.
--    Las lecturas previas se rellenan de forma diferida desde la app.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.text_terms (
  text_id uuid NOT NULL REFERENCES public.texts(id) ON DELETE CASCADE,
  normalized_term text NOT NULL
    CHECK (char_length(normalized_term) BETWEEN 1 AND 200),
  PRIMARY KEY (text_id, normalized_term)
);

CREATE INDEX IF NOT EXISTS idx_text_terms_term
  ON public.text_terms (normalized_term);

ALTER TABLE public.text_terms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "text_terms_select_own" ON public.text_terms;
CREATE POLICY "text_terms_select_own"
  ON public.text_terms FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.texts t
      WHERE t.id = text_id AND t.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "text_terms_insert_own" ON public.text_terms;
CREATE POLICY "text_terms_insert_own"
  ON public.text_terms FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.texts t
      WHERE t.id = text_id AND t.user_id = auth.uid()
    )
  );
-- Sin políticas UPDATE/DELETE: la limpieza depende del ON DELETE CASCADE de
-- texts y las escrituras de rutina usan el cliente del usuario (INSERT).

-- ----------------------------------------------------------------------------
-- 5. ÍNDICES TRIGRAM PARA BÚSQUEDA (title y body con ILIKE '%q%')
-- ----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_texts_title_trgm
  ON public.texts USING gin (title gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_texts_body_trgm
  ON public.texts USING gin (body gin_trgm_ops);
