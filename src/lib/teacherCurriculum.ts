/* Structured voice-first curriculum grounded in CEFR Companion Volume 2020,
   ACTFL Can-Do Statements 2024, and Oxford 3000/5000 communicative themes. */

import type { CefrLevel } from '@/types/domain';
import type { TeacherScenario } from '@/lib/teacherPrompt';

export interface CurriculumMission {
  id: string;
  unitId: string;
  orderInUnit: number;
  title: string;
  canDo: string;
  cefr: CefrLevel;
  scenario: TeacherScenario;
  /** 3 observable, concrete criteria evaluated by AI after the voice session. */
  criteria: [string, string, string];
  suggestedWords: string[];
  estimatedMinutes: number;
  coinReward: number;
  xpReward: number;
}

export interface CurriculumUnit {
  id: string;
  order: number;
  cefr: CefrLevel;
  title: string;
  subtitle: string;
  badgeTitle: string;
  badgeRewardCoins: number;
  missions: CurriculumMission[];
}

export interface RewardCatalogItem {
  id: string;
  title: string;
  description: string;
  costVocas: number;
  kind: 'consumable' | 'unlock' | 'badge';
  badgeText: string;
}

export const CURRENCY_NAME = 'Vocas';

export const REWARD_CATALOG: RewardCatalogItem[] = [
  {
    id: 'streak_freeze',
    title: 'Protector de racha',
    description:
      'Congela tu racha diaria por 1 día si no puedes estudiar. Se aplica automáticamente.',
    costVocas: 100,
    kind: 'consumable',
    badgeText: '1 día protegido',
  },
  {
    id: 'unit_jump_eval',
    title: 'Evaluación / Salto de unidad',
    description:
      'Activa una evaluación rápida de voz para acreditar tu dominio de una unidad completa.',
    costVocas: 50,
    kind: 'unlock',
    badgeText: 'Acceso rápido',
  },
  {
    id: 'unit_badge_bonus',
    title: 'Insignia de graduado por unidad',
    description:
      'Se otorga automáticamente al completar las 4 misiones de una unidad (con bonus de Vocas).',
    costVocas: 0,
    kind: 'badge',
    badgeText: 'Automática',
  },
];

export const CURRICULUM_UNITS: CurriculumUnit[] = [
  {
    id: 'u1-a1',
    order: 1,
    cefr: 'A1',
    title: 'Unidad 1 · Primeros pasos',
    subtitle: 'Supervivencia diaria, cortesía y presentaciones breves.',
    badgeTitle: 'Graduado A1 · Primeros pasos',
    badgeRewardCoins: 50,
    missions: [
      {
        id: 'm1-1',
        unitId: 'u1-a1',
        orderInUnit: 1,
        title: 'Saludo y presentación',
        canDo: 'Puedo saludar, decir mi nombre, origen y hacer una pregunta simple.',
        cefr: 'A1',
        scenario: 'free',
        criteria: [
          'Saludar y decir tu nombre',
          'Mencionar de dónde eres o qué haces',
          'Hacer una pregunta sencilla al Teacher',
        ],
        suggestedWords: ['name', 'from', 'live', 'nice', 'meet', 'work'],
        estimatedMinutes: 3,
        coinReward: 20,
        xpReward: 30,
      },
      {
        id: 'm1-2',
        unitId: 'u1-a1',
        orderInUnit: 2,
        title: 'Pedir en un café',
        canDo: 'Puedo pedir una bebida, especificar una preferencia y preguntar el precio.',
        cefr: 'A1',
        scenario: 'cafe',
        criteria: [
          'Pedir una bebida o comida',
          'Indicar una preferencia (tamaño, sin azúcar, etc.)',
          'Preguntar el precio y agradecer',
        ],
        suggestedWords: ['coffee', 'please', 'sugar', 'milk', 'price', 'card'],
        estimatedMinutes: 3,
        coinReward: 25,
        xpReward: 35,
      },
      {
        id: 'm1-3',
        unitId: 'u1-a1',
        orderInUnit: 3,
        title: 'Pedir indicaciones',
        canDo: 'Puedo preguntar cómo llegar a un lugar cercano y confirmar la distancia.',
        cefr: 'A1',
        scenario: 'cafe',
        criteria: [
          'Preguntar dónde queda un lugar',
          'Confirmar una indicación (derecha, izquierda, cerca)',
          'Preguntar cuánto tarda en llegar',
        ],
        suggestedWords: ['where', 'station', 'left', 'right', 'near', 'minutes'],
        estimatedMinutes: 4,
        coinReward: 25,
        xpReward: 35,
      },
      {
        id: 'm1-4',
        unitId: 'u1-a1',
        orderInUnit: 4,
        title: 'Tu rutina diaria',
        canDo: 'Puedo describir tres actividades que hago cada día con horarios básicos.',
        cefr: 'A1',
        scenario: 'free',
        criteria: [
          'Contar a qué hora empiezas el día',
          'Mencionar dos actividades cotidianas',
          'Usar al menos una expresión de tiempo',
        ],
        suggestedWords: ['morning', 'breakfast', 'usually', 'afternoon', 'sleep', 'always'],
        estimatedMinutes: 4,
        coinReward: 30,
        xpReward: 40,
      },
    ],
  },
  {
    id: 'u2-a2',
    order: 2,
    cefr: 'A2',
    title: 'Unidad 2 · Vida cotidiana',
    subtitle: 'Experiencias pasadas, planes, compras y pequeñas imprevistos.',
    badgeTitle: 'Graduado A2 · Vida cotidiana',
    badgeRewardCoins: 60,
    missions: [
      {
        id: 'm2-1',
        unitId: 'u2-a2',
        orderInUnit: 1,
        title: 'Tu último fin de semana',
        canDo: 'Puedo narrar brevemente qué hice el fin de semana pasado y qué disfruté.',
        cefr: 'A2',
        scenario: 'free',
        criteria: [
          'Usar al menos dos verbos en pasado',
          'Decir con quién o dónde estuviste',
          'Expresar si te gustó y por qué',
        ],
        suggestedWords: ['weekend', 'went', 'friends', 'watched', 'enjoyed', 'because'],
        estimatedMinutes: 4,
        coinReward: 30,
        xpReward: 45,
      },
      {
        id: 'm2-2',
        unitId: 'u2-a2',
        orderInUnit: 2,
        title: 'Check-in en un hotel',
        canDo: 'Puedo confirmar una reserva, pedir detalles y resolver una necesidad simple.',
        cefr: 'A2',
        scenario: 'cafe',
        criteria: [
          'Confirmar tu reserva o fechas',
          'Preguntar por desayuno, wifi o check-out',
          'Hacer una petición educada',
        ],
        suggestedWords: ['reservation', 'room', 'breakfast', 'key', 'quiet', 'night'],
        estimatedMinutes: 4,
        coinReward: 30,
        xpReward: 45,
      },
      {
        id: 'm2-3',
        unitId: 'u2-a2',
        orderInUnit: 3,
        title: 'En la farmacia',
        canDo: 'Puedo explicar un malestar leve y entender cómo tomar un medicamento.',
        cefr: 'A2',
        scenario: 'cafe',
        criteria: [
          'Describir un síntoma simple',
          'Preguntar qué recomiendan o cada cuánto tomarlo',
          'Confirmar que entendiste las indicaciones',
        ],
        suggestedWords: ['headache', 'medicine', 'since', 'times', 'better', 'advice'],
        estimatedMinutes: 4,
        coinReward: 35,
        xpReward: 50,
      },
      {
        id: 'm2-4',
        unitId: 'u2-a2',
        orderInUnit: 4,
        title: 'Planes y citas',
        canDo: 'Puedo proponer un plan, negociar un horario y confirmar el encuentro.',
        cefr: 'A2',
        scenario: 'free',
        criteria: [
          'Proponer una actividad para esta semana',
          'Sugerir un día y hora concretos',
          'Confirmar o ajustar el plan',
        ],
        suggestedWords: ['tomorrow', 'would', 'maybe', 'instead', 'schedule', 'meet'],
        estimatedMinutes: 4,
        coinReward: 35,
        xpReward: 50,
      },
    ],
  },
  {
    id: 'u3-b1',
    order: 3,
    cefr: 'B1',
    title: 'Unidad 3 · Conversación fluida',
    subtitle: 'Opiniones, metas, entrevistas cortas y resumen de ideas.',
    badgeTitle: 'Graduado B1 · Conversación fluida',
    badgeRewardCoins: 75,
    missions: [
      {
        id: 'm3-1',
        unitId: 'u3-b1',
        orderInUnit: 1,
        title: 'Presentación de 30 s',
        canDo: 'Puedo presentarme en un contexto laboral o académico destacando una fortaleza.',
        cefr: 'B1',
        scenario: 'interview',
        criteria: [
          'Describir tu perfil actual con claridad',
          'Mencionar una fortaleza o logro concreto',
          'Hacer una pregunta relevante sobre el puesto o proyecto',
        ],
        suggestedWords: ['experience', 'strength', 'project', 'team', 'goal', 'learn'],
        estimatedMinutes: 5,
        coinReward: 40,
        xpReward: 60,
      },
      {
        id: 'm3-2',
        unitId: 'u3-b1',
        orderInUnit: 2,
        title: 'Recomendar y opinar',
        canDo: 'Puedo recomendar un libro o película dando razones y comparándolo con otro.',
        cefr: 'B1',
        scenario: 'free',
        criteria: [
          'Dar una recomendación clara',
          'Justificarla con dos argumentos',
          'Responder a la pregunta de opinión del Teacher',
        ],
        suggestedWords: ['recommend', 'opinion', 'interesting', 'however', 'prefer', 'story'],
        estimatedMinutes: 5,
        coinReward: 40,
        xpReward: 60,
      },
      {
        id: 'm3-3',
        unitId: 'u3-b1',
        orderInUnit: 3,
        title: 'Resolver un imprevisto',
        canDo: 'Puedo reportar un problema con un pedido o servicio y pedir una solución.',
        cefr: 'B1',
        scenario: 'cafe',
        criteria: [
          'Explicar qué salió mal con calma',
          'Proponer una solución (cambio, reembolso, etc.)',
          'Cerrar el acuerdo de forma cortés',
        ],
        suggestedWords: ['mistake', 'refund', 'replace', 'actually', 'receipt', 'issue'],
        estimatedMinutes: 5,
        coinReward: 45,
        xpReward: 65,
      },
      {
        id: 'm3-4',
        unitId: 'u3-b1',
        orderInUnit: 4,
        title: 'Metas a 1 año',
        canDo: 'Puedo explicar un objetivo personal y describir los pasos para lograrlo.',
        cefr: 'B1',
        scenario: 'free',
        criteria: [
          'Definir una meta concreta',
          'Explicar por qué es importante para ti',
          'Mencionar al menos dos acciones que tomarás',
        ],
        suggestedWords: ['improve', 'plan', 'habit', 'challenge', 'consistent', 'achieve'],
        estimatedMinutes: 5,
        coinReward: 45,
        xpReward: 65,
      },
    ],
  },
  {
    id: 'u4-b2',
    order: 4,
    cefr: 'B2',
    title: 'Unidad 4 · Argumentación y precisión',
    subtitle: 'Narración profesional, negociación y debate estructurado.',
    badgeTitle: 'Graduado B2 · Argumentación y precisión',
    badgeRewardCoins: 100,
    missions: [
      {
        id: 'm4-1',
        unitId: 'u4-b2',
        orderInUnit: 1,
        title: 'Entrevista conductual (STAR)',
        canDo: 'Puedo contar cómo resolví un reto complejo usando situación, acción y resultado.',
        cefr: 'B2',
        scenario: 'interview',
        criteria: [
          'Plantear la situación y el problema',
          'Explicar la acción concreta que tomaste',
          'Resumir el resultado o aprendizaje',
        ],
        suggestedWords: ['deadline', 'solution', 'outcome', 'priority', 'collaborate', 'impact'],
        estimatedMinutes: 6,
        coinReward: 50,
        xpReward: 80,
      },
      {
        id: 'm4-2',
        unitId: 'u4-b2',
        orderInUnit: 2,
        title: 'Debate: trabajo remoto',
        canDo: 'Puedo defender una postura considerando ventajas y desventajas.',
        cefr: 'B2',
        scenario: 'free',
        criteria: [
          'Presentar un argumento principal claro',
          'Reconocer un punto contrario o matiz',
          'Defender tu conclusión con ejemplos',
        ],
        suggestedWords: ['flexibility', 'productivity', 'although', 'balance', 'tradeoff', 'culture'],
        estimatedMinutes: 6,
        coinReward: 50,
        xpReward: 80,
      },
      {
        id: 'm4-3',
        unitId: 'u4-b2',
        orderInUnit: 3,
        title: 'Negociación educada',
        canDo: 'Puedo pedir un cambio de condiciones o plazo manteniendo un tono diplomático.',
        cefr: 'B2',
        scenario: 'interview',
        criteria: [
          'Plantear la solicitud con cortesía',
          'Respaldarla con un motivo objetivo',
          'Proponer una alternativa de compromiso',
        ],
        suggestedWords: ['compromise', 'reasonable', 'timeline', 'adjust', 'proposal', 'agree'],
        estimatedMinutes: 6,
        coinReward: 55,
        xpReward: 85,
      },
      {
        id: 'm4-4',
        unitId: 'u4-b2',
        orderInUnit: 4,
        title: 'Síntesis crítica',
        canDo: 'Puedo resumir una idea compleja en pocas frases y evaluar sus implicaciones.',
        cefr: 'B2',
        scenario: 'reading',
        criteria: [
          'Resumir la idea central sin rodeos',
          'Conectar la idea con un ejemplo real',
          'Formular una pregunta o conclusión crítica',
        ],
        suggestedWords: ['implication', 'evidence', 'perspective', 'overall', 'therefore', 'summary'],
        estimatedMinutes: 6,
        coinReward: 60,
        xpReward: 95,
      },
    ],
  },
];

export function getAllCurriculumMissions(): CurriculumMission[] {
  return CURRICULUM_UNITS.flatMap((unit) => unit.missions);
}

export function getCurriculumMissionById(id: string): CurriculumMission | null {
  return getAllCurriculumMissions().find((m) => m.id === id) ?? null;
}

export function getCurriculumUnitById(id: string): CurriculumUnit | null {
  return CURRICULUM_UNITS.find((u) => u.id === id) ?? null;
}

export function getNextCurriculumMission(currentId: string): CurriculumMission | null {
  const all = getAllCurriculumMissions();
  const idx = all.findIndex((m) => m.id === currentId);
  if (idx === -1 || idx + 1 >= all.length) return null;
  return all[idx + 1];
}

export interface MissionScoreResult {
  completed: boolean;
  stars: 0 | 1 | 2 | 3;
  score: number;
  coinsAwarded: number;
  xpAwarded: number;
}

/**
 * Deterministic scoring helper so AI evaluation, heuristic fallback, and unit tests
 * always share identical star, completion, Vocas, and XP rules.
 */
export function computeMissionRewards(
  mission: CurriculumMission,
  criteriaMetCount: number,
  alreadyCompleted = false
): MissionScoreResult {
  const bounded = Math.max(0, Math.min(3, Math.round(criteriaMetCount)));
  const stars = bounded as 0 | 1 | 2 | 3;
  const completed = bounded >= 2;
  const score = Math.round((bounded / 3) * 100);

  if (!completed) {
    return {
      completed: false,
      stars,
      score,
      coinsAwarded: 0,
      xpAwarded: bounded === 1 ? 10 : 0,
    };
  }

  // First completion gives full Vocas & XP; replaying grants a small practice bonus.
  if (alreadyCompleted) {
    return {
      completed: true,
      stars,
      score,
      coinsAwarded: 5,
      xpAwarded: 15,
    };
  }

  const starMultiplier = bounded === 3 ? 1 : 0.75;
  return {
    completed: true,
    stars,
    score,
    coinsAwarded: Math.round(mission.coinReward * starMultiplier),
    xpAwarded: Math.round(mission.xpReward * starMultiplier),
  };
}
