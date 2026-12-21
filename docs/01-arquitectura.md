# 01 · Arquitectura del Sistema

## Visión general

**Vocaverso** está construido sobre **Next.js App Router** con separación estricta entre **Server Components** (carga inicial autenticada, metadatos SEO, lectura directa de base de datos), **Route Handlers** (`src/app/api/*`) y **Client Components** interactivos (lector, reproductor MP3, tarjetas SRS, gráficos Recharts y modales).

```mermaid
flowchart LR
    Browser["Navegador / PWA (React Client)"] <--> RSC["Next.js Server Components"]
    Browser <--> API["Route Handlers (/api/*)"]
    RSC --> Repo["src/lib/data/repository.ts"]
    API --> Repo
    API --> Url["src/lib/urlImporter.ts"]
    API --> Dict["src/lib/dictionary.ts"]
    API --> Tts["src/lib/edgeTts.ts"]
    Repo -->|"Supabase configurado"| Supa[("Supabase PostgreSQL + Auth + Storage")]
    Repo -->|"Sin env vars"| Demo[("DemoStore en memoria")]
```

## Capa de acceso a datos dual (`src/lib/data/`)

- `src/lib/data/repository.ts`: punto único de acceso a datos usado por Server Components y APIs.
- Si `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` están definidos, opera contra **Supabase** respetando **Row Level Security (RLS)** y **Supabase Storage**.
- Si no hay variables configuradas (por ejemplo, desarrollo local sin credenciales o previsualización rápida), cae automáticamente a `src/lib/data/demoStore.ts` con datos iniciales en inglés, japonés (`Intl.Segmenter`) y árabe (`RTL`).

## Estructura de directorios

- `src/app/(app)/`: rutas principales envueltas por `AppShell` (`dashboard`, `texts`, `texts/[id]`, `review`, `settings`, `tutoriales`, `tutoriales/[slug]`).
- `src/app/login/`, `src/app/auth/callback/`, `src/app/offline/`, `src/app/manifest.ts`: autenticación, PWA y fallback sin conexión.
- `src/app/api/`: 14 endpoints REST validados con `zod`.
- `src/lib/`: módulos puros de dominio (`sm2`, `tokenizer`, `subtitleParser`, `urlImporter`, `dictionary`, `edgeTts`, `rateLimit`, `stats`, `exportVocab`, `tutorials`).
- `src/components/`: `AppShell`, `ThemeProvider`, `PwaRegistrar` y vistas cliente modulares.

## Sistema de temas (Naranja y Gris Minimalista)

Todos los colores se centralizan como variables CSS en `src/app/globals.css` (`:root` y `.dark`), evitando parpadeos al cargar mediante un script inline en `src/app/layout.tsx` sincronizado con `localStorage` (`vocaverso-theme`) y `profiles.theme`.
