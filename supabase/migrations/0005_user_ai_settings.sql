-- Additive migration for per-user BYOK AI API keys (Google AI Studio or OpenAI-compatible).
-- Keys are encrypted server-side with AES-256-GCM before storage.

CREATE TABLE IF NOT EXISTS public.user_ai_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'gemini' CHECK (provider IN ('gemini', 'openai_compatible')),
  encrypted_api_key TEXT NOT NULL,
  key_last4 TEXT NOT NULL,
  base_url TEXT,
  model TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_ai_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_ai_settings_select_own" ON public.user_ai_settings;
CREATE POLICY "user_ai_settings_select_own" ON public.user_ai_settings
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_ai_settings_insert_own" ON public.user_ai_settings;
CREATE POLICY "user_ai_settings_insert_own" ON public.user_ai_settings
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_ai_settings_update_own" ON public.user_ai_settings;
CREATE POLICY "user_ai_settings_update_own" ON public.user_ai_settings
  FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_ai_settings_delete_own" ON public.user_ai_settings;
CREATE POLICY "user_ai_settings_delete_own" ON public.user_ai_settings
  FOR DELETE USING (auth.uid() = user_id);
