'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Moon,
  Sun,
} from 'lucide-react';
import { VocaversoBrandMark } from '@/components/AppShell';
import { useTheme } from '@/components/ThemeProvider';
import { createClient } from '@/lib/supabase/client';

type AuthMode = 'signin' | 'signup';

interface LoginFormProps {
  supabaseConfigured: boolean;
  googleOAuthEnabled?: boolean;
  initialError: string | null;
  nextPath: string;
}

export function mapSupabaseAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Correo electrónico o contraseña incorrectos.';
  }
  if (lower.includes('user already registered')) {
    return 'Ya existe una cuenta registrada con este correo electrónico.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Debes confirmar tu correo electrónico antes de iniciar sesión.';
  }
  if (lower.includes('password should be at least')) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (
    lower.includes('provider is not enabled') ||
    lower.includes('unsupported provider')
  ) {
    return 'El inicio de sesión con Google todavía no está habilitado en Supabase.';
  }
  if (lower.includes('signup is disabled') || lower.includes('signups not allowed')) {
    return 'El registro de nuevas cuentas está desactivado temporalmente.';
  }
  if (
    lower.includes('invalid email') ||
    lower.includes('unable to validate email')
  ) {
    return 'El correo electrónico no tiene un formato válido.';
  }
  if (lower.includes('otp expired') || lower.includes('link is invalid')) {
    return 'El enlace de confirmación expiró. Solicita uno nuevo.';
  }
  if (
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('over_email_send_rate_limit')
  ) {
    return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';
  }
  if (lower.includes('fetch failed') || lower.includes('network')) {
    return 'No se pudo conectar con Supabase. Verifica tu conexión e inténtalo de nuevo.';
  }
  return 'No se pudo completar la solicitud. Verifica tus datos e inténtalo de nuevo.';
}

export function LoginForm({
  supabaseConfigured,
  googleOAuthEnabled = false,
  initialError,
  nextPath,
}: LoginFormProps) {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setSuccessMessage(null);
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSuccessMessage(null);

    if (!supabaseConfigured) {
      setError(
        'Supabase no está configurado en este entorno. Usa el botón de modo demostración para explorar Vocaverso.'
      );
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setError('No se pudo inicializar el cliente de autenticación.');
      return;
    }

    setGoogleLoading(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
        },
      });
      if (oauthError) {
        setError(mapSupabaseAuthError(oauthError.message));
        setGoogleLoading(false);
      }
    } catch {
      setError('No se pudo iniciar sesión con Google. Intenta nuevamente.');
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (!supabaseConfigured) {
      setError(
        'Supabase no está configurado en este entorno. Usa el botón de modo demostración para explorar Vocaverso.'
      );
      return;
    }

    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    if (!trimmedEmail) {
      setError('Ingresa un correo electrónico válido.');
      return;
    }
    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (mode === 'signup' && !trimmedName) {
      setError('Ingresa tu nombre para crear tu cuenta.');
      return;
    }

    const supabase = createClient();
    if (!supabase) {
      setError('No se pudo inicializar el cliente de autenticación.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signin') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (signInError) {
          setError(mapSupabaseAuthError(signInError.message));
          return;
        }
        router.push(nextPath);
        router.refresh();
      } else {
        const callbackUrl = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: { name: trimmedName },
            emailRedirectTo: callbackUrl,
          },
        });
        if (signUpError) {
          setError(mapSupabaseAuthError(signUpError.message));
          return;
        }
        if (data.session) {
          router.push(nextPath);
          router.refresh();
        } else {
          setSuccessMessage(
            'Cuenta creada correctamente. Revisa tu correo electrónico para confirmar tu cuenta y acceder a Vocaverso.'
          );
          setPassword('');
        }
      }
    } catch {
      setError('Error de conexión al autenticar. Intenta nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md space-y-4">
      <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-6 sm:p-8 shadow-[var(--shadow-flashcard)] space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <VocaversoBrandMark size="lg" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Vocaverso
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            Inmersión por lectura, audio neuronal y repaso SRS.
          </p>
        </div>

        {/* Graceful Demo Mode Banner when Supabase env vars are not configured */}
        {!supabaseConfigured && (
          <div
            data-testid="demo-mode-banner"
            className="rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] p-4 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <Info
                className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-[var(--text-primary)]">
                  Modo demostración local activo
                </p>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  Las variables de Supabase no están configuradas todavía. Puedes
                  probar todas las funciones con lecturas y estadísticas de ejemplo.
                </p>
              </div>
            </div>

            <Link
              href="/dashboard"
              data-testid="demo-mode-cta"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40"
            >
              <span>Explorar en modo demostración</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        )}

        {/* Segmented Auth Mode Tabs */}
        <div
          role="tablist"
          aria-label="Modo de acceso"
          className="grid grid-cols-2 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-default)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => switchMode('signin')}
            className={`py-2 px-3 rounded-md text-xs font-medium transition-colors ${
              mode === 'signin'
                ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => switchMode('signup')}
            className={`py-2 px-3 rounded-md text-xs font-medium transition-colors ${
              mode === 'signup'
                ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Crear cuenta
          </button>
        </div>

        {/* Inline Error Alert */}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-[var(--state-error-bg)] border border-[var(--state-error-border)] p-3 text-xs text-[var(--state-error-text)]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Inline Success Alert */}
        {successMessage && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl bg-[var(--state-success-bg)] border border-[var(--state-success-border)] p-3 text-xs text-[var(--state-success-text)]"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Google OAuth (native Supabase Auth — shown only when enabled in Supabase Dashboard) */}
        {supabaseConfigured && googleOAuthEnabled && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={googleLoading || loading}
              data-testid="google-oauth-btn"
              className="w-full inline-flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] active:scale-[0.99] disabled:opacity-60 text-sm font-medium text-[var(--text-primary)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40"
            >
              {googleLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
              )}
              <span>
                {googleLoading
                  ? 'Conectando con Google...'
                  : 'Continuar con Google'}
              </span>
            </button>

            <div className="relative flex items-center">
              <div className="flex-grow border-t border-[var(--border-default)]" />
              <span className="shrink mx-3 text-[11px] text-[var(--text-muted)]">
                o continúa con tu correo
              </span>
              <div className="flex-grow border-t border-[var(--border-default)]" />
            </div>
          </div>
        )}

        {/* Credentials Form */}
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {mode === 'signup' && (
            <div className="space-y-1.5">
              <label
                htmlFor="auth-name"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Nombre
              </label>
              <input
                id="auth-name"
                name="name"
                type="text"
                autoComplete="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tu nombre"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40 focus-visible:border-[#F97316]"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="auth-email"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Correo electrónico
            </label>
            <input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@correo.com"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40 focus-visible:border-[#F97316]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="auth-password"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Contraseña
            </label>
            <div className="relative">
              <input
                id="auth-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={
                  mode === 'signin' ? 'current-password' : 'new-password'
                }
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40 focus-visible:border-[#F97316]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'
                }
                className="absolute inset-y-0 right-0 px-3 flex items-center text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:text-[#F97316]"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-white text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316]/40"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>
              {loading
                ? mode === 'signin'
                  ? 'Iniciando sesión...'
                  : 'Creando cuenta...'
                : mode === 'signin'
                  ? 'Iniciar sesión'
                  : 'Crear cuenta'}
            </span>
          </button>
        </form>
      </div>

      {/* Subtle Footer Controls */}
      <div className="flex items-center justify-between px-2 text-xs text-[var(--text-muted)]">
        <Link
          href="/tutoriales"
          className="hover:text-[var(--accent-text)] transition-colors"
        >
          Centro de tutoriales
        </Link>
        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] transition-colors"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Modo claro</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Modo oscuro</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
