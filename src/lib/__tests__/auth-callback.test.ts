import { describe, expect, it } from 'vitest';
import { mapAuthCallbackErrorCode } from '@/app/auth/callback/route';
import { mapSupabaseAuthError } from '@/components/auth/LoginForm';
import { sanitizeNextPath } from '@/lib/supabase/middleware';

describe('auth callback error mapping', () => {
  it('maps disabled provider errors safely', () => {
    expect(
      mapAuthCallbackErrorCode('validation_failed', 'Unsupported provider: provider is not enabled')
    ).toBe('provider_disabled');
  });

  it('maps expired OTP/link errors safely', () => {
    expect(
      mapAuthCallbackErrorCode('access_denied', 'Email link is invalid or has expired')
    ).toBe('expired_link');
  });

  it('maps access denied errors safely', () => {
    expect(mapAuthCallbackErrorCode('access_denied', 'User canceled login')).toBe(
      'access_denied'
    );
  });

  it('falls back to auth_callback_failed for unknown errors', () => {
    expect(mapAuthCallbackErrorCode('server_error', '<script>alert(1)</script>')).toBe(
      'auth_callback_failed'
    );
  });
});

describe('LoginForm mapSupabaseAuthError', () => {
  it('translates actionable Supabase errors to Spanish', () => {
    expect(mapSupabaseAuthError('Unsupported provider: provider is not enabled')).toContain(
      'Google todavía no está habilitado'
    );
    expect(mapSupabaseAuthError('over_email_send_rate_limit')).toContain(
      'Demasiados intentos'
    );
    expect(mapSupabaseAuthError('Signups not allowed for this instance')).toContain(
      'desactivado'
    );
    expect(mapSupabaseAuthError('Unable to validate email address: invalid format')).toContain(
      'formato válido'
    );
  });

  it('still sanitizes open redirect next paths', () => {
    expect(sanitizeNextPath('https://evil.example')).toBe('/dashboard');
    expect(sanitizeNextPath('//evil.example')).toBe('/dashboard');
    expect(sanitizeNextPath('/teacher')).toBe('/teacher');
  });
});
