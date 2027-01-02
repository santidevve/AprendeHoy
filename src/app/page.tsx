import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, Play } from 'lucide-react';
import { VocaversoBrandMark } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'Vocaverso — Aprende idiomas leyendo textos reales',
  description:
    'Lee artículos reales en 8 idiomas con narración neuronal gratuita (MS Edge TTS), guarda vocabulario y consolídalo con repetición espaciada SM-2. PWA instalable con Teacher IA por voz.',
  openGraph: {
    title: 'Vocaverso — Aprende idiomas leyendo textos reales',
    description:
      'Lectura inmersiva, audio neuronal gratuito y repaso espaciado SM-2. Sin suscripciones y con modo demostración para probar al instante.',
    type: 'website',
    siteName: 'Vocaverso',
  },
};

const LANGUAGE_CODES = [
  { code: 'EN', name: 'Inglés' },
  { code: 'FR', name: 'Francés' },
  { code: 'DE', name: 'Alemán' },
  { code: 'IT', name: 'Italiano', active: true },
  { code: 'PT', name: 'Portugués' },
  { code: 'JA', name: 'Japonés' },
  { code: 'AR', name: 'Árabe' },
  { code: 'ES', name: 'Español' },
];

const METHOD_STEPS = [
  {
    num: '01',
    title: 'Elige un texto',
    description:
      'Importa un artículo, un archivo o elige una lectura sugerida a tu nivel en la biblioteca.',
  },
  {
    num: '02',
    title: 'Lee y escucha',
    description:
      'Toca una palabra para ver su traducción y escucha cómo suena en contexto.',
  },
  {
    num: '03',
    title: 'Recuerda lo leído',
    description:
      'Guarda vocabulario y repásalo con tarjetas espaciadas SM-2 antes de olvidarlo.',
  },
];

const TOOLBOX_TOP = [
  {
    eyebrow: '01 / ESCUCHA',
    title: 'Audio TTS',
    description:
      'Escucha el texto con resaltado sincronizado palabra por palabra y regula la velocidad.',
  },
  {
    eyebrow: '02 / MEMORIA',
    title: 'Tarjetas SRS',
    description:
      'Repasa con intervalos adaptados a lo que recuerdas y exporta a CSV o Anki.',
  },
  {
    eyebrow: '03 / CONVERSACIÓN',
    title: 'Teacher IA',
    description:
      'Practica misiones con voz o texto usando el vocabulario de tus propias lecturas.',
  },
];

const TOOLBOX_BOTTOM = [
  {
    eyebrow: '04 / SEGUIMIENTO',
    title: 'Progreso',
    description:
      'Sigue tus minutos de lectura, tu racha diaria, la retención SRS y tu camino CEFR.',
  },
  {
    eyebrow: '05 / ACCESO',
    title: 'App instalable (PWA)',
    description:
      'Abre Vocaverso desde el escritorio o móvil sin pasar por una tienda.',
  },
];

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Sticky Editorial Header (Figma v2) */}
      <header className="sticky top-0 z-20 bg-[var(--bg-canvas)]/95 backdrop-blur-md border-b border-[var(--border-default)]">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4 px-6 sm:px-10 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <VocaversoBrandMark size="sm" />
            <span className="font-reader text-xl font-medium tracking-tight text-[var(--text-primary)]">
              vocaverso
            </span>
          </Link>

          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-8 text-sm font-medium text-[var(--text-secondary)]"
          >
            <a href="#como-funciona" className="hover:text-[var(--text-primary)] transition-colors">
              Cómo funciona
            </a>
            <a href="#funciones" className="hover:text-[var(--text-primary)] transition-colors">
              Funciones
            </a>
            <a href="#idiomas" className="hover:text-[var(--text-primary)] transition-colors">
              Idiomas
            </a>
            <Link href="/tutoriales" className="hover:text-[var(--text-primary)] transition-colors">
              Tutoriales
            </Link>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="px-4 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-xs sm:text-sm font-semibold text-[var(--text-primary)] transition-colors"
            >
              Entrar
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 px-4 sm:px-5 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[#1F1B16] text-xs sm:text-sm font-bold transition-colors"
            >
              <span>Empezar gratis</span>
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      {/* Spacious 2-Column Hero (Figma v2) */}
      <section className="max-w-6xl mx-auto px-6 sm:px-10 py-16 sm:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[var(--accent-soft-bg)] text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--accent-text)]">
              Lectura inmersiva / 08 idiomas
            </span>

            <h1 className="font-reader text-4xl sm:text-6xl font-normal tracking-tight leading-[1.06] text-[var(--text-primary)]">
              Aprende idiomas leyendo textos reales
            </h1>

            <p className="max-w-xl text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed">
              Lee lo que te interesa, escucha la pronunciación y convierte las palabras que encuentras en vocabulario que recuerdas.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3.5">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[#1F1B16] text-sm font-bold transition-colors"
              >
                <span>Empezar gratis</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                href="/tutoriales"
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[var(--border-strong)] text-sm font-semibold text-[var(--text-primary)] transition-colors"
              >
                Ver tutoriales
              </Link>
            </div>

            <p className="text-xs text-[var(--text-muted)]">
              Sin tarjeta · A tu ritmo · Modo demostración incluido
            </p>
          </div>

          {/* Interactive-style Reader Preview Card (Figma v2) */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl bg-[var(--bg-warm-tint)] border border-[var(--border-default)] p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow-label">Vista del lector</span>
                <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-default)] text-[11px] font-bold text-[var(--text-primary)]">
                  IT / A1
                </span>
              </div>

              <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-default)] p-5 sm:p-6 space-y-4">
                <div className="space-y-2">
                  <span className="eyebrow-label">01 / Lettura breve</span>
                  <h2 className="font-reader text-2xl font-medium text-[var(--text-primary)]">
                    Una mattina a Torino
                  </h2>
                  <p className="font-reader text-lg text-[var(--text-primary)] leading-relaxed">
                    Ogni mattina{' '}
                    <span className="px-2 py-0.5 rounded-md bg-[var(--word-new-bg)] text-[var(--word-new-text)]">
                      compro
                    </span>{' '}
                    il pane.
                  </p>
                </div>

                <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-default)] p-3.5 space-y-0.5">
                  <p className="text-xs font-bold text-[var(--text-primary)]">
                    compro <span className="font-normal text-[var(--text-muted)]">/ &apos;kom.pro</span>
                  </p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    compro · del verbo comprar
                  </p>
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <span
                    className="w-9 h-9 rounded-xl bg-[var(--accent-primary)] text-[#1F1B16] flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </span>
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    Escuchar la frase
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Language Strip Band (Figma v2) */}
      <section
        id="idiomas"
        className="bg-[var(--bg-sidebar)] border-y border-[var(--border-default)]"
      >
        <div className="max-w-6xl mx-auto px-6 sm:px-10 py-6 flex flex-wrap items-center justify-between gap-4">
          <span className="eyebrow-label">Elige tu próximo idioma</span>
          <div className="flex flex-wrap items-center gap-2">
            {LANGUAGE_CODES.map((lang) => (
              <span
                key={lang.code}
                title={lang.name}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors ${
                  lang.active
                    ? 'bg-[var(--accent-primary)] text-[#1F1B16]'
                    : 'bg-[var(--bg-card)] border border-[var(--border-default)] text-[var(--text-primary)]'
                }`}
              >
                {lang.code}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 01 / EL MÉTODO (Figma v2) */}
      <section id="como-funciona" className="max-w-6xl mx-auto px-6 sm:px-10 py-20 sm:py-24 space-y-10">
        <div className="space-y-2">
          <span className="eyebrow-label">01 / El método</span>
          <h2 className="font-reader text-3xl sm:text-4xl font-normal tracking-tight text-[var(--text-primary)]">
            De una página a un hábito
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {METHOD_STEPS.map((item) => (
            <div key={item.num} className="surface-card p-7 space-y-3">
              <span className="eyebrow-label block">{item.num}</span>
              <h3 className="text-lg font-bold text-[var(--text-primary)]">
                {item.title}
              </h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 02 / TU CAJA DE HERRAMIENTAS (Figma v2) */}
      <section
        id="funciones"
        className="bg-[var(--bg-sidebar)] border-t border-[var(--border-default)]"
      >
        <div className="max-w-6xl mx-auto px-6 sm:px-10 py-20 sm:py-24 space-y-10">
          <div className="space-y-2">
            <span className="eyebrow-label">02 / Tu caja de herramientas</span>
            <h2 className="font-reader text-3xl sm:text-4xl font-normal tracking-tight text-[var(--text-primary)]">
              Todo conecta con lo que lees
            </h2>
          </div>

          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {TOOLBOX_TOP.map((item) => (
                <div key={item.title} className="surface-card p-7 space-y-2.5">
                  <span className="eyebrow-label block">{item.eyebrow}</span>
                  <h3 className="text-lg font-bold text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {TOOLBOX_BOTTOM.map((item) => (
                <div key={item.title} className="surface-card p-7 space-y-2.5">
                  <span className="eyebrow-label block">{item.eyebrow}</span>
                  <h3 className="text-lg font-bold text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Dark Charcoal Closing CTA Band (Figma v2) */}
      <section className="bg-[#201B17] text-[#FAF7F2]">
        <div className="max-w-6xl mx-auto px-6 sm:px-10 py-16 sm:py-20 space-y-6">
          <span className="block text-[11px] font-bold uppercase tracking-[0.08em] text-[#F6A672]">
            Tu próxima lectura te espera
          </span>
          <h2 className="font-reader text-3xl sm:text-5xl font-normal tracking-tight text-[#FAF7F2]">
            Una página es un buen comienzo.
          </h2>
          <div className="pt-1">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] text-[#1F1B16] text-sm font-bold transition-colors"
            >
              <span>Empezar gratis</span>
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* Minimalist Footer (Figma v2) */}
      <footer className="bg-[var(--bg-canvas)] border-t border-[var(--border-default)]">
        <div className="max-w-6xl mx-auto px-6 sm:px-10 py-8 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
          <span className="font-reader text-lg font-medium text-[var(--text-primary)]">
            vocaverso
          </span>
          <span>vocaverso.com · Español</span>
        </div>
      </footer>
    </main>
  );
}
