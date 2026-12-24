# 08 · Teacher Virtual (Gemini Live), Análisis IA de Textos y Dominio 1–5

Este documento resume las funciones impulsadas por **Google AI Studio (capa gratuita)** y la escala de dominio **`1–5`** del lector. Todo el núcleo de **Vocaverso** sigue funcionando sin `GEMINI_API_KEY` gracias a *fallbacks* determinísticos locales.

## 1. Helper compartido (`src/lib/geminiText.ts`)

- Llama a `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` con la cabecera `x-goog-api-key` (nunca expuesta en el navegador).
- Usa `GEMINI_LANG_MODEL` (por defecto `gemini-3.5-flash-lite`), `responseMimeType: 'application/json'`, *timeout* configurable y validación estricta con **Zod**.
- Ante ausencia de clave, *timeout*, HTTP `429` o JSON inválido devuelve `{ ok: false, reason }` para degradar sin errores `500`.

## 2. Teacher Virtual (`/teacher`)

- **Arquitectura segura:** `POST /api/teacher/token` crea un **token efímero** de un solo uso vía `POST /v1beta/auth_tokens` para el modelo `GEMINI_LIVE_MODEL` (por defecto `gemini-live-1`). El navegador se conecta directamente por WebSocket (`src/lib/geminiLiveClient.ts`) con audio PCM `16 kHz` in / `24 kHz` out, *barge-in* y subtítulos en vivo.
- **Misiones dinámicas (`POST /api/teacher/prepare`):** genera un objetivo de 3 pasos adaptado al escenario (`free`, `cafe`, `interview`, `reading`), nivel CEFR y tema opcional, más sugerencias de palabras objetivo. Sin API key usa misiones rotativas locales.
- **Palabras editables antes de empezar:** el usuario puede añadir/quitar palabras o pulsar **«Sugerir»** antes de iniciar la llamada.
- **Corrección inmediata y ayuda en vivo:** el *system prompt* (`src/lib/teacherPrompt.ts`) instruye al Teacher a corregir errores importantes en el momento de forma breve y amable. Durante la sesión hay 4 botones rápidos vía `realtimeInput.text`:
  - **Más lento**
  - **Repite**
  - **Pista (ES)** (breve explicación en español)
  - **Pista (simple)** (paráfrasis básica en el mismo idioma)
- **Checklist en vivo:** detecta en la transcripción del usuario las palabras objetivo usadas (insensible a mayúsculas y acentos).
- **Feedback post-sesión (`POST /api/teacher/feedback`):** al finalizar, analiza la transcripción y muestra hasta 3 errores clave (`Dijiste → Mejor di`), hasta 3 frases nuevas con botón **«Añadir a Repaso SRS»** y una frase motivadora.
- **Límite diario:** protegido con el bucket `live_teacher_sessions` (`50` sesiones/día).

## 3. Procesamiento de textos al importar (`POST /api/texts/analyze`)

Integrado en los 3 modales de `/texts` (URL, archivo `.txt`/`.srt` y pegado manual). En **una sola llamada** a `gemini-3.5-flash-lite` devuelve:
- Idioma detectado (banner de sugerencia con 1 clic **«Cambiar a {Idioma}»** sin sobrescribir).
- Nivel CEFR estimado (`A1`–`C2`, botón **«Usar nivel»**).
- Título sugerido (en archivo/manual, botón **«Aplicar título»**).
- Resumen breve en español (1–2 frases).
- Hasta 8 palabras clave.
- Limpieza opcional de saltos de línea rotos (`formattedText`) para textos ≤ 4.500 caracteres, con guardrail de longitud y botón **«Restaurar original»**.

## 4. Menú flotante de dominio `1–5` en el Lector

- Módulo puro [`src/lib/mastery.ts`](../src/lib/mastery.ts):
  - `1` Nueva (`new`)
  - `2` Reconozco poco (`learning`)
  - `3` Aprendiendo (`learning`)
  - `4` Casi dominada (`learning`)
  - `5` Dominada (`known`)
- Al tocar cualquier palabra en `/texts/[id]` se abre un menú flotante compacto (`1–5`) sincronizado con el `WordDrawer` y los atajos de teclado **`1`–`5`** y **`Escape`**.
- `POST /api/vocabulary/status` persiste el estado canónico en Supabase y el matiz exacto `1–5` se recuerda localmente por idioma (`localStorage`).
