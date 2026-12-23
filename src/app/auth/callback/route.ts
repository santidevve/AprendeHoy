import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import {
  getSupabaseAnonKey,
  getSupabaseUrl,
  isSupabaseConfigured,
} from '@/lib/supabase/env';
import { sanitizeNextPath } from '@/lib/supabase/middleware';

const SAFE_HOST_RE = /^[a-z0-9.-]+(?::\d+)?$/i;
const LOOPBACK_HOST_RE = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i;

export type SafeAuthErrorCode =
  | 'provider_disabled'
  | 'expired_link'
  | 'access_denied'
  | 'auth_callback_failed';

export function mapAuthCallbackErrorCode(
  error: string | null,
  errorDescription: string | null
): SafeAuthErrorCode {
  const combined = `${error ?? ''} ${errorDescription ?? ''}`.toLowerCase();
  if (
    combined.includes('provider is not enabled') ||
    combined.includes('unsupported provider')
  ) {
    return 'provider_disabled';
  }
  if (
    combined.includes('otp_expired') ||
    combined.includes('expired') ||
    combined.includes('link is invalid')
  ) {
    return 'expired_link';
  }
  if (combined.includes('access_denied')) {
    return 'access_denied';
  }
  return 'auth_callback_failed';
}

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

export function resolveCallbackRedirectUrl(
  request: NextRequest,
  safeNext: string
): URL {
  const requestUrl = new URL(request.url);
  const { origin } = requestUrl;
  const forwardedHost = request.headers.get('x-forwarded-host')?.trim() ?? null;
  const isLocalEnv = process.env.NODE_ENV === 'development';
  const isSafeHost = forwardedHost !== null && SAFE_HOST_RE.test(forwardedHost);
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
    return new URL(safeNext, `https://${normalizedForwardedHost}`);
  }

  return new URL(safeNext, origin);
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const { searchParams, origin } = requestUrl;
  const code = searchParams.get('code');
  const oauthError = searchParams.get('error');
  const oauthErrorDesc = searchParams.get('error_description');
  const safeNext = sanitizeNextPath(searchParams.get('next'));

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(new URL(safeNext, origin));
  }

  if (oauthError) {
    const errorCode = mapAuthCallbackErrorCode(oauthError, oauthErrorDesc);
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(errorCode)}`, origin)
    );
  }

  if (code) {
    const targetUrl = resolveCallbackRedirectUrl(request, safeNext);
    const pendingCookies: Array<{
      name: string;
      value: string;
      options: Parameters<NextResponse['cookies']['set']>[2];
    }> = [];

    const supabase = createServerClient(getSupabaseUrl(), getSupabaseAnonKey(), {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach((cookie) => {
            pendingCookies.push(cookie);
          });
        },
      },
    });

    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const response = NextResponse.redirect(targetUrl);
      pendingCookies.forEach(({ name, value, options }) => {
        response.cookies.set(name, value, options);
      });
      return response;
    }

    const errorCode = mapAuthCallbackErrorCode(error.name, error.message);
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(errorCode)}`, origin)
    );
  }

  return NextResponse.redirect(
    new URL('/login?error=auth_callback_failed', origin)
  );
}
