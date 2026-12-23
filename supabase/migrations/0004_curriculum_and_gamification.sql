-- Additive migration for Teacher Virtual curriculum roadmap, Vocas wallet,
-- mission completion progress, and weekly/all-time XP leaderboard.

CREATE TABLE IF NOT EXISTS public.user_wallets (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  coins INTEGER NOT NULL DEFAULT 0 CHECK (coins >= 0),
  xp_total INTEGER NOT NULL DEFAULT 0 CHECK (xp_total >= 0),
  streak_freezes INTEGER NOT NULL DEFAULT 0 CHECK (streak_freezes >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.teacher_mission_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mission_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('in_progress', 'completed')),
  best_score INTEGER NOT NULL DEFAULT 0 CHECK (best_score >= 0 AND best_score <= 100),
  best_stars INTEGER NOT NULL DEFAULT 0 CHECK (best_stars >= 0 AND best_stars <= 3),
  attempts INTEGER NOT NULL DEFAULT 1 CHECK (attempts >= 1),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, mission_id)
);

CREATE TABLE IF NOT EXISTS public.teacher_xp_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mission_id TEXT,
  xp INTEGER NOT NULL DEFAULT 0,
  coins_delta INTEGER NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reward_id TEXT NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_teacher_mission_progress_user
  ON public.teacher_mission_progress (user_id);

CREATE INDEX IF NOT EXISTS idx_teacher_xp_events_user_created
  ON public.teacher_xp_events (user_id, created_at DESC);

ALTER TABLE public.user_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_mission_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_xp_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_rewards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_wallets_select_own" ON public.user_wallets;
CREATE POLICY "user_wallets_select_own" ON public.user_wallets
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_wallets_insert_own" ON public.user_wallets;
CREATE POLICY "user_wallets_insert_own" ON public.user_wallets
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_wallets_update_own" ON public.user_wallets;
CREATE POLICY "user_wallets_update_own" ON public.user_wallets
  FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "mission_progress_all_own" ON public.teacher_mission_progress;
CREATE POLICY "mission_progress_all_own" ON public.teacher_mission_progress
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "xp_events_select_own" ON public.teacher_xp_events;
CREATE POLICY "xp_events_select_own" ON public.teacher_xp_events
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "xp_events_insert_own" ON public.teacher_xp_events;
CREATE POLICY "xp_events_insert_own" ON public.teacher_xp_events
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_rewards_all_own" ON public.user_rewards;
CREATE POLICY "user_rewards_all_own" ON public.user_rewards
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
