/* Data access helper for Teacher curriculum progress, Vocas wallet,
   rewards, and leaderboard. Supports both Demo Mode and Supabase (with
   graceful degradation when migration 0004 has not been applied yet). */

import { isSupabaseConfigured } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import {
  CURRICULUM_UNITS,
  REWARD_CATALOG,
  getCurriculumUnitById,
  type CurriculumMission,
} from '@/lib/teacherCurriculum';

export interface WalletSnapshot {
  coins: number;
  xpTotal: number;
  streakFreezes: number;
  persisted: boolean;
}

export interface MissionProgressSnapshot {
  missionId: string;
  status: 'in_progress' | 'completed';
  bestScore: number;
  bestStars: number;
  attempts: number;
  completedAt: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  displayName: string;
  xp: number;
  isCurrentUser: boolean;
}

interface DemoGamificationUser {
  coins: number;
  xpTotal: number;
  streakFreezes: number;
  progress: Map<string, MissionProgressSnapshot>;
  weeklyXp: number;
  claimedRewards: string[];
}

declare global {
  var __vocaversoGamificationDemo: Map<string, DemoGamificationUser> | undefined;
}

function getDemoMap(): Map<string, DemoGamificationUser> {
  if (!globalThis.__vocaversoGamificationDemo) {
    globalThis.__vocaversoGamificationDemo = new Map();
  }
  return globalThis.__vocaversoGamificationDemo;
}

function getOrCreateDemoUser(userId: string): DemoGamificationUser {
  const map = getDemoMap();
  let entry = map.get(userId);
  if (!entry) {
    entry = {
      coins: 60, // Friendly starter balance so users can test Vocas flow immediately
      xpTotal: 0,
      streakFreezes: 0,
      progress: new Map(),
      weeklyXp: 0,
      claimedRewards: [],
    };
    map.set(userId, entry);
  }
  return entry;
}

export async function getCurriculumState(userId: string): Promise<{
  wallet: WalletSnapshot;
  progress: MissionProgressSnapshot[];
  unlockedUnitBadges: string[];
  migrationPending: boolean;
}> {
  if (!isSupabaseConfigured()) {
    const demo = getOrCreateDemoUser(userId);
    const progress = Array.from(demo.progress.values());
    const completedIds = new Set(
      progress.filter((p) => p.status === 'completed').map((p) => p.missionId)
    );
    const unlockedUnitBadges = CURRICULUM_UNITS.filter((u) =>
      u.missions.every((m) => completedIds.has(m.id))
    ).map((u) => u.id);

    return {
      wallet: {
        coins: demo.coins,
        xpTotal: demo.xpTotal,
        streakFreezes: demo.streakFreezes,
        persisted: true,
      },
      progress,
      unlockedUnitBadges,
      migrationPending: false,
    };
  }

  const supabase = await createClient();
  const [walletRes, progressRes] = await Promise.all([
    supabase
      .from('user_wallets')
      .select('coins, xp_total, streak_freezes')
      .eq('user_id', userId)
      .maybeSingle(),
    supabase
      .from('teacher_mission_progress')
      .select('mission_id, status, best_score, best_stars, attempts, completed_at')
      .eq('user_id', userId),
  ]);

  if (walletRes.error || progressRes.error) {
    return {
      wallet: { coins: 0, xpTotal: 0, streakFreezes: 0, persisted: false },
      progress: [],
      unlockedUnitBadges: [],
      migrationPending: true,
    };
  }

  const walletRow = walletRes.data as {
    coins: number;
    xp_total: number;
    streak_freezes: number;
  } | null;

  const progressRows = (progressRes.data ?? []) as Array<{
    mission_id: string;
    status: 'in_progress' | 'completed';
    best_score: number;
    best_stars: number;
    attempts: number;
    completed_at: string | null;
  }>;

  const progress: MissionProgressSnapshot[] = progressRows.map((row) => ({
    missionId: row.mission_id,
    status: row.status,
    bestScore: row.best_score,
    bestStars: row.best_stars,
    attempts: row.attempts,
    completedAt: row.completed_at,
  }));

  const completedIds = new Set(
    progress.filter((p) => p.status === 'completed').map((p) => p.missionId)
  );
  const unlockedUnitBadges = CURRICULUM_UNITS.filter((u) =>
    u.missions.every((m) => completedIds.has(m.id))
  ).map((u) => u.id);

  return {
    wallet: {
      coins: walletRow?.coins ?? 0,
      xpTotal: walletRow?.xp_total ?? 0,
      streakFreezes: walletRow?.streak_freezes ?? 0,
      persisted: true,
    },
    progress,
    unlockedUnitBadges,
    migrationPending: false,
  };
}

export async function recordMissionEvaluation(input: {
  userId: string;
  mission: CurriculumMission;
  completed: boolean;
  score: number;
  stars: number;
  coinsAwarded: number;
  xpAwarded: number;
}): Promise<{
  wallet: WalletSnapshot;
  unitBadgeEarned: string | null;
  bonusCoins: number;
  persisted: boolean;
}> {
  const { userId, mission, completed, score, stars, coinsAwarded, xpAwarded } = input;
  const nowIso = new Date().toISOString();

  if (!isSupabaseConfigured()) {
    const demo = getOrCreateDemoUser(userId);
    const prev = demo.progress.get(mission.id);
    const wasUnitDoneBefore = (() => {
      const unit = getCurriculumUnitById(mission.unitId);
      if (!unit) return false;
      return unit.missions.every((m) => demo.progress.get(m.id)?.status === 'completed');
    })();

    demo.progress.set(mission.id, {
      missionId: mission.id,
      status: completed || prev?.status === 'completed' ? 'completed' : 'in_progress',
      bestScore: Math.max(prev?.bestScore ?? 0, score),
      bestStars: Math.max(prev?.bestStars ?? 0, stars),
      attempts: (prev?.attempts ?? 0) + 1,
      completedAt:
        completed && !prev?.completedAt ? nowIso : (prev?.completedAt ?? null),
    });

    let unitBadgeEarned: string | null = null;
    let bonusCoins = 0;
    const unit = getCurriculumUnitById(mission.unitId);
    if (unit && !wasUnitDoneBefore && completed) {
      const nowUnitDone = unit.missions.every(
        (m) => demo.progress.get(m.id)?.status === 'completed'
      );
      if (nowUnitDone) {
        unitBadgeEarned = unit.badgeTitle;
        bonusCoins = unit.badgeRewardCoins;
      }
    }

    demo.coins += coinsAwarded + bonusCoins;
    demo.xpTotal += xpAwarded;
    demo.weeklyXp += xpAwarded;

    return {
      wallet: {
        coins: demo.coins,
        xpTotal: demo.xpTotal,
        streakFreezes: demo.streakFreezes,
        persisted: true,
      },
      unitBadgeEarned,
      bonusCoins,
      persisted: true,
    };
  }

  const supabase = await createClient();
  const prevRes = await supabase
    .from('teacher_mission_progress')
    .select('status, best_score, best_stars, attempts, completed_at')
    .eq('user_id', userId)
    .eq('mission_id', mission.id)
    .maybeSingle();

  if (prevRes.error) {
    return {
      wallet: { coins: 0, xpTotal: 0, streakFreezes: 0, persisted: false },
      unitBadgeEarned: null,
      bonusCoins: 0,
      persisted: false,
    };
  }

  const prev = prevRes.data as {
    status: 'in_progress' | 'completed';
    best_score: number;
    best_stars: number;
    attempts: number;
    completed_at: string | null;
  } | null;

  const upsertRes = await supabase.from('teacher_mission_progress').upsert(
    {
      user_id: userId,
      mission_id: mission.id,
      status: completed || prev?.status === 'completed' ? 'completed' : 'in_progress',
      best_score: Math.max(prev?.best_score ?? 0, score),
      best_stars: Math.max(prev?.best_stars ?? 0, stars),
      attempts: (prev?.attempts ?? 0) + 1,
      completed_at:
        completed && !prev?.completed_at ? nowIso : (prev?.completed_at ?? null),
      updated_at: nowIso,
    },
    { onConflict: 'user_id,mission_id' }
  );

  if (upsertRes.error) {
    return {
      wallet: { coins: 0, xpTotal: 0, streakFreezes: 0, persisted: false },
      unitBadgeEarned: null,
      bonusCoins: 0,
      persisted: false,
    };
  }

  const walletRes = await supabase
    .from('user_wallets')
    .select('coins, xp_total, streak_freezes')
    .eq('user_id', userId)
    .maybeSingle();

  const currentCoins = (walletRes.data as { coins?: number } | null)?.coins ?? 0;
  const currentXp = (walletRes.data as { xp_total?: number } | null)?.xp_total ?? 0;
  const currentFreezes =
    (walletRes.data as { streak_freezes?: number } | null)?.streak_freezes ?? 0;

  let unitBadgeEarned: string | null = null;
  let bonusCoins = 0;
  if (completed && prev?.status !== 'completed') {
    const unit = getCurriculumUnitById(mission.unitId);
    if (unit) {
      const unitProgress = await supabase
        .from('teacher_mission_progress')
        .select('mission_id, status')
        .eq('user_id', userId)
        .in(
          'mission_id',
          unit.missions.map((m) => m.id)
        );
      const doneSet = new Set(
        ((unitProgress.data ?? []) as Array<{ mission_id: string; status: string }>)
          .filter((r) => r.status === 'completed')
          .map((r) => r.mission_id)
      );
      if (unit.missions.every((m) => doneSet.has(m.id))) {
        unitBadgeEarned = unit.badgeTitle;
        bonusCoins = unit.badgeRewardCoins;
      }
    }
  }

  const nextCoins = currentCoins + coinsAwarded + bonusCoins;
  const nextXp = currentXp + xpAwarded;

  await supabase.from('user_wallets').upsert(
    {
      user_id: userId,
      coins: nextCoins,
      xp_total: nextXp,
      streak_freezes: currentFreezes,
      updated_at: nowIso,
    },
    { onConflict: 'user_id' }
  );

  if (xpAwarded > 0 || coinsAwarded > 0 || bonusCoins > 0) {
    await supabase.from('teacher_xp_events').insert({
      user_id: userId,
      mission_id: mission.id,
      xp: xpAwarded,
      coins_delta: coinsAwarded + bonusCoins,
      reason: unitBadgeEarned ? `mission+badge:${mission.id}` : `mission:${mission.id}`,
    });
  }

  return {
    wallet: {
      coins: nextCoins,
      xpTotal: nextXp,
      streakFreezes: currentFreezes,
      persisted: true,
    },
    unitBadgeEarned,
    bonusCoins,
    persisted: true,
  };
}

export async function claimRewardForUser(
  userId: string,
  rewardId: string
): Promise<
  | { ok: true; wallet: WalletSnapshot; message: string }
  | { ok: false; status: number; error: string }
> {
  const reward = REWARD_CATALOG.find((item) => item.id === rewardId);
  if (!reward) {
    return { ok: false, status: 404, error: 'Premio no encontrado.' };
  }
  if (reward.kind === 'badge') {
    return {
      ok: false,
      status: 400,
      error: 'Esta insignia se otorga automáticamente al completar una unidad.',
    };
  }

  if (!isSupabaseConfigured()) {
    const demo = getOrCreateDemoUser(userId);
    if (demo.coins < reward.costVocas) {
      return {
        ok: false,
        status: 409,
        error: `Necesitas ${reward.costVocas} Vocas para canjear este premio.`,
      };
    }
    demo.coins -= reward.costVocas;
    if (reward.id === 'streak_freeze') {
      demo.streakFreezes += 1;
    }
    demo.claimedRewards.push(reward.id);
    return {
      ok: true,
      wallet: {
        coins: demo.coins,
        xpTotal: demo.xpTotal,
        streakFreezes: demo.streakFreezes,
        persisted: true,
      },
      message: `Canjeaste «${reward.title}».`,
    };
  }

  const supabase = await createClient();
  const walletRes = await supabase
    .from('user_wallets')
    .select('coins, xp_total, streak_freezes')
    .eq('user_id', userId)
    .maybeSingle();

  if (walletRes.error) {
    return {
      ok: false,
      status: 503,
      error:
        'Aplica la migración 0004 en Supabase para activar el canje de Vocas.',
    };
  }

  const row = walletRes.data as {
    coins: number;
    xp_total: number;
    streak_freezes: number;
  } | null;

  const currentCoins = row?.coins ?? 0;
  if (currentCoins < reward.costVocas) {
    return {
      ok: false,
      status: 409,
      error: `Necesitas ${reward.costVocas} Vocas para canjear este premio.`,
    };
  }

  const nextCoins = currentCoins - reward.costVocas;
  const nextFreezes =
    (row?.streak_freezes ?? 0) + (reward.id === 'streak_freeze' ? 1 : 0);

  await supabase.from('user_wallets').upsert(
    {
      user_id: userId,
      coins: nextCoins,
      xp_total: row?.xp_total ?? 0,
      streak_freezes: nextFreezes,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );

  await supabase.from('user_rewards').insert({
    user_id: userId,
    reward_id: reward.id,
  });

  await supabase.from('teacher_xp_events').insert({
    user_id: userId,
    xp: 0,
    coins_delta: -reward.costVocas,
    reason: `reward:${reward.id}`,
  });

  return {
    ok: true,
    wallet: {
      coins: nextCoins,
      xpTotal: row?.xp_total ?? 0,
      streakFreezes: nextFreezes,
      persisted: true,
    },
    message: `Canjeaste «${reward.title}».`,
  };
}

export async function getLeaderboard(
  userId: string,
  period: 'weekly' | 'all'
): Promise<{ entries: LeaderboardEntry[]; period: 'weekly' | 'all' }> {
  if (!isSupabaseConfigured()) {
    const demo = getOrCreateDemoUser(userId);
    const currentXp = period === 'weekly' ? demo.weeklyXp : demo.xpTotal;
    const raw = [
      { id: 'demo-ana', name: 'Ana M.', xp: period === 'weekly' ? 240 : 860 },
      { id: 'demo-luis', name: 'Luis R.', xp: period === 'weekly' ? 185 : 640 },
      { id: 'demo-sofia', name: 'Sofía G.', xp: period === 'weekly' ? 120 : 410 },
      { id: userId, name: 'Tú', xp: currentXp },
    ].sort((a, b) => b.xp - a.xp);

    return {
      period,
      entries: raw.map((item, idx) => ({
        rank: idx + 1,
        displayName: item.name,
        xp: item.xp,
        isCurrentUser: item.id === userId,
      })),
    };
  }

  const supabase = await createClient();
  // Safe self-entry fallback so RLS-protected user_wallets never break leaderboard
  const ownWallet = await supabase
    .from('user_wallets')
    .select('xp_total')
    .eq('user_id', userId)
    .maybeSingle();

  let ownXp = (ownWallet.data as { xp_total?: number } | null)?.xp_total ?? 0;

  if (period === 'weekly' && !ownWallet.error) {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const eventsRes = await supabase
      .from('teacher_xp_events')
      .select('xp')
      .eq('user_id', userId)
      .gte('created_at', sevenDaysAgo);
    if (!eventsRes.error) {
      ownXp = ((eventsRes.data ?? []) as Array<{ xp: number }>).reduce(
        (acc, row) => acc + Math.max(0, row.xp),
        0
      );
    }
  }

  return {
    period,
    entries: [
      {
        rank: 1,
        displayName: 'Tú',
        xp: ownXp,
        isCurrentUser: true,
      },
    ],
  };
}
