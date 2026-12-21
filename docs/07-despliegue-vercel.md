# 07 · Despliegue en Vercel mediante Vercel CLI y Configuración de PWA

## Requisitos previos

1. Proyecto creado en **Supabase** con la migración [`supabase/migrations/0001_initial_schema.sql`](../supabase/migrations/0001_initial_schema.sql) ejecutada desde **SQL Editor** o `supabase db push`.
2. Bucket privado **`tts-audio`** creado en **Supabase → Storage** (si no se creó con la migración).
3. Cuenta en **Vercel** y **Node.js 20+**.

## Variables de entorno (solo 3 obligatorias, cero API keys de IA)

| Variable | Obligatoria | Descripción |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Sí | URL de tu proyecto Supabase (`https://xxx.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Sí | Clave pública `anon` de Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | Sí | Clave privada `service_role` (solo servidor, para Storage `tts-audio`). |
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
vercel env add MYMEMORY_EMAIL production   # opcional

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

## Verificación de la PWA en producción

1. Abre `https://tu-dominio.vercel.app/manifest.webmanifest` y confirma `name: "Vocaverso"`, `theme_color: "#F97316"` y los iconos en `/icons/*`.
2. En Chrome DevTools → **Application → Service Workers**, verifica que `/sw.js` está activo y en estado *activated and is running*.
3. Marca la casilla **Offline** en DevTools y recarga: las páginas visitadas deben abrirse desde caché y las rutas no cacheadas deben mostrar `/offline`.
4. En **Configuración → Instalar Vocaverso (PWA)** o desde el ícono de la barra del navegador, instala la app en escritorio o móvil.
