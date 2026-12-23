'use client';

import { useEffect, useState } from 'react';
import { Award, Coins, Loader2, Shield, Trophy, Zap } from 'lucide-react';
import type { RewardCatalogItem } from '@/lib/teacherCurriculum';
import type { LeaderboardEntry, WalletSnapshot } from '@/lib/data/gamification';

interface RewardsAndLeaderboardPanelProps {
  rewards: RewardCatalogItem[];
  wallet: WalletSnapshot;
  unlockedUnitBadges: string[];
  currencyName?: string;
  onWalletUpdated: (nextWallet: WalletSnapshot) => void;
}

export function RewardsAndLeaderboardPanel({
  rewards,
  wallet,
  unlockedUnitBadges,
  currencyName = 'Vocas',
  onWalletUpdated,
}: RewardsAndLeaderboardPanelProps) {
  const [tab, setTab] = useState<'rewards' | 'leaderboard'>('rewards');
  const [period, setPeriod] = useState<'weekly' | 'all'>('weekly');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadLeaderboard = async (nextPeriod: 'weekly' | 'all') => {
    setLoadingBoard(true);
    try {
      const res = await fetch(`/api/leaderboard?period=${nextPeriod}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as { entries?: LeaderboardEntry[] };
      if (Array.isArray(data.entries)) {
        setEntries(data.entries);
      }
    } finally {
      setLoadingBoard(false);
    }
  };

  useEffect(() => {
    if (tab !== 'leaderboard') return;
    const timer = window.setTimeout(() => {
      void loadLeaderboard(period);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [tab, period]);

  const handleClaim = async (reward: RewardCatalogItem) => {
    setClaimingId(reward.id);
    setNotice(null);
    try {
      const res = await fetch('/api/rewards/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rewardId: reward.id }),
      });
      const data = (await res.json()) as {
        message?: string;
        error?: string;
        wallet?: WalletSnapshot;
      };
      if (!res.ok) {
        setNotice({ kind: 'err', text: data.error || 'No se pudo canjear el premio.' });
        return;
      }
      if (data.wallet) onWalletUpdated(data.wallet);
      setNotice({ kind: 'ok', text: data.message || 'Premio canjeado.' });
    } catch {
      setNotice({ kind: 'err', text: 'Error de red al canjear el premio.' });
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Premios y ranking"
          className="inline-flex p-1 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'rewards'}
            onClick={() => setTab('rewards')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              tab === 'rewards'
                ? 'bg-[#F97316] text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Premios ({currencyName})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'leaderboard'}
            onClick={() => setTab('leaderboard')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              tab === 'leaderboard'
                ? 'bg-[#F97316] text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Leaderboard
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] font-semibold text-[var(--accent-text)] tabular-nums">
            <Coins className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {wallet.coins} {currencyName}
            </span>
          </span>
          {wallet.streakFreezes > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] text-[var(--text-secondary)] tabular-nums">
              <Shield className="w-3.5 h-3.5 text-[#F97316]" aria-hidden="true" />
              <span>{wallet.streakFreezes} protector(es)</span>
            </span>
          )}
        </div>
      </div>

      {notice && (
        <div
          role={notice.kind === 'err' ? 'alert' : 'status'}
          className={`px-3.5 py-2.5 rounded-lg border text-xs ${
            notice.kind === 'ok'
              ? 'bg-[var(--state-success-bg)] border-[var(--state-success-border)] text-[var(--state-success-text)]'
              : 'bg-[var(--state-error-bg)] border-[var(--state-error-border)] text-[var(--state-error-text)]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {tab === 'rewards' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {rewards.map((reward) => {
            const canAfford = wallet.coins >= reward.costVocas;
            const isAutoBadge = reward.kind === 'badge';
            const Icon =
              reward.id === 'streak_freeze'
                ? Shield
                : reward.id === 'unit_jump_eval'
                  ? Zap
                  : Award;

            return (
              <div
                key={reward.id}
                className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="w-9 h-9 rounded-lg bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[#F97316] flex items-center justify-center">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                      {reward.badgeText}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {reward.title}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    {reward.description}
                  </p>
                  {isAutoBadge && (
                    <p className="text-[11px] font-medium text-[var(--accent-text)]">
                      Insignias desbloqueadas: {unlockedUnitBadges.length}/4
                    </p>
                  )}
                </div>

                {isAutoBadge ? (
                  <span className="inline-flex items-center justify-center py-2 px-3 rounded-lg bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-muted)]">
                    Se desbloquea al completar unidad
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={!canAfford || claimingId === reward.id}
                    onClick={() => void handleClaim(reward)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.99] disabled:opacity-50 text-white text-xs font-medium transition-all"
                  >
                    {claimingId === reward.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      Canjear por {reward.costVocas} {currencyName}
                    </span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-5 shadow-[var(--shadow-card)] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#F97316]" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Ranking por XP de voz
              </h3>
            </div>
            <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)]">
              <button
                type="button"
                onClick={() => setPeriod('weekly')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium ${
                  period === 'weekly'
                    ? 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Semanal
              </button>
              <button
                type="button"
                onClick={() => setPeriod('all')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium ${
                  period === 'all'
                    ? 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Histórico
              </button>
            </div>
          </div>

          {loadingBoard ? (
            <div className="flex items-center justify-center py-8 text-xs text-[var(--text-muted)] gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#F97316]" aria-hidden="true" />
              <span>Cargando ranking…</span>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-default)]">
              {entries.map((entry) => (
                <div
                  key={`${entry.rank}-${entry.displayName}`}
                  className={`py-2.5 px-3 rounded-lg flex items-center justify-between text-xs ${
                    entry.isCurrentUser ? 'bg-[var(--accent-soft-bg)] font-semibold' : ''
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="w-5 text-[var(--text-muted)] tabular-nums">
                      #{entry.rank}
                    </span>
                    <span className="text-[var(--text-primary)]">{entry.displayName}</span>
                  </div>
                  <span className="text-[var(--accent-text)] tabular-nums">{entry.xp} XP</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
