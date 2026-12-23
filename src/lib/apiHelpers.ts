import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { getCurrentUser } from '@/lib/data/repository';
import { RateLimitError } from '@/lib/rateLimit';
import { UrlImportError } from '@/lib/urlImporter';
import type { AppUser } from '@/types/domain';

export async function requireApiUser(): Promise<
  { user: AppUser; errorResponse?: never } | { user?: never; errorResponse: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Debes iniciar sesión para realizar esta acción.' },
        { status: 401 }
      ),
    };
  }
  return { user };
}

export function handleApiError(error: unknown, fallbackMessage = 'Error interno del servidor.') {
  if (error instanceof RateLimitError) {
    return NextResponse.json(
      { error: error.message, quota: error.quota },
      { status: 429 }
    );
  }
  if (error instanceof UrlImportError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof ZodError) {
    const first = error.issues[0];
    return NextResponse.json(
      { error: first?.message || 'Datos de entrada inválidos.', issues: error.issues },
      { status: 400 }
    );
  }
  const message = error instanceof Error ? error.message : fallbackMessage;
  console.error(
    '[api] Unhandled error:',
    error instanceof Error ? error.stack : error
  );
  return NextResponse.json({ error: message || fallbackMessage }, { status: 500 });
}
