import type { VocabStatus } from '@/types/database';

export const MASTERY_LEVELS = [1, 2, 3, 4, 5] as const;
export type MasteryLevel = (typeof MASTERY_LEVELS)[number];

export interface MasteryMeta {
  level: MasteryLevel;
  status: VocabStatus;
  label: string;
  shortLabel: string;
  description: string;
}

export const MASTERY_META: Record<MasteryLevel, MasteryMeta> = {
  1: {
    level: 1,
    status: 'new',
    label: 'Nueva / Desconocida',
    shortLabel: 'Nueva',
    description: 'Aún no la conoces',
  },
  2: {
    level: 2,
    status: 'learning',
    label: 'Reconozco poco',
    shortLabel: 'Poco',
    description: 'La has visto pero cuesta recordarla',
  },
  3: {
    level: 3,
    status: 'learning',
    label: 'Aprendiendo',
    shortLabel: 'Aprendiendo',
    description: 'La entiendes en contexto',
  },
  4: {
    level: 4,
    status: 'learning',
    label: 'Casi dominada',
    shortLabel: 'Casi',
    description: 'La recuerdas con facilidad',
  },
  5: {
    level: 5,
    status: 'known',
    label: 'Dominada / Conocida',
    shortLabel: 'Dominada',
    description: 'Palabra dominada',
  },
};

export function isMasteryLevel(value: unknown): value is MasteryLevel {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
}

export function masteryLevelToStatus(level: MasteryLevel): VocabStatus {
  if (level <= 1) return 'new';
  if (level >= 5) return 'known';
  return 'learning';
}

export function statusToDefaultMasteryLevel(status: VocabStatus): MasteryLevel {
  if (status === 'new') return 1;
  if (status === 'known') return 5;
  return 3;
}

export function deriveMasteryLevel(input: {
  mastery_level?: number | null;
  status: VocabStatus;
  repetitions?: number;
  interval_days?: number;
}): MasteryLevel {
  if (isMasteryLevel(input.mastery_level)) {
    return input.mastery_level;
  }
  if (input.status === 'new') return 1;
  if (input.status === 'known') return 5;
  const reps = input.repetitions ?? 0;
  const interval = input.interval_days ?? 0;
  if (reps >= 3 || interval >= 10) return 4;
  if (reps >= 1 || interval >= 2) return 3;
  return 2;
}
