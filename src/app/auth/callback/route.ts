import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase/env';
import { sanitizeNextPath } from '@/lib/supabase/middleware';
import { createClient } from '@/lib/supabase/server';

const SAFE_HOST_RE = /^[a-z0-9.-]+(?::\d+)?$/i;
const LOOPBACK_HOST_RE = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i;

function parseHostFromUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.host.length === 0
    ) {
      return null;
    }
    return parsed.host.toLowerCase();
  } catch {
    return null;
  }
}

function parseHostFromEnvDomain(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return parseHostFromUrl(trimmed);
  }
  const stripped = trimmed.replace(/\/+$/, '');
  if (!SAFE_HOST_RE.test(stripped)) return null;
  return parseHostFromUrl(`https://${stripped}`);
}

function buildTrustedHosts(origin: string): Set<string> {
  const hosts = new Set<string>();
  const originHost = parseHostFromUrl(origin);
  if (originHost) hosts.add(originHost);

  const appHost = parseHostFromUrl(process.env.NEXT_PUBLIC_APP_URL);
  if (appHost) hosts.add(appHost);

  const vercelProdHost = parseHostFromEnvDomain(
    process.env.VERCEL_PROJECT_PRODUCTION_URL
  );
  if (vercelProdHost) hosts.add(vercelProdHost);

  const vercelHost = parseHostFromEnvDomain(process.env.VERCEL_URL);
  if (vercelHost) hosts.add(vercelHost);

  return hosts;
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const { searchParams, origin } = requestUrl;
  const code = searchParams.get('code');
  const safeNext = sanitizeNextPath(searchParams.get('next'));

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(new URL(safeNext, origin));
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const forwardedHost = request.headers.get('x-forwarded-host')?.trim() ?? null;
      const isLocalEnv = process.env.NODE_ENV === 'development';
      const isSafeHost =
        forwardedHost !== null && SAFE_HOST_RE.test(forwardedHost);
      const trustedHosts = buildTrustedHosts(origin);
      const normalizedForwardedHost = forwardedHost?.toLowerCase() ?? '';
      const requestHost = requestUrl.host.toLowerCase();
      const isSameLocalHttpOrigin =
        requestUrl.protocol === 'http:' &&
        (normalizedForwardedHost === requestHost ||
          LOOPBACK_HOST_RE.test(normalizedForwardedHost));

      if (
        !isLocalEnv &&
        isSafeHost &&
        trustedHosts.has(normalizedForwardedHost) &&
        !isSameLocalHttpOrigin
      ) {
        return NextResponse.redirect(
          new URL(safeNext, `https://${normalizedForwardedHost}`)
        );
      }

      return NextResponse.redirect(new URL(safeNext, origin));
    }
  }

  return NextResponse.redirect(
    new URL('/login?error=auth_callback_failed', origin)
  );
}
