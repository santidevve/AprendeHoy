# Vocaverso — Sistema de Diseño (`impeccable`)

Este documento define la identidad visual y las reglas de calidad de interfaz de **Vocaverso**, siguiendo los principios de refinamiento de `impeccable` (`pbakaus/impeccable`).

## Identidad y Principios

- **Menos, pero mejor (*Refinement preserves*):** paleta cálida minimalista **naranja y gris** (`#F97316`, `#EA580C`, piedra/carbón neutro) tanto en modo claro como oscuro.
- **Idioma:** toda la interfaz en español natural y conciso.
- **Accesibilidad:** contraste AA mínimo, `focus-visible:ring` unificado naranja suave, `tabular-nums` en métricas/contadores, `htmlFor`/`id` en campos y respeto estricto a `prefers-reduced-motion`.

## Modos por superficie

| Modo | Rutas | Prioridad de diseño |
|---|---|---|
| **Persuade** | `/` | Jerarquía tipográfica editorial clara, valor inmediato, un solo CTA primario inequívoco. |
| **Operate** | `/dashboard`, `/texts`, `/review`, `/teacher`, `/settings`, `/login` | Escaneabilidad rápida, consistencia de controles, cero desborde a ~390px, estados *hover/focus/active* táctiles. |
| **Read** | `/texts/[id]`, `/tutoriales` | Medida confortable (`max-w-[70ch]`), interlineado calmo, controles discretos fuera del camino de lectura. |

## Tokens principales (`src/app/globals.css`)

- **Acento de marca:** `--accent-primary` (`#F97316`), `--accent-hover` (`#EA580C`), `--accent-soft-bg`, `--accent-soft-border`.
- **Superficies:** `--bg-canvas` (`#F5F5F4` claro / `#0F0F11` oscuro), `--bg-card` (`#FFFFFF` / `#18181B`), `--bg-subtle` (`#F4F4F5` / `#27272A`).
- **Texto:** `--text-primary`, `--text-secondary`, `--text-muted`, `--text-faint`.
- **Dominio 1–5 en Lector:** `.word-mastery-1` a `.word-mastery-5` en escala progresiva gris → naranja suave → transparente.

## Anti-patrones prohibidos

- Sin texto con relleno degradado (*gradient text*) en titulares.
- Sin *pills* con punto pulsante encima de `<h1>`.
- Sin bordes neón ni acentos morados en modo oscuro.
- Sin *glassmorphism* gratuito ni fondos de rejilla decorativos.
- Sin tarjetas anidadas en 3 o más niveles.
- Exactamente un `<h1>` por página.
