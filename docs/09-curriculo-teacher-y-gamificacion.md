# 09 · Currículo de voz del Teacher Virtual, Vocas y Gamificación

Este documento describe el modo **Currículo** (estilo roadmap vertical de voz) del **Teacher Virtual**, la moneda interna **Vocas**, el sistema de premios y el ranking por XP.

## Fundamento pedagógico

El currículo incluye **4 unidades (CEFR A1 → B2)** y **16 misiones cortas de conversación por voz** (4 misiones por unidad). Cada misión está redactada como un objetivo observable **Can-Do** y cuenta con **3 criterios concretos** alineados con:

- **CEFR Companion Volume (2020)** — Descriptores de interacción oral, transacción y argumentación.
- **ACTFL Can-Do Statements (2024)** — Tareas comunicativas evaluables en tiempo real.
- **Oxford 3000 / 5000** — Léxico de alta frecuencia por nivel y dominio cotidiano/laboral.

### Progresión libre

Por diseño de producto, **los 16 nodos están abiertos desde el primer día** (`unlockMode: "free"`). El usuario puede elegir cualquier misión de A1 a B2 según su nivel real o alternar en cualquier momento entre **Modo Libre**, **Currículo** y **Premios & Ranking**.

## Moneda interna: Vocas y XP

- **Recompensa por misión:** al finalizar una conversación de voz iniciada desde el currículo, `POST /api/teacher/evaluate-mission` evalúa los 3 criterios contra la transcripción (usando `gemini-3.5-flash-lite` y respaldo heurístico determinista si no hay clave o falla la red).
- **Criterio de aprobación:** cumplir **2 o 3 criterios** marca la misión como completada (`2★` = 75 % de la recompensa; `3★` = 100 %). Repetir una misión completada otorga un pequeño bonus de práctica (`+5 Vocas`, `+15 XP`).
- **Insignia de unidad:** completar las 4 misiones de una unidad desbloquea su insignia y un bonus automático de Vocas.

## Catálogo inicial de premios

| Premio | Coste | Tipo |
|---|---|---|
| **Protector de racha** | `100 Vocas` | Consumible (congela la racha 1 día) |
| **Evaluación / Salto de unidad** | `50 Vocas` | Acceso rápido a evaluación de unidad |
| **Insignia de graduado por unidad** | Automática | Recompensa al completar las 4 misiones |

## Endpoints nuevos

- `GET /api/teacher/curriculum` — Devuelve unidades, progreso del usuario, billetera de **Vocas**, insignias desbloqueadas y catálogo de premios.
- `POST /api/teacher/evaluate-mission` — Evalúa los 3 criterios de una misión con IA (o heurística) y otorga estrellas (`0–3★`), **Vocas** y **XP**.
- `POST /api/rewards/claim` — Valida el saldo de **Vocas** y canjea un premio.
- `GET /api/leaderboard?period=weekly|all` — Ranking de XP (sin exponer correos electrónicos).

## Migración de base de datos

La persistencia en Supabase se define de forma aditiva en [`supabase/migrations/0004_curriculum_and_gamification.sql`](../supabase/migrations/0004_curriculum_and_gamification.sql) con políticas **RLS** por `auth.uid()` para `user_wallets`, `teacher_mission_progress`, `teacher_xp_events` y `user_rewards`. Mientras no se aplique la migración, los endpoints degradan de forma segura sin romper la app.
