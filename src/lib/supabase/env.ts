const URL_PLACEHOLDERS = [
  "your-project",
  "example.supabase.co",
  "your_supabase",
  "changeme",
] as const;

const SECRET_PLACEHOLDERS = [
  "your-anon-key",
  "your-supabase-anon-key",
  "your-service-role-key",
  "your-supabase-service-role-key",
  "your_",
  "changeme",
] as const;

function isNonPlaceholderUrl(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      parsed.hostname.length === 0
    ) {
      return false;
    }
  } catch {
    return false;
  }

  const lower = trimmed.toLowerCase();
  return !URL_PLACEHOLDERS.some((placeholder) => lower.includes(placeholder));
}

function isNonPlaceholderSecret(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length < 10) return false;
  const lower = trimmed.toLowerCase();
  return !SECRET_PLACEHOLDERS.some((placeholder) => lower.includes(placeholder));
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return isNonPlaceholderUrl(url) && isNonPlaceholderSecret(anonKey);
}

export function isSupabaseAdminConfigured(): boolean {
  if (typeof window !== "undefined") return false;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return isSupabaseConfigured() && isNonPlaceholderSecret(serviceRoleKey);
}

export function getSupabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!isNonPlaceholderUrl(url)) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL no está configurada correctamente.");
  }
  return url;
}

export function getSupabaseAnonKey(): string {
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!isNonPlaceholderSecret(anonKey)) {
    throw new Error("NEXT_PUBLIC_SUPABASE_ANON_KEY no está configurada correctamente.");
  }
  return anonKey;
}

export function getSupabaseServiceRoleKey(): string {
  if (typeof window !== "undefined") {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY no puede leerse en el navegador.");
  }
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!isNonPlaceholderSecret(key)) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY no está configurada correctamente.");
  }
  return key;
}
