-- Additive migration to store exact sentence boundary timestamps (ms) from MS Edge TTS.

ALTER TABLE public.texts
  ADD COLUMN IF NOT EXISTS audio_timings JSONB;
