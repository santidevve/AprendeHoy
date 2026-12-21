import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/auth/LoginForm';
import { getCurrentUser } from '@/lib/data/repository';
import { isSupabaseConfigured } from '@/lib/supabase/env';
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
};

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

  const initialError = params.error
    ? (ERROR_MESSAGES[params.error] ?? 'Ocurrió un error de autenticación.')
    : null;

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col items-center justify-center p-4">
      <LoginForm
        supabaseConfigured={supabaseConfigured}
        initialError={initialError}
        nextPath={nextPath}
      />
    </div>
  );
}
