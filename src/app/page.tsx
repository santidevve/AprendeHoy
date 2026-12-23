import type { Metadata } from 'next';
import Link from 'next/link';
import {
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
      'Importa artículos desde cualquier URL, sube archivos .txt o subtítulos .srt, o pega texto por nivel CEFR (A1–C2). Incluye japonés con segmentación nativa y soporte RTL para árabe.',
  },
  {
    icon: Headphones,
    title: 'Escucha narración neuronal',
    description:
      'Audio TTS con las voces neuronales de MS Edge, sin API keys ni costos. Controla la velocidad 0.75x–1.5x y descansa la vista mientras escuchas.',
  },
  {
    icon: Layers,
    title: 'Consolida vocabulario con SM-2',
    description:
      'Cada palabra marcada entra a repetición espaciada con el algoritmo SM-2. Tarjetas diarias con atajos de teclado y exportación a CSV y Anki.',
  },
  {
    icon: Mic,
    title: 'Practica con el Teacher Virtual',
    description:
      'Conversa por voz con un profesor de IA (Gemini Live) en tu idioma meta, con escenarios guiados y vocabulario de tus propias lecturas.',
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
      'PWA instalable en móvil y escritorio con modo offline para seguir repasando sin conexión.',
  },
];

const STEPS = [
  {
    step: '1',
    title: 'Importa o pega un texto',
    description:
      'Cualquier artículo web, subtítulo o texto propio. Vocaverso detecta el idioma y lo segmenta por palabras.',
  },
  {
    step: '2',
    title: 'Lee y guarda palabras',
    description:
      'Toca cualquier palabra para ver traducción, fonética y ejemplo gratis, y márcala como «aprendiendo» o «conocida».',
  },
  {
    step: '3',
    title: 'Repasa cada día',
    description:
      'Las tarjetas SM-2 aparecen justo cuando estás a punto de olvidarlas. La racha y las estadísticas te mantienen constante.',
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
      <header className="sticky top-0 z-20 bg-[var(--bg-canvas)]/95 backdrop-blur-xs border-b border-[var(--border-default)]">
        <div className="max-w-5xl mx-auto flex items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <VocaversoBrandMark />
            <span className="font-semibold text-lg tracking-tight">Vocaverso</span>
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link
              href="/tutoriales"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              Tutoriales
            </Link>
            <Link
              href="/login"
              className="px-4 py-2 rounded-lg bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white font-medium transition-all"
            >
              Entrar
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="max-w-5xl mx-auto px-6 pt-12 pb-16 sm:pt-16 sm:pb-20 text-center">
        <div className="flex justify-center mb-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/vocaverso-globe.svg"
            alt="Globo terráqueo de Vocaverso"
            width={72}
            height={72}
            className="w-16 h-16 sm:w-[72px] sm:h-[72px]"
          />
        </div>
        <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.12] max-w-3xl mx-auto">
          Aprende idiomas leyendo
          <span className="text-[#F97316]"> textos reales</span>
        </h1>
        <p className="max-w-2xl mx-auto mt-5 text-base sm:text-lg text-[var(--text-muted)] leading-relaxed">
          Importa cualquier artículo, escúchalo con voces neuronales gratuitas,
          guarda el vocabulario que aparezca y practica hablando con el Teacher
          Virtual por voz.
        </p>
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            href="/login"
            className="px-6 py-3 rounded-lg bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white font-medium transition-all"
          >
            Empieza ahora
          </Link>
          <Link
            href="/tutoriales"
            className="px-6 py-3 rounded-lg border border-[var(--border-default)] hover:border-[#F97316] active:scale-[0.98] text-sm font-medium transition-all"
          >
            Ver tutoriales
          </Link>
        </div>
        <p className="mt-4 text-xs text-[var(--text-muted)]">
          Gratis · Sin suscripciones · También puedes explorar el modo demostración sin crear cuenta.
        </p>
      </section>

      {/* Features */}
      <section className="max-w-5xl mx-auto px-6 pb-20">
        <h2 className="text-2xl font-semibold text-center mb-10">
          Todo lo que necesitas para leer en otro idioma
        </h2>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 shadow-[var(--shadow-card)]"
            >
              <feature.icon className="w-6 h-6 text-[#F97316] mb-3" aria-hidden="true" />
              <h3 className="font-semibold mb-1.5">{feature.title}</h3>
              <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                {feature.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="max-w-5xl mx-auto px-6 pb-20">
        <h2 className="text-2xl font-semibold text-center mb-10">
          Cómo funciona
        </h2>
        <div className="grid gap-5 sm:grid-cols-3">
          {STEPS.map((item) => (
            <div key={item.step} className="text-center">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#F97316] text-white font-semibold mb-3">
                {item.step}
              </span>
              <h3 className="font-semibold mb-1.5">{item.title}</h3>
              <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Languages */}
      <section className="max-w-5xl mx-auto px-6 pb-20 text-center">
        <h2 className="text-2xl font-semibold mb-6">Ocho idiomas para empezar</h2>
        <div className="flex flex-wrap justify-center gap-2.5">
          {LANGUAGES.map((language) => (
            <span
              key={language}
              className="px-4 py-1.5 rounded-full text-sm bg-[var(--bg-card)] border border-[var(--border-default)]"
            >
              {language}
            </span>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="max-w-5xl mx-auto px-6 pb-24">
        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-10 text-center shadow-[var(--shadow-card)]">
          <h2 className="text-2xl font-semibold mb-3">
            Tu próximo idioma empieza con un texto
          </h2>
          <p className="text-sm text-[var(--text-muted)] mb-6">
            Crea tu cuenta gratis o entra al modo demostración con lecturas de
            ejemplo en inglés, japonés y árabe.
          </p>
          <Link
            href="/login"
            className="inline-block px-6 py-3 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white font-medium transition-colors"
          >
            Entrar a Vocaverso
          </Link>
        </div>
      </section>

      <footer className="border-t border-[var(--border-default)] py-8 text-center text-xs text-[var(--text-muted)]">
        Vocaverso — lectura inmersiva, audio TTS y repaso SRS.
      </footer>
    </main>
  );
}
