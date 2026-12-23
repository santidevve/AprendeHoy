# 07 · Despliegue en Vercel mediante Vercel CLI y Configuración de PWA

## Requisitos previos

1. Proyecto creado en **Supabase** con las migraciones [`0001`–`0003`](../supabase/migrations/) ejecutadas en orden desde **SQL Editor** o `supabase db push`.
2. Bucket privado **`tts-audio`** creado en **Supabase → Storage** (si no se creó con la migración).
3. Cuenta en **Vercel** y **Node.js 20+**.

## Variables de entorno

| Variable | Obligatoria | Descripción |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Sí | URL de tu proyecto Supabase (`https://xxx.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Sí | Clave pública `anon` de Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | Sí | Clave privada `service_role` (solo servidor, para Storage `tts-audio`). |
| `GEMINI_API_KEY` | Opcional | Clave gratuita de **Google AI Studio** (solo servidor). Habilita Teacher Virtual (`gemini-live-1`), misiones/feedback IA y análisis/limpieza de textos al importar (`gemini-3.5-flash-lite`). |
| `GEMINI_LANG_MODEL` | Opcional | Modelo de texto de Gemini (por defecto `gemini-3.5-flash-lite`). |
| `GEMINI_LIVE_MODEL` | Opcional | Modelo de voz en vivo de Gemini (por defecto `gemini-live-1`). |
| `MYMEMORY_EMAIL` | Opcional | Email para ampliar cuota gratuita de MyMemory API de 5.000 a 50.000 chars/día. |

## Despliegue paso a paso con Vercel CLI

```bash
# 1. Instalar Vercel CLI globalmente e iniciar sesión
npm i -g vercel
vercel login

# 2. Vincular el directorio local (AprendeHoy) a un proyecto de Vercel
vercel link

# 3. Cargar variables de entorno para producción (y preview si lo deseas)
vercel env add NEXT_PUBLIC_SUPABASE_URL production
vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production
vercel env add SUPABASE_SERVICE_ROLE_KEY production
vercel env add GEMINI_API_KEY production     # opcional (Google AI Studio)
vercel env add MYMEMORY_EMAIL production     # opcional

# 4. Verificación local antes de publicar
npm run lint
npm run typecheck
npm test
npm run build

# 5. Despliegue de vista previa (Preview URL)
vercel

# 6. Despliegue a producción
vercel --prod
```

## Configuración obligatoria en Supabase Auth tras el despliegue

En **Supabase Dashboard → Authentication → URL Configuration**:

- **Site URL:** `https://tu-dominio.vercel.app`
- **Redirect URLs:** añade `https://tu-dominio.vercel.app/auth/callback` y `http://localhost:3000/auth/callback`

### Inicio de sesión con Google (OAuth nativo de Supabase)

Vocaverso usa **Google OAuth nativo en Supabase Auth** (sin Firebase). Para habilitar el botón **«Continuar con Google»** en `/login`:

1. En **Google Cloud Console → APIs & Services → Credentials**, crea un **OAuth 2.0 Client ID** (tipo *Web application*).
2. Añade como **Authorized redirect URI** la URL de callback de tu proyecto Supabase:
   `https://<tu-project-ref>.supabase.co/auth/v1/callback`
3. En **Supabase Dashboard → Authentication → Providers → Google**, activa el proveedor y pega el **Client ID** y **Client Secret**.
4. Asegúrate de que `https://tu-dominio.vercel.app/auth/callback` esté en **Redirect URLs**.

### Migración opcional de currículo y gamificación (`0004`)

Para persistir monedas **Vocas**, progreso de las 16 misiones de voz y el ranking en producción, ejecuta también `supabase/migrations/0004_curriculum_and_gamification.sql` en el SQL Editor de Supabase. Mientras no se ejecute, la app funciona en modo degradado seguro sin errores.

## Verificación de la PWA en producción

1. Abre `https://tu-dominio.vercel.app/manifest.webmanifest` y confirma `name: "Vocaverso"`, `theme_color: "#F97316"` y los iconos en `/icons/*`.
2. En Chrome DevTools → **Application → Service Workers**, verifica que `/sw.js` está activo y en estado *activated and is running*.
3. Marca la casilla **Offline** en DevTools y recarga: las páginas visitadas deben abrirse desde caché y las rutas no cacheadas deben mostrar `/offline`.
4. En **Configuración → Instalar Vocaverso (PWA)** o desde el ícono de la barra del navegador, instala la app en escritorio o móvil.
