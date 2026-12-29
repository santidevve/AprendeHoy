import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Headphones,
  Layers,
  LineChart,
  Mic,
  Smartphone,
} from 'lucide-react';
import { VocaversoBrandMark } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'Vocaverso — Aprende idiomas leyendo textos reales',
  description:
    'Lee artículos reales en 8 idiomas con narración neuronal gratuita (MS Edge TTS), guarda vocabulario y consolídalo con repetición espaciada SM-2. PWA instalable con modo Teacher Virtual por voz.',
  openGraph: {
    title: 'Vocaverso — Aprende idiomas leyendo textos reales',
    description:
      'Lectura inmersiva, audio neuronal gratuito y repaso espaciado SM-2. Sin suscripciones y con un modo demostración para probarlo al instante.',
    type: 'website',
    siteName: 'Vocaverso',
  },
};

const FEATURES = [
  {
    icon: BookOpen,
    title: 'Lee textos reales',
    description:
      'Importa artículos desde cualquier URL, sube archivos .pdf, .txt o subtítulos .srt, o pega texto por nivel CEFR (A1–C2). Incluye japonés con segmentación nativa y soporte RTL para árabe.',
  },
  {
    icon: Headphones,
    title: 'Escucha narración neuronal',
    description:
      'Audio TTS sincronizado palabra por palabra con las voces neuronales de MS Edge, sin API keys ni costos. Controla la velocidad y escucha mientras lees.',
  },
  {
    icon: Layers,
    title: 'Consolida vocabulario con SM-2',
    description:
      'Guarda cualquier palabra o frase en tus tarjetas SRS con un toque. Repaso diario con algoritmo SM-2, atajos de teclado y exportación a CSV y Anki.',
  },
  {
    icon: Mic,
    title: 'Practica con el Teacher Virtual',
    description:
      'Conversa por voz con un profesor de IA en tu idioma meta, con escenarios guiados y vocabulario extraído de tus propias lecturas.',
  },
  {
    icon: LineChart,
    title: 'Mide tu progreso real',
    description:
      'Minutos reales de lectura y repaso por día, racha, tasa de retención SRS y palabras en aprendizaje, con rangos de 7, 30 y 90 días.',
  },
  {
    icon: Smartphone,
    title: 'Instálala como app',
    description:
      'PWA instalable en móvil y escritorio con caché offline para seguir leyendo y repasando desde cualquier lugar.',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Importa o pega un texto',
    description:
      'Cualquier artículo web, PDF, subtítulo o texto propio. Vocaverso detecta el idioma y lo prepara para lectura interactiva.',
  },
  {
    step: '02',
    title: 'Traduce y guarda tarjetas',
    description:
      'Toca cualquier palabra o frase para ver su traducción, escucharla y guardarla en tu mazo de tarjetas SRS en un segundo.',
  },
  {
    step: '03',
    title: 'Repasa sin olvidar',
    description:
      'Las tarjetas SM-2 vuelven justo antes de que las olvides. Tu racha y estadísticas reflejan el avance real día a día.',
  },
];

const LANGUAGES = [
  'Inglés',
  'Francés',
  'Alemán',
  'Italiano',
  'Portugués',
  'Japonés',
  'Árabe',
  'Español',
];

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-[var(--bg-canvas)]/90 backdrop-blur-md border-b border-[var(--border-default)]">
        <div className="max-w-6xl mx-auto flex items-center justify-between px-6 sm:px-10 py-4">
          <Link href="/" className="flex items-center gap-3">
            <VocaversoBrandMark />
            <span className="font-bold text-lg tracking-tight">Vocaverso</span>
          </Link>
          <nav className="flex items-center gap-6 text-sm">
            <Link
              href="/tutoriales"
              className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium transition-colors"
            >
              Tutoriales
            </Link>
            <Link
              href="/login"
              className="px-5 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] active:scale-[0.98] text-white font-semibold shadow-xs transition-all"
            >
              Entrar
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-4xl mx-auto px-6 sm:px-10 pt-20 pb-24 sm:pt-28 sm:pb-32 text-center">
        <h1 className="font-reader text-4xl sm:text-6xl font-medium tracking-tight leading-[1.08] max-w-3xl mx-auto text-[var(--text-primary)]">
          Aprende idiomas leyendo{' '}
          <span className="italic text-[var(--accent-primary)]">textos reales</span>
        </h1>
        <p className="max-w-2xl mx-auto mt-6 text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed">
          Importa cualquier artículo, escúchalo con narración neuronal sincronizada,
          traduce al instante y guarda vocabulario en tus tarjetas de repaso espaciado.
        </p>
        <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3.5">
          <Link
            href="/login"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] active:scale-[0.98] text-white font-semibold shadow-xs transition-all"
          >
            <span>Empezar ahora</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Link
            href="/tutoriales"
            className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--border-strong)] active:scale-[0.98] text-sm font-semibold text-[var(--text-primary)] transition-all"
          >
            Ver tutoriales
          </Link>
        </div>
        <p className="mt-5 text-xs text-[var(--text-muted)]">
          Gratis · Sin suscripciones · Incluye modo demostración para probar al instante.
        </p>
      </section>

      {/* Features */}
      <section className="max-w-6xl mx-auto px-6 sm:px-10 pb-24">
        <div className="max-w-xl mx-auto text-center mb-14 space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Un estudio tranquilo para leer y escuchar
          </h2>
          <p className="text-sm text-[var(--text-muted)]">
            Todo lo esencial para pasar de artículos reales a vocabulario activo, sin ruido visual.
          </p>
        </div>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="surface-card-interactive p-7 space-y-3"
            >
              <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[var(--accent-primary)] flex items-center justify-center">
                <feature.icon className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">
                {feature.title}
              </h3>
              <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                {feature.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="max-w-5xl mx-auto px-6 sm:px-10 pb-24">
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-center mb-14">
          Cómo funciona
        </h2>
        <div className="grid gap-8 sm:grid-cols-3">
          {STEPS.map((item) => (
            <div key={item.step} className="space-y-3">
              <span className="inline-block font-mono text-xs font-semibold text-[var(--accent-text)] bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] px-2.5 py-1 rounded-lg">
                {item.step}
              </span>
              <h3 className="text-lg font-semibold text-[var(--text-primary)]">
                {item.title}
              </h3>
              <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Languages */}
      <section className="max-w-4xl mx-auto px-6 sm:px-10 pb-24 text-center">
        <h2 className="text-2xl font-bold tracking-tight mb-7">
          Ocho idiomas disponibles
        </h2>
        <div className="flex flex-wrap justify-center gap-2.5">
          {LANGUAGES.map((language) => (
            <span
              key={language}
              className="px-4 py-2 rounded-full text-sm font-medium bg-[var(--bg-card)] border border-[var(--border-default)] text-[var(--text-secondary)] shadow-2xs"
            >
              {language}
            </span>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="max-w-5xl mx-auto px-6 sm:px-10 pb-28">
        <div className="surface-card p-10 sm:p-14 text-center space-y-5">
          <h2 className="font-reader text-3xl sm:text-4xl font-medium tracking-tight">
            Tu próximo idioma empieza con un texto
          </h2>
          <p className="text-sm sm:text-base text-[var(--text-muted)] max-w-lg mx-auto">
            Crea tu cuenta gratis o entra al modo demostración con lecturas de
            ejemplo en inglés, japonés y árabe.
          </p>
          <div className="pt-2">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-white font-semibold shadow-xs transition-colors"
            >
              <span>Entrar a Vocaverso</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-[var(--border-default)] py-10 text-center text-xs text-[var(--text-muted)]">
        Vocaverso — lectura inmersiva, audio TTS y repaso SRS.
      </footer>
    </main>
  );
}
