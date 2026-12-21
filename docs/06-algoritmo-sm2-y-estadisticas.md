# 06 · Algoritmo SM-2, Estadísticas y Exportación

## Repetición Espaciada SM-2 (`src/lib/sm2.ts`)

Cada tarjeta en estado `learning` almacena `ease_factor` (inicial `2.5`), `interval_days`, `repetitions` y `next_review_at`.

### Mapeo de calificaciones UI (1–4)

| Botón UI | Tecla | Calidad SM-2 (`q`) | Efecto en intervalo |
|---|---|---|---|
| **Otra vez** | `1` | `0` | Reinicia `repetitions = 0`, reprograma en 10 min (`<1d`), reduce `ease_factor` (mínimo `1.3`). |
| **Difícil** | `2` | `3` | Crecimiento conservador (`1d` → `3d` → `interval * 1.2`). |
| **Bien** | `3` | `4` | Curva estándar SM-2 (`1d` → `6d` → `interval * ease_factor`). |
| **Fácil** | `4` | `5` | Crecimiento acelerado (`4d` → `7d` → `interval * ease_factor * 1.3`) y aumenta `ease_factor`. |

### Promoción automática a `known`

Cuando una tarjeta alcanza `repetitions >= 4` y `interval_days >= 21` tras un repaso correcto, `POST /api/review/[id]` actualiza automáticamente su estado a `known` y registra `learned_at`.

## Estadísticas y Heartbeat (`src/lib/stats.ts`)

- **Heartbeat de lectura:** Mientras `/texts/[id]` está visible, envía `POST /api/texts/[id]/heartbeat` cada 30 segundos sumando tiempo real en `daily_study_logs.reading_seconds` y actualizando `last_read_progress`.
- **Racha diaria (`streak_days`):** Cuenta días consecutivos con al menos 60 segundos totales de estudio o 1 repaso SRS completado.
- **Retención SRS:** Porcentaje de registros en `review_logs` con `quality >= 2` dentro del rango seleccionado (`7d`, `30d` o `90d`).
- **Curva de palabras acumuladas:** Reconstruye día a día el total histórico de palabras marcadas como `known`.

## Exportación CSV y Anki TSV (`src/lib/exportVocab.ts`)

- `GET /api/vocabulary/export?format=csv` genera CSV UTF-8 con BOM (acentos perfectos en Excel/Google Sheets).
- `GET /api/vocabulary/export?format=tsv` genera un archivo tabulado compatible con Anki (`#separator:tab`, columnas `Front`, `Back`, `Phonetic`, `Example`, `Note`, `Tags`).
- Incluye sanitización contra inyección de fórmulas (`=`, `+`, `-`, `@`) al inicio de celda.
