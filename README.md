# Vocaverso (`AprendeHoy`)

**Vocaverso** es una plataforma web minimalista (PWA) para aprender cualquier idioma leyendo textos reales, escuchando narración neuronal gratuita con **MS Edge TTS** y consolidando vocabulario con repetición espaciada **SM-2**. Todo el núcleo (lector, TTS, SRS, estadísticas) funciona sin IA; el **Teacher Virtual** es opcional y usa una clave gratuita de Google AI Studio (Gemini Live) que nunca llega al navegador.

## Características principales

- **Inicio y estadísticas detalladas (`/dashboard`):** rangos `7d | 30d | 90d`, KPIs, gráficos **Recharts** (minutos reales diarios y palabras acumuladas), tasa de retención SRS y lista *En aprendizaje ahora*.
- **Biblioteca de lecturas (`/texts`):** importación desde **URL** (`@mozilla/readability` + `linkedom` con protección anti-SSRF), subida de archivos **`.txt` y `.srt` (subtítulos)** y pegado manual por nivel CEFR (`A1`–`C2`).
- **Lector interactivo (`/texts/[id]`):** segmentación con `Intl.Segmenter` (japonés, chino, tailandés), soporte automático `dir="rtl"` (árabe, hebreo), **Focus Mode**, selección de frases, caché de traducciones gratuitas (**MyMemory** + **Free Dictionary API**) + edición manual de traducción/nota, atajos `1 / 2 / 3` y heartbeat de lectura cada 30s.
- **Audio neuronal gratuito (`MS Edge TTS`):** generación MP3 cacheada en **Supabase Storage** (`tts-audio`), controles `Play/Pause`, `±10s`, velocidad `0.75x–1.5x`, botón **Reintentar audio** y respaldo `Web Speech API`.
- **Repaso SRS (`/review`):** tarjetas interactivas SM-2 (`Espacio`, `1–4`) con actualización en vivo del badge del sidebar y exportación a **CSV / Anki (`.tsv`)**.
- **Modo claro / modo oscuro + PWA:** paleta minimalista naranja y gris (`#F97316` / `#F5F5F4` / `#0F0F11`), `manifest.ts`, `public/sw.js` (caché offline de audio y tarjetas de repaso) y página `/offline`.
- **Zona horaria por estudiante:** rachas, cuotas diarias y estadísticas usan el día local del usuario (configurable en Ajustes), no UTC.
- **Landing pública y SEO:** portada en `/` con `robots.ts` y `sitemap.ts`; las rutas privadas quedan fuera de indexación.
- **Centro de Tutoriales (`/tutoriales`):** hub con buscador y 8 guías detalladas paso a paso.

## Stack tecnológico

- **Framework:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Base de datos, Auth y Storage:** Supabase (PostgreSQL + RLS, `@supabase/ssr`, bucket `tts-audio`)
- **Audio TTS:** `msedge-tts` (sin API key)
- **Diccionario / Traducción:** caché PostgreSQL + MyMemory API + Free Dictionary API
- **Extracción de artículos:** `@mozilla/readability` + `linkedom`
- **Gráficos e iconos:** `recharts` + `lucide-react`
- **Validación y pruebas:** `zod` + `vitest`

## Inicio rápido local

```bash
# 1. Instalar dependencias
npm install

# 2. (Opcional) Configurar Supabase — sin .env.local funciona en Modo Demostración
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
| [07-despliegue-vercel.md](./docs/07-despliegue-vercel.md) | Guía completa de despliegue mediante **Vercel CLI**, Supabase Auth y PWA. |
| Migraciones | Aplica `supabase/migrations/0001…0003` en orden: 0003 alinea cuotas, cierra la escritura cliente de `vocabulary_terms`, añade `profiles.timezone`, `text_terms` e índices trigram. |
