-- ============================================================================
-- Vocaverso (AprendeHoy) — Migración 0007: elevar cuota diaria de sesiones
-- del Teacher Virtual (live_teacher_sessions) de 10 a 50.
-- Idempotente: segura para ejecutar múltiples veces.
-- ============================================================================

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
  -- 1. Lista blanca estricta de columnas permitidas (techos = DAILY_RATE_LIMITS)
  IF p_column = 'translation_lookups' THEN
    v_hard_ceiling := 200;
  ELSIF p_column = 'url_imports' THEN
    v_hard_ceiling := 30;
  ELSIF p_column = 'tts_syntheses' THEN
    v_hard_ceiling := 25;
  ELSIF p_column = 'live_teacher_sessions' THEN
    v_hard_ceiling := 50;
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
