import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth/LoginForm';
import { getCurrentUser } from '@/lib/data/repository';
import {
  getSupabaseAnonKey,
  getSupabaseUrl,
  isSupabaseConfigured,
} from '@/lib/supabase/env';
import { sanitizeNextPath } from '@/lib/supabase/middleware';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Iniciar sesión',
  description:
    'Accede a tu cuenta de Vocaverso o crea una nueva para empezar a leer.',
};

const ERROR_MESSAGES: Record<string, string> = {
  auth_callback_failed:
    'No se pudo completar la autenticación. Intenta iniciar sesión nuevamente.',
  provider_disabled:
    'El inicio de sesión con Google todavía no está habilitado en Supabase.',
  expired_link:
    'El enlace de confirmación expiró o no es válido. Solicita uno nuevo.',
  access_denied:
    'Se canceló o denegó el acceso. Puedes intentarlo de nuevo o entrar con correo.',
};

async function isGoogleOAuthEnabled(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2_500);
  try {
    const baseUrl = getSupabaseUrl().replace(/\/+$/, '');
    const anonKey = getSupabaseAnonKey();
    const res = await fetch(`${baseUrl}/auth/v1/settings`, {
      headers: { apikey: anonKey },
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const settings = (await res.json()) as {
      external?: { google?: boolean };
    };
    return settings.external?.google === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const supabaseConfigured = isSupabaseConfigured();
  const nextPath = sanitizeNextPath(params.next ?? null);

  if (supabaseConfigured) {
    const existingUser = await getCurrentUser();
    if (existingUser) {
      redirect(nextPath);
    }
  }

  const googleOAuthEnabled = supabaseConfigured
    ? await isGoogleOAuthEnabled()
    : false;

  const initialError = params.error
    ? (ERROR_MESSAGES[params.error] ?? 'Ocurrió un error de autenticación.')
    : null;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col items-center justify-center p-4">
      <LoginForm
        supabaseConfigured={supabaseConfigured}
        googleOAuthEnabled={googleOAuthEnabled}
        initialError={initialError}
        nextPath={nextPath}
      />
    </div>
  );
}
