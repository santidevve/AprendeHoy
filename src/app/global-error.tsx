'use client';

import { useEffect } from 'react';

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error('[app] Fatal error:', error);
  }, [error]);

  return (
    <html lang="es">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          fontFamily: 'system-ui, sans-serif',
          background: '#F5F5F4',
          color: '#0F0F11',
          padding: 24,
          textAlign: 'center',
        }}
      >
        <h2 style={{ fontSize: 20, margin: 0 }}>Vocaverso no pudo cargar</h2>
        <p style={{ fontSize: 14, color: '#57534E', maxWidth: 420, margin: 0 }}>
          Ocurrió un error inesperado en la aplicación. Vuelve a intentarlo.
        </p>
        <button
          type="button"
          onClick={retry}
          style={{
            padding: '10px 20px',
            borderRadius: 8,
            border: 'none',
            background: '#F97316',
            color: '#fff',
            fontSize: 14,
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          Intentar de nuevo
        </button>
      </body>
    </html>
  );
}
