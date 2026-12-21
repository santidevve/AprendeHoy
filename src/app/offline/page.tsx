import type { Metadata } from 'next';
import Link from 'next/link';
import { WifiOff } from 'lucide-react';
import { VocaversoBrandMark } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'Sin conexión',
};

export default function OfflinePage() {
  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-8 text-center space-y-4 shadow-[var(--shadow-card)]">
        <div className="flex justify-center">
          <VocaversoBrandMark size="lg" />
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--accent-soft-bg)] text-[var(--accent-text)] text-xs font-medium">
          <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Modo sin conexión</span>
        </div>
        <h1 className="text-xl font-semibold text-[var(--text-primary)]">
          No hay conexión a internet
        </h1>
        <p className="text-sm text-[var(--text-muted)] leading-relaxed">
          Puedes volver a abrir las lecturas que ya visitaste desde la caché del navegador o reintentar cuando recuperes la señal.
        </p>
        <div className="pt-2 flex justify-center gap-2.5">
          <Link
            href="/dashboard"
            className="px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-medium transition-colors"
          >
            Reintentar
          </Link>
          <Link
            href="/texts"
            className="px-4 py-2 rounded-lg border border-[var(--border-default)] hover:bg-[var(--bg-subtle)] text-sm font-medium text-[var(--text-primary)]"
          >
            Ir a Lecturas
          </Link>
        </div>
      </div>
    </main>
  );
}
