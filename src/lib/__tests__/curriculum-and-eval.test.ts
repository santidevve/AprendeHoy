import { describe, expect, it } from 'vitest';
import {
  CURRICULUM_UNITS,
  REWARD_CATALOG,
  computeMissionRewards,
  getAllCurriculumMissions,
  getCurriculumMissionById,
  getNextCurriculumMission,
} from '@/lib/teacherCurriculum';
import {
  claimRewardForUser,
  getCurriculumState,
  getLeaderboard,
  recordMissionEvaluation,
} from '@/lib/data/gamification';

describe('teacherCurriculum', () => {
  it('defines 4 CEFR units (A1-B2) with 16 voice missions and 3 criteria each', () => {
    expect(CURRICULUM_UNITS).toHaveLength(4);
    expect(CURRICULUM_UNITS.map((u) => u.cefr)).toEqual(['A1', 'A2', 'B1', 'B2']);

    const missions = getAllCurriculumMissions();
    expect(missions).toHaveLength(16);

    const ids = new Set<string>();
    for (const mission of missions) {
      expect(ids.has(mission.id)).toBe(false);
      ids.add(mission.id);
      expect(mission.criteria).toHaveLength(3);
      expect(mission.suggestedWords.length).toBeGreaterThanOrEqual(4);
      expect(mission.coinReward).toBeGreaterThan(0);
      expect(mission.xpReward).toBeGreaterThan(0);
    }
  });

  it('finds missions by id and computes next mission sequentially', () => {
    expect(getCurriculumMissionById('m1-1')?.title).toBeTruthy();
    expect(getCurriculumMissionById('non-existent')).toBeNull();
    expect(getNextCurriculumMission('m1-1')?.id).toBe('m1-2');
    expect(getNextCurriculumMission('m4-4')).toBeNull();
  });

  it('calculates stars, completion, Vocas, and XP deterministically', () => {
    const mission = getCurriculumMissionById('m1-1')!;

    expect(computeMissionRewards(mission, 0)).toEqual({
      completed: false,
      stars: 0,
      score: 0,
      coinsAwarded: 0,
      xpAwarded: 0,
    });

    expect(computeMissionRewards(mission, 1)).toEqual({
      completed: false,
      stars: 1,
      score: 33,
      coinsAwarded: 0,
      xpAwarded: 10,
    });

    const twoStars = computeMissionRewards(mission, 2);
    expect(twoStars.completed).toBe(true);
    expect(twoStars.stars).toBe(2);
    expect(twoStars.coinsAwarded).toBe(Math.round(mission.coinReward * 0.75));

    const threeStars = computeMissionRewards(mission, 3);
    expect(threeStars.completed).toBe(true);
    expect(threeStars.stars).toBe(3);
    expect(threeStars.coinsAwarded).toBe(mission.coinReward);
    expect(threeStars.xpAwarded).toBe(mission.xpReward);

    const replay = computeMissionRewards(mission, 3, true);
    expect(replay.coinsAwarded).toBe(5);
    expect(replay.xpAwarded).toBe(15);
  });

  it('includes Protector de racha (100 Vocas) and unit graduation badge in catalog', () => {
    const freeze = REWARD_CATALOG.find((r) => r.id === 'streak_freeze');
    expect(freeze?.costVocas).toBe(100);
    const badge = REWARD_CATALOG.find((r) => r.id === 'unit_badge_bonus');
    expect(badge?.kind).toBe('badge');
  });
});

describe('gamification demo store', () => {
  it('awards Vocas, unlocks unit badge when all 4 missions finish, and redeems rewards', async () => {
    const userId = `test-user-${Date.now()}`;
    const initial = await getCurriculumState(userId);
    expect(initial.wallet.coins).toBe(60);

    const unit1Missions = CURRICULUM_UNITS[0].missions;
    let lastEval = null;
    for (const mission of unit1Missions) {
      const reward = computeMissionRewards(mission, 3, false);
      lastEval = await recordMissionEvaluation({
        userId,
        mission,
        completed: reward.completed,
        score: reward.score,
        stars: reward.stars,
        coinsAwarded: reward.coinsAwarded,
        xpAwarded: reward.xpAwarded,
      });
    }

    expect(lastEval?.unitBadgeEarned).toBe(CURRICULUM_UNITS[0].badgeTitle);
    expect(lastEval?.bonusCoins).toBe(CURRICULUM_UNITS[0].badgeRewardCoins);

    const afterUnit = await getCurriculumState(userId);
    expect(afterUnit.unlockedUnitBadges).toContain('u1-a1');
    expect(afterUnit.wallet.coins).toBeGreaterThanOrEqual(100);

    const claimOk = await claimRewardForUser(userId, 'streak_freeze');
    expect(claimOk.ok).toBe(true);
    if (claimOk.ok) {
      expect(claimOk.wallet.streakFreezes).toBe(1);
    }

    const board = await getLeaderboard(userId, 'weekly');
    expect(board.entries.some((e) => e.isCurrentUser)).toBe(true);
  });
});
