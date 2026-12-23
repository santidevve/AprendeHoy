'use client';

import { useState } from 'react';
import { Award, CheckCircle2, Coins, Mic, Sparkles, Star } from 'lucide-react';
import type {
  CurriculumMission,
  CurriculumUnit,
} from '@/lib/teacherCurriculum';
import type { MissionProgressSnapshot } from '@/lib/data/gamification';

interface CurriculumRoadmapProps {
  units: CurriculumUnit[];
  progress: MissionProgressSnapshot[];
  unlockedUnitBadges: string[];
  activeMissionId: string | null;
  currencyName?: string;
  onStartMission: (mission: CurriculumMission) => void;
}

const NODE_OFFSETS = ['sm:translate-x-0', 'sm:-translate-x-12', 'sm:translate-x-0', 'sm:translate-x-12'];

export function CurriculumRoadmap({
  units,
  progress,
  unlockedUnitBadges,
  activeMissionId,
  currencyName = 'Vocas',
  onStartMission,
}: CurriculumRoadmapProps) {
  const progressMap = new Map(progress.map((item) => [item.missionId, item]));
  const firstMission = units[0]?.missions[0] ?? null;
  const [selectedId, setSelectedId] = useState<string | null>(
    activeMissionId ?? firstMission?.id ?? null
  );

  const selectedMission =
    units.flatMap((u) => u.missions).find((m) => m.id === selectedId) ?? firstMission;
  const selectedProgress = selectedMission ? progressMap.get(selectedMission.id) : undefined;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Vertical Serpentine Roadmap */}
      <div className="lg:col-span-7 space-y-6">
        {units.map((unit) => {
          const completedInUnit = unit.missions.filter(
            (m) => progressMap.get(m.id)?.status === 'completed'
          ).length;
          const badgeUnlocked = unlockedUnitBadges.includes(unit.id);

          return (
            <section
              key={unit.id}
              aria-label={unit.title}
              className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-5 shadow-[var(--shadow-card)] space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-default)] pb-3.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[11px] font-semibold text-[var(--accent-text)]">
                      CEFR {unit.cefr}
                    </span>
                    <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
                      {completedInUnit}/{unit.missions.length} completadas
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-[var(--text-primary)] mt-1.5">
                    {unit.title}
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">{unit.subtitle}</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                    badgeUnlocked
                      ? 'bg-[#F97316] border-[#F97316] text-white'
                      : 'bg-[var(--bg-subtle)] border-[var(--border-default)] text-[var(--text-muted)]'
                  }`}
                >
                  <Award className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{badgeUnlocked ? 'Insignia obtenida' : `+${unit.badgeRewardCoins} ${currencyName}`}</span>
                </span>
              </div>

              {/* Nodes */}
              <div className="relative flex flex-col items-center gap-5 py-2">
                <div
                  aria-hidden="true"
                  className="hidden sm:block absolute top-6 bottom-6 w-0.5 bg-[var(--border-default)]"
                />
                {unit.missions.map((mission, idx) => {
                  const p = progressMap.get(mission.id);
                  const completed = p?.status === 'completed';
                  const stars = p?.bestStars ?? 0;
                  const isSelected = selectedMission?.id === mission.id;
                  const offsetClass = NODE_OFFSETS[idx % NODE_OFFSETS.length];

                  return (
                    <button
                      key={mission.id}
                      type="button"
                      onClick={() => setSelectedId(mission.id)}
                      className={`relative z-10 flex items-center gap-3 w-full max-w-xs sm:w-auto sm:max-w-none transition-transform active:scale-[0.98] ${offsetClass}`}
                    >
                      <span
                        className={`w-14 h-14 rounded-full flex items-center justify-center border-2 shrink-0 transition-all ${
                          completed
                            ? 'bg-[#F97316] border-[#EA580C] text-white shadow-sm'
                            : isSelected
                              ? 'bg-[var(--accent-soft-surface)] border-[#F97316] text-[var(--accent-text)]'
                              : 'bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-secondary)] hover:border-[#F97316]'
                        }`}
                      >
                        {completed ? (
                          <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                        ) : (
                          <Mic className="w-5 h-5" aria-hidden="true" />
                        )}
                      </span>
                      <div
                        className={`text-left px-3 py-2 rounded-xl border transition-colors min-w-0 sm:min-w-[180px] ${
                          isSelected
                            ? 'bg-[var(--accent-soft-bg)] border-[var(--accent-soft-border)]'
                            : 'bg-[var(--bg-canvas)] border-[var(--border-default)]'
                        }`}
                      >
                        <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {mission.title}
                        </p>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <span className="inline-flex items-center gap-0.5" aria-label={`${stars} de 3 estrellas`}>
                            {[1, 2, 3].map((n) => (
                              <Star
                                key={n}
                                className={`w-3 h-3 ${
                                  n <= stars
                                    ? 'fill-[#F97316] text-[#F97316]'
                                    : 'text-[var(--text-faint)]'
                                }`}
                                aria-hidden="true"
                              />
                            ))}
                          </span>
                          <span className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                            +{mission.coinReward} {currencyName}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Sticky Selected Mission Can-Do Panel */}
      <aside className="lg:col-span-5 lg:sticky lg:top-6">
        {selectedMission && (
          <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-5 shadow-[var(--shadow-card)] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--accent-text)]">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Progresión libre · {selectedMission.cefr}</span>
              </span>
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                ~{selectedMission.estimatedMinutes} min
              </span>
            </div>

            <div>
              <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                {selectedMission.title}
              </h3>
              <p className="text-sm text-[var(--text-secondary)] mt-1 leading-relaxed">
                {selectedMission.canDo}
              </p>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Criterios que evaluará la IA
              </h4>
              <ol className="space-y-2">
                {selectedMission.criteria.map((criterion, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-default)] text-xs text-[var(--text-primary)]"
                  >
                    <span className="font-semibold text-[var(--accent-text)] shrink-0 tabular-nums">
                      {idx + 1}.
                    </span>
                    <span>{criterion}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Palabras sugeridas
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {selectedMission.suggestedWords.map((word) => (
                  <span
                    key={word}
                    className="px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)] text-xs text-[var(--text-secondary)]"
                  >
                    {word}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-default)] text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--accent-text)] tabular-nums">
                <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Hasta {selectedMission.coinReward} {currencyName} · {selectedMission.xpReward} XP
                </span>
              </span>
              {selectedProgress?.status === 'completed' && (
                <span className="text-[var(--state-success-text)] font-medium">
                  Mejor: {selectedProgress.bestStars}/3★
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => onStartMission(selectedMission)}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.99] text-white text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40"
            >
              <Mic className="w-4 h-4" aria-hidden="true" />
              <span>
                {selectedProgress?.status === 'completed'
                  ? 'Repetir misión de voz'
                  : 'Empezar misión'}
              </span>
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
