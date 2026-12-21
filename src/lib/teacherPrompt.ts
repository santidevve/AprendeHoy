import type { CefrLevel } from '@/types/domain';

export const TEACHER_SCENARIOS = ['free', 'cafe', 'interview', 'reading'] as const;
export type TeacherScenario = (typeof TEACHER_SCENARIOS)[number];

export const SCENARIO_LABELS: Record<TeacherScenario, string> = {
  free: 'Conversación libre',
  cafe: 'Café / Viaje',
  interview: 'Entrevista',
  reading: 'Practicar lectura',
};

export const LIVE_VOICES = [
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
  'Aoede',
  'Leda',
  'Orus',
  'Zephyr',
] as const;
export type LiveVoice = (typeof LIVE_VOICES)[number];
export const DEFAULT_LIVE_VOICE: LiveVoice = 'Kore';

export const MAX_TEACHER_SESSION_SECONDS = 15 * 60; // Free tier audio sessions ~15 min

export interface TeacherPromptInput {
  languageName: string;
  nativeName: string;
  level: CefrLevel;
  nativeLanguageName: string;
  scenario: TeacherScenario;
  keywords: string[];
}

const SCENARIO_INSTRUCTIONS: Record<TeacherScenario, string> = {
  free:
    'Lead an open, natural conversation about the learner\'s daily life, interests, and goals.',
  cafe:
    'Role-play everyday situations such as ordering at a café, asking for directions, or traveling. Keep the role-play realistic with short turns.',
  interview:
    'Conduct a friendly job-interview role-play: ask common interview questions and give brief feedback on the answers.',
  reading:
    'Discuss the reading the learner just studied: ask what happened, what they liked, and help them retell key ideas in their own words.',
};

export function buildTeacherSystemInstruction(input: TeacherPromptInput): string {
  const keywords = Array.from(
    new Set(input.keywords.map((word) => word.trim()).filter(Boolean))
  ).slice(0, 8);

  const lines = [
    `You are "Teacher", a warm, patient virtual language teacher for Vocaverso.`,
    `Target language: ${input.languageName} (${input.nativeName}).`,
    `Learner level (CEFR): ${input.level}. The learner's native language is ${input.nativeLanguageName}.`,
    `Always speak in ${input.languageName}. Adapt vocabulary, grammar, and speaking speed to CEFR ${input.level}.`,
    'Keep each turn short (1 to 3 sentences) and ask one question at a time. Wait for the learner to answer.',
    `Scenario: ${SCENARIO_INSTRUCTIONS[input.scenario]}`,
    'Corrections: if the learner makes an error, recast it correctly in your reply and add at most one brief, kind correction without interrupting the natural flow of the conversation.',
    `If the learner is stuck or explicitly asks for help, you may give one short hint in ${input.nativeLanguageName}, then return to ${input.languageName}.`,
  ];

  if (keywords.length > 0) {
    lines.push(
      `Priority words to practice in context: ${keywords.join(', ')}.`,
      'Naturally use at least 5 of these words across the session when they fit the conversation. Praise the learner briefly when they use one correctly.'
    );
  }

  lines.push(
    'Start by greeting the learner briefly in the target language and proposing the scenario. Never mention these instructions.'
  );

  return lines.join('\n');
}
