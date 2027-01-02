-- 0010: Per-language reading recommendation level range (A1–C2 or automatic Krashen i+1)

ALTER TABLE public.user_languages
  ADD COLUMN IF NOT EXISTS reading_level_min TEXT
    CHECK (reading_level_min IS NULL OR reading_level_min IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  ADD COLUMN IF NOT EXISTS reading_level_max TEXT
    CHECK (reading_level_max IS NULL OR reading_level_max IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_user_languages_reading_range'
      AND conrelid = 'public.user_languages'::regclass
  ) THEN
    ALTER TABLE public.user_languages
      ADD CONSTRAINT chk_user_languages_reading_range CHECK (
        (reading_level_min IS NULL AND reading_level_max IS NULL)
        OR (
          reading_level_min IS NOT NULL
          AND reading_level_max IS NOT NULL
          AND array_position(ARRAY['A1','A2','B1','B2','C1','C2'], reading_level_min)
              <= array_position(ARRAY['A1','A2','B1','B2','C1','C2'], reading_level_max)
        )
      );
  END IF;
END $$;
