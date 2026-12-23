import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireApiUser } from '@/lib/apiHelpers';
import {
  getCurriculumState,
  recordMissionEvaluation,
} from '@/lib/data/gamification';
import { generateAiJson } from '@/lib/geminiText';
import { resolveUserAiConfig } from '@/lib/userAiConfig';
import {
  computeMissionRewards,
  getCurriculumMissionById,
} from '@/lib/teacherCurriculum';

const evaluateSchema = z.object({
  missionId: z.string().trim().min(1).max(40),
  transcript: z
    .array(
      z.object({
        role: z.enum(['user', 'teacher']),
        text: z.string().trim().min(1).max(800),
      })
    )
    .min(1)
    .max(120),
});

const aiEvalSchema = z.object({
  criteriaMet: z.tuple([z.boolean(), z.boolean(), z.boolean()]),
  feedbackSummary: z.string().min(1).max(320),
});

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (auth.errorResponse) return auth.errorResponse;

    const payload = evaluateSchema.parse(await request.json());
    const mission = getCurriculumMissionById(payload.missionId);
    if (!mission) {
      return NextResponse.json(
        { error: 'Misión del currículo no encontrada.' },
        { status: 404 }
      );
    }

    const userTurns = payload.transcript.filter((line) => line.role === 'user');
    const transcriptText = payload.transcript
      .map((line) => `${line.role === 'user' ? 'ALUMNO' : 'TEACHER'}: ${line.text}`)
      .join('\n')
      .slice(0, 4000);

    const prompt = [
      'Evalúa si el alumno cumplió los 3 criterios observables de esta misión de voz.',
      `Misión: "${mission.title}" (CEFR ${mission.cefr})`,
      `Criterio 1: ${mission.criteria[0]}`,
      `Criterio 2: ${mission.criteria[1]}`,
      `Criterio 3: ${mission.criteria[2]}`,
      '',
      'Transcripción:',
      transcriptText,
      '',
      'Devuelve JSON estricto con:',
      '- criteriaMet: [boolean, boolean, boolean] (uno por cada criterio)',
      '- feedbackSummary: resumen breve y alentador en español (máximo 2 frases)',
    ].join('\n');

    const aiConfig = await resolveUserAiConfig(auth.user.id, auth.user.email);
    const aiResult = await generateAiJson(
      {
        prompt,
        schema: aiEvalSchema,
        temperature: 0.2,
        maxOutputTokens: 280,
        timeoutMs: 6_000,
      },
      aiConfig
    );

    let criteriaMet: [boolean, boolean, boolean];
    let feedbackSummary: string;
    let source: 'gemini' | 'fallback';

    if (aiResult.ok) {
      criteriaMet = aiResult.data.criteriaMet;
      feedbackSummary = aiResult.data.feedbackSummary;
      source = 'gemini';
    } else {
      // Deterministic fallback based on learner participation turns
      const totalWords = userTurns
        .map((t) => t.text.split(/\s+/).filter(Boolean).length)
        .reduce((a, b) => a + b, 0);
      criteriaMet = [
        userTurns.length >= 1,
        userTurns.length >= 2 && totalWords >= 8,
        userTurns.length >= 3 && totalWords >= 16,
      ];
      feedbackSummary =
        userTurns.length >= 2
          ? 'Buena práctica de voz. Repite la misión o avanza al siguiente reto para ganar más Vocas.'
          : 'Participación muy breve. Intenta responder al menos 2 turnos para completar los criterios.';
      source = 'fallback';
    }

    const metCount = criteriaMet.filter(Boolean).length;
    const stateBefore = await getCurriculumState(auth.user.id);
    const alreadyCompleted = stateBefore.progress.some(
      (p) => p.missionId === mission.id && p.status === 'completed'
    );

    const rewards = computeMissionRewards(mission, metCount, alreadyCompleted);

    const persisted = await recordMissionEvaluation({
      userId: auth.user.id,
      mission,
      completed: rewards.completed,
      score: rewards.score,
      stars: rewards.stars,
      coinsAwarded: rewards.coinsAwarded,
      xpAwarded: rewards.xpAwarded,
    });

    return NextResponse.json({
      missionId: mission.id,
      completed: rewards.completed,
      score: rewards.score,
      stars: rewards.stars,
      criteriaMet,
      feedbackSummary,
      coinsAwarded: rewards.coinsAwarded + persisted.bonusCoins,
      xpAwarded: rewards.xpAwarded,
      unitBadgeEarned: persisted.unitBadgeEarned,
      wallet: persisted.wallet,
      persisted: persisted.persisted,
      source,
    });
  } catch (error) {
    return handleApiError(error, 'No se pudo evaluar la misión del Teacher.');
  }
}
