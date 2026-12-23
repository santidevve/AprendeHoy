import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAnonKey, getSupabaseUrl, isSupabaseConfigured } from "./env";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/texts",
  "/review",
  "/settings",
  "/teacher",
] as const;

const PUBLIC_EXACT_OR_PREFIX = [
  "/api",
  "/auth",
  "/tutoriales",
  "/offline",
  "/manifest.webmanifest",
  "/sw.js",
  "/icons",
] as const;

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isProtectedRoute(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix));
}

function isExplicitlyPublicRoute(pathname: string): boolean {
  return PUBLIC_EXACT_OR_PREFIX.some((prefix) => matchesPrefix(pathname, prefix));
}

const ENCODED_CONTROL_CHAR_RE = /%(?:0[0-9a-f]|1[0-9a-f]|7f)/i;
const ENCODED_SLASH_OR_BACKSLASH_RE = /%(?:2f|5c)/i;
const FORBIDDEN_SCHEME_PREFIX_RE =
  /^(?:\/+)?(?:https?|javascript|data|vbscript):/i;

function hasAsciiControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Strict open-redirect sanitizer for `next` query parameters.
 * Rejects protocol-relative paths (`//evil.com`), backslashes, raw/encoded
 * control chars, percent-encoded slashes/backslashes, scheme prefixes,
 * external origins, and `/login` redirect loops. Always falls back to `/dashboard`.
 */
export function sanitizeNextPath(candidate: string | null): string {
  if (!candidate) return "/dashboard";
  if (hasAsciiControlChar(candidate)) return "/dashboard";

  const trimmed = candidate.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    hasAsciiControlChar(trimmed) ||
    ENCODED_CONTROL_CHAR_RE.test(trimmed)
  ) {
    return "/dashboard";
  }

  const rawPathPart = trimmed.split(/[?#]/, 1)[0] ?? "";
  if (ENCODED_SLASH_OR_BACKSLASH_RE.test(rawPathPart)) {
    return "/dashboard";
  }

  let decoded = trimmed;
  let decodedPath = rawPathPart;
  for (let pass = 0; pass < 2; pass += 1) {
    try {
      const nextDecoded = decodeURIComponent(decoded);
      const nextDecodedPath = decodeURIComponent(decodedPath);
      if (
        hasAsciiControlChar(nextDecoded) ||
        ENCODED_CONTROL_CHAR_RE.test(nextDecoded) ||
        nextDecoded.includes("\\") ||
        nextDecoded.startsWith("//") ||
        nextDecoded.startsWith("/\\") ||
        FORBIDDEN_SCHEME_PREFIX_RE.test(nextDecoded) ||
        nextDecodedPath.startsWith("//") ||
        nextDecodedPath.includes("\\") ||
        ENCODED_SLASH_OR_BACKSLASH_RE.test(nextDecodedPath)
      ) {
        return "/dashboard";
      }
      if (nextDecoded === decoded && nextDecodedPath === decodedPath) {
        break;
      }
      decoded = nextDecoded;
      decodedPath = nextDecodedPath;
    } catch {
      return "/dashboard";
    }
  }

  try {
    const parsed = new URL(trimmed, "https://vocaverso.local");
    if (
      parsed.origin !== "https://vocaverso.local" ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//") ||
      parsed.pathname.startsWith("/login")
    ) {
      return "/dashboard";
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/dashboard";
  }
}

function createRedirectWithSession(
  targetUrl: URL,
  sourceResponse: NextResponse
): NextResponse {
  const redirectResponse = NextResponse.redirect(targetUrl);
  sourceResponse.cookies.getAll().forEach((cookie) => {
    redirectResponse.cookies.set(cookie);
  });
  const cacheHeaders = ["cache-control", "pragma", "expires"];
  for (const header of cacheHeaders) {
    const value = sourceResponse.headers.get(header);
    if (value) {
      redirectResponse.headers.set(header, value);
    }
  }
  return redirectResponse;
}

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  if (!isSupabaseConfigured()) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(getSupabaseUrl(), getSupabaseAnonKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
        if (headers) {
          Object.entries(headers).forEach(([key, value]) => {
            supabaseResponse.headers.set(key, value);
          });
        }
      },
    },
  });

  // Authoritative server-side session verification (never trust getSession() alone)
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;

  if (isExplicitlyPublicRoute(pathname)) {
    return supabaseResponse;
  }

  if (!user && isProtectedRoute(pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return createRedirectWithSession(loginUrl, supabaseResponse);
  }

  if (user && pathname === "/login") {
    const safeNext = sanitizeNextPath(request.nextUrl.searchParams.get("next"));
    const targetUrl = new URL(safeNext, request.url);
    return createRedirectWithSession(targetUrl, supabaseResponse);
  }

  return supabaseResponse;
}
