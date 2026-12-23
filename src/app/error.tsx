'use client';

import { useEffect } from 'react';

export default function Error({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error('[app] Unhandled UI error:', error);
  }, [error]);

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 p-8 text-center">
      <h2 className="text-xl font-semibold text-[var(--text-primary)]">
        Algo salió mal
      </h2>
      <p className="max-w-md text-sm text-[var(--text-muted)]">
        No se pudo cargar esta sección. Puede ser un problema momentáneo de
        conexión con el servidor.
      </p>
      <button
        type="button"
        onClick={retry}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-medium transition-colors"
      >
        Intentar de nuevo
      </button>
    </div>
  );
}
