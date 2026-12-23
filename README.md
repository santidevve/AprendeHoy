<div align="center">
  <img src="./public/images/vocaverso-globe.svg" alt="Globo terráqueo de Vocaverso" width="96" height="96" />
  <h1>Vocaverso</h1>
  <p><strong>Aprende idiomas leyendo textos reales, escuchando audio neuronal gratuito y hablando con un Teacher Virtual.</strong></p>
  <p>
    <a href="https://vocaverso.vercel.app"><img src="https://img.shields.io/badge/Demo-vocaverso.vercel.app-F97316?style=flat-square&logo=vercel&logoColor=white" alt="Demo en Vercel" /></a>
    <a href="https://github.com/santidevve/AprendeHoy/releases/latest"><img src="https://img.shields.io/badge/Release-v1.0.0-EA580C?style=flat-square" alt="Release v1.0.0" /></a>
    <a href="https://github.com/santidevve/AprendeHoy/actions"><img src="https://img.shields.io/github/actions/workflow/status/santidevve/AprendeHoy/ci.yml?branch=main&label=CI&style=flat-square" alt="CI Status" /></a>
    <img src="https://img.shields.io/badge/Next.js-16-18181B?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/PWA-Offline%20Ready-2563EB?style=flat-square" alt="PWA Ready" />
  </p>
</div>

**Vocaverso** (`AprendeHoy`) es una plataforma web minimalista (PWA) para aprender cualquier idioma leyendo textos reales, escuchando narración neuronal gratuita con **MS Edge TTS** y consolidando vocabulario con repetición espaciada **SM-2**. Todo el núcleo (lector, TTS, SRS, estadísticas) funciona sin IA; el **Teacher Virtual** y el análisis inteligente al importar son opcionales y usan una clave gratuita de Google AI Studio que nunca llega al navegador.

## Características principales

- **Inicio y estadísticas detalladas (`/dashboard`):** rangos `7d | 30d | 90d`, KPIs, gráficos **Recharts** (minutos reales diarios y palabras acumuladas), tasa de retención SRS, lista *En aprendizaje ahora* y tarjeta de apoyo voluntario con **QR de Binance Pay**.
- **Biblioteca de lecturas (`/texts`):** importación desde **URL** (`@mozilla/readability` + `linkedom` con protección anti-SSRF), subida de archivos **`.txt` y `.srt` (subtítulos)** y pegado manual por nivel CEFR (`A1`–`C2`). Análisis opcional con **Google AI Studio (`gemini-3.5-flash-lite`)** al importar: detección de idioma (sugerencia de 1 clic sin sobrescribir), nivel CEFR estimado, título sugerido, resumen breve en español, palabras clave y limpieza opcional de saltos de línea rotos.
- **Lector interactivo (`/texts/[id]`):** segmentación con `Intl.Segmenter` (japonés, chino, tailandés), soporte automático `dir="rtl"` (árabe, hebreo), **Focus Mode**, toggle **`Priorizar`** con Top 8 de palabras clave, **menú flotante de dominio `1–5`** sincronizado con el `WordDrawer` (atajos `1–5` y `Escape`), selección de frases, caché de traducciones gratuitas (**MyMemory** + **Free Dictionary API**) + edición manual de traducción/nota, y heartbeat de lectura cada 30s.
- **Teacher Virtual (`/teacher`):** práctica oral bidireccional en tiempo real con **Gemini Live (`gemini-live-1`)** vía tokens efímeros (la `GEMINI_API_KEY` nunca llega al navegador), **misiones dinámicas de 3 pasos generadas por IA**, palabras objetivo editables antes de iniciar, **corrección inmediata**, checklist en vivo, botones de ayuda (**`Más lento`**, **`Repite`**, **`Pista (ES)`**, **`Pista (simple)`**) y **feedback de IA al finalizar** (errores clave + frases recomendadas con 1 clic a **Repaso SRS**).
- **Audio neuronal gratuito (`MS Edge TTS`):** generación MP3 cacheada en **Supabase Storage** (`tts-audio`), controles `Play/Pause`, `±10s`, velocidad `0.75x–1.5x`, botón **Reintentar audio** y respaldo `Web Speech API`.
- **Repaso SRS (`/review`):** tarjetas interactivas SM-2 (`Espacio`, `1–4`) ordenadas por prioridad o fecha (`sort=priority|due`), actualización en vivo del badge del sidebar y exportación a **CSV / Anki (`.tsv`)**.
- **Modo claro / modo oscuro + PWA:** paleta minimalista naranja y gris (`#F97316` / `#F5F5F4` / `#0F0F11`), `manifest.ts`, `public/sw.js` (caché offline de audio y tarjetas de repaso) y página `/offline`.
- **Zona horaria por estudiante:** rachas, cuotas diarias y estadísticas usan el día local del usuario (configurable en Ajustes), no UTC.
- **Landing pública y SEO:** portada en `/` con `robots.ts` y `sitemap.ts`; las rutas privadas quedan fuera de indexación.
- **Centro de Tutoriales (`/tutoriales`):** hub con buscador y 8 guías detalladas paso a paso.

## Stack tecnológico

- **Framework:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Base de datos, Auth y Storage:** Supabase (PostgreSQL + RLS, `@supabase/ssr`, bucket `tts-audio`)
- **IA gratuita (opcional, solo servidor):** Google AI Studio (`gemini-3.5-flash-lite` para análisis de textos, misiones y feedback; `gemini-live-1` para voz con tokens efímeros)
- **Audio TTS:** `msedge-tts` (sin API key)
- **Diccionario / Traducción:** caché PostgreSQL + MyMemory API + Free Dictionary API
- **Extracción de artículos:** `@mozilla/readability` + `linkedom`
- **Gráficos e iconos:** `recharts` + `lucide-react`
- **Validación y pruebas:** `zod` + `vitest`

## Inicio rápido local

```bash
# 1. Instalar dependencias
npm install

# 2. (Opcional) Configurar Supabase y Google AI Studio — sin .env.local funciona en Modo Demostración
cp .env.example .env.local

# 3. Levantar servidor de desarrollo
npm run dev
```

Abre `http://localhost:3000`. Si no configuras variables de Supabase, Vocaverso arranca automáticamente en **Modo Demostración** con lecturas en inglés, japonés y árabe, tarjetas SRS y métricas listas para probar.

### Comandos útiles

```bash
npm run dev        # Servidor de desarrollo
npm run typecheck  # Verificación TypeScript (tsc --noEmit)
npm run lint       # ESLint
npm test           # Tests unitarios con Vitest
npm run build      # Compilación de producción
```

## Documentación técnica (`docs/`)

| Documento | Descripción |
|---|---|
| [01-arquitectura.md](./docs/01-arquitectura.md) | Arquitectura Next.js App Router, DAL dual (Supabase / Demo) y flujo de datos. |
| [02-supabase-y-rls.md](./docs/02-supabase-y-rls.md) | Esquema SQL, índices, políticas RLS, trigger de perfiles y bucket `tts-audio`. |
| [03-api-reference.md](./docs/03-api-reference.md) | Contrato de todos los Route Handlers bajo `/api/*` y validación `zod`. |
| [04-importador-url-y-seguridad.md](./docs/04-importador-url-y-seguridad.md) | Extracción con Readability, protección anti-SSRF y parser `.txt/.srt`. |
| [05-edge-tts-y-audio.md](./docs/05-edge-tts-y-audio.md) | Síntesis MP3 con `msedge-tts`, voces por idioma, caché Storage y fallback. |
| [06-algoritmo-sm2-y-estadisticas.md](./docs/06-algoritmo-sm2-y-estadisticas.md) | Fórmulas SM-2, heartbeat, métricas 7d/30d/90d y exportación CSV/Anki TSV. |
| [07-despliegue-vercel.md](./docs/07-despliegue-vercel.md) | Guía completa de despliegue mediante **Vercel CLI**, variables de entorno, Supabase Auth y PWA. |
| [08-teacher-virtual-e-ia.md](./docs/08-teacher-virtual-e-ia.md) | Teacher Virtual (Gemini Live), misiones dinámicas, feedback post-sesión, análisis IA al importar y dominio `1–5`. |
| [09-curriculo-teacher-y-gamificacion.md](./docs/09-curriculo-teacher-y-gamificacion.md) | Currículo de voz A1–B2 (16 misiones), moneda **Vocas**, premios y ranking XP. |
| Migraciones | Aplica `supabase/migrations/0001…0004` en orden: 0003 alinea cuotas, cierra la escritura cliente de `vocabulary_terms`, añade `profiles.timezone`, `text_terms` e índices trigram; 0004 añade tablas aditivas para currículo, **Vocas**, premios y XP con RLS. |

## Rama principal protegida

La rama `main` está protegida en GitHub mediante **Branch Protection** y [`.github/CODEOWNERS`](./.github/CODEOWNERS):

- **Propietario de código:** `@santidevve`.
- **Revisión obligatoria:** todo Pull Request hacia `main` requiere revisión aprobada del *Code Owner* (`@santidevve`).
- **CI obligatorio:** el check `verify` (`typecheck`, `lint`, `test` y `build`) debe estar en verde antes de fusionar.
- **Sin force-push ni borrado:** `allow_force_pushes: false` y `allow_deletions: false`.

