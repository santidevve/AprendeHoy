import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Lightbulb,
} from 'lucide-react';
import {
  getAdjacentTutorials,
  getTutorialBySlug,
  TUTORIAL_GUIDES,
} from '@/lib/tutorials';

export function generateStaticParams() {
  return TUTORIAL_GUIDES.map((guide) => ({ slug: guide.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const guide = getTutorialBySlug(slug);
  if (!guide) return { title: 'Tutorial no encontrado' };
  return {
    title: `${guide.title} · Tutoriales`,
    description: guide.summary,
  };
}

export default async function TutorialDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const guide = getTutorialBySlug(slug);
  if (!guide) notFound();

  const { prev, next } = getAdjacentTutorials(slug);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
      {/* Left Internal Tutorial Tree */}
      <aside className="lg:col-span-1 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-4 shadow-[var(--shadow-card)] lg:sticky lg:top-6 space-y-3">
        <Link
          href="/tutoriales"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Todos los tutoriales</span>
        </Link>

        <nav aria-label="Índice de tutoriales" className="space-y-1 pt-1">
          {TUTORIAL_GUIDES.map((item) => {
            const active = item.slug === guide.slug;
            return (
              <Link
                key={item.slug}
                href={`/tutoriales/${item.slug}`}
                aria-current={active ? 'page' : undefined}
                className={`block px-2.5 py-2 rounded-lg text-xs transition-colors ${
                  active
                    ? 'bg-[var(--accent-soft-bg)] text-[var(--accent-text)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.title}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Main Guide Content */}
      <article className="lg:col-span-3 space-y-6">
        <header className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-6 md:p-8 shadow-[var(--shadow-card)] space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent-soft-bg)] text-[var(--accent-text)] font-medium border border-[var(--accent-soft-border)]">
              {guide.category}
            </span>
            <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              {guide.readingMinutes} min de lectura
            </span>
          </div>

          <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
            {guide.title}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {guide.summary}
          </p>

          {/* Table of Contents ("En esta guía") */}
          <div className="pt-3 border-t border-[var(--border-default)]">
            <p className="text-[11px] uppercase tracking-wider font-semibold text-[var(--text-muted)] mb-2">
              En esta guía
            </p>
            <div className="flex flex-wrap gap-2">
              {guide.sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="px-2.5 py-1 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft-bg)] hover:text-[var(--accent-text)] text-xs text-[var(--text-secondary)] transition-colors"
                >
                  {section.heading}
                </a>
              ))}
            </div>
          </div>
        </header>

        {/* Sections */}
        <div className="space-y-5">
          {guide.sections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-6 shadow-[var(--shadow-card)] space-y-4 scroll-mt-6"
            >
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                {section.heading}
              </h2>

              <div className="space-y-3 text-sm text-[var(--text-secondary)] leading-relaxed">
                {section.paragraphs.map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
              </div>

              {section.steps && section.steps.length > 0 && (
                <ol className="space-y-2.5 pt-1">
                  {section.steps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-3 text-sm text-[var(--text-primary)]">
                      <span className="w-6 h-6 rounded-full bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-[var(--accent-text)] text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">{step}</span>
                    </li>
                  ))}
                </ol>
              )}

              {section.shortcuts && section.shortcuts.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-[var(--border-default)]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Atajo</th>
                        <th className="px-4 py-2.5 font-medium">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-default)]">
                      {section.shortcuts.map((row) => (
                        <tr key={row.key}>
                          <td className="px-4 py-2.5 font-mono font-semibold text-[var(--text-primary)]">
                            {row.key}
                          </td>
                          <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                            {row.action}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {section.tip && (
                <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] text-xs text-[var(--text-primary)]">
                  <Lightbulb className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="leading-relaxed">
                    <strong>Consejo:</strong> {section.tip}
                  </p>
                </div>
              )}

              {section.warning && (
                <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--state-warning-bg)] border border-[var(--state-warning-border)] text-xs text-[var(--state-warning-text)]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="leading-relaxed">{section.warning}</p>
                </div>
              )}
            </section>
          ))}
        </div>

        {/* Direct CTA to Module */}
        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              ¿Listo para ponerlo en práctica?
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Abre el módulo correspondiente directamente desde aquí.
            </p>
          </div>
          <Link
            href={guide.ctaHref}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-medium transition-colors"
          >
            <span>{guide.ctaLabel}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        {/* Previous / Next Navigation */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          {prev ? (
            <Link
              href={`/tutoriales/${prev.slug}`}
              className="bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[#F97316] rounded-xl p-4 transition-colors"
            >
              <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                <ArrowLeft className="w-3.5 h-3.5" />
                Guía anterior
              </span>
              <p className="text-sm font-semibold text-[var(--text-primary)] mt-1">
                {prev.title}
              </p>
            </Link>
          ) : (
            <div />
          )}

          {next && (
            <Link
              href={`/tutoriales/${next.slug}`}
              className="bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[#F97316] rounded-xl p-4 text-right transition-colors"
            >
              <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
                Siguiente guía
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
              <p className="text-sm font-semibold text-[var(--text-primary)] mt-1">
                {next.title}
              </p>
            </Link>
          )}
        </div>
      </article>
    </div>
  );
}
