import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-8 text-center">
      <p className="text-5xl font-bold text-[#F97316]">404</p>
      <h1 className="text-xl font-semibold text-[var(--text-primary)]">
        Página no encontrada
      </h1>
      <p className="max-w-md text-sm text-[var(--text-muted)]">
        La página que buscas no existe o se movió de lugar.
      </p>
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-medium transition-colors"
      >
        Volver al inicio
      </Link>
    </div>
  );
}
