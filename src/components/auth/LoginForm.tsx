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
  initialError: string | null;
  nextPath: string;
}

function mapSupabaseAuthError(message: string): string {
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
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';
  }
  return 'No se pudo completar la solicitud. Verifica tus datos e inténtalo de nuevo.';
}

export function LoginForm({
  supabaseConfigured,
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
  const [error, setError] = useState<string | null>(initialError);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setSuccessMessage(null);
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
