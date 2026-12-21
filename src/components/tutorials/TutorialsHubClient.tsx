'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, BookMarked, Clock, Search, Sparkles } from 'lucide-react';
import {
  searchTutorials,
  TUTORIAL_CATEGORIES,
  type TutorialGuide,
} from '@/lib/tutorials';

interface TutorialsHubClientProps {
  guides: TutorialGuide[];
}

export function TutorialsHubClient({ guides }: TutorialsHubClientProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    if (!query.trim()) return guides;
    return searchTutorials(query);
  }, [guides, query]);

  const grouped = useMemo(() => {
    return TUTORIAL_CATEGORIES.map((category) => ({
      category,
      items: filtered.filter((g) => g.category === category),
    })).filter((group) => group.items.length > 0);
  }, [filtered]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Tutoriales de Vocaverso
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-0.5">
            Guías detalladas paso a paso para dominar lectura interactiva, MS Edge TTS, SRS y PWA
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar guía (ej. URL, TTS, Anki)..."
            className="w-full pl-9 pr-3.5 py-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-faint)] focus:outline-none focus:ring-2 focus:ring-[#F97316]/30 focus:border-[#F97316]"
          />
        </div>
      </header>

      {/* Featured Quickstart Card */}
      {!query.trim() && (
        <div className="bg-[var(--accent-soft-bg)] border border-[var(--accent-soft-border)] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)]">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              Ruta recomendada · 5 minutos
            </span>
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              Empieza aquí: configura tu idioma y domina tu primera lectura
            </h2>
            <p className="text-sm text-[var(--text-secondary)] max-w-2xl">
              Sigue la guía paso a paso para ajustar tu nivel CEFR, importar un artículo desde URL, escuchar narración neuronal y crear tus primeras tarjetas SRS.
            </p>
          </div>
          <Link
            href="/tutoriales/primeros-pasos"
            className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-medium transition-colors"
          >
            <span>Leer primeros pasos</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Categorized Grid */}
      {grouped.length === 0 ? (
        <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-10 text-center space-y-2">
          <BookMarked className="w-7 h-7 mx-auto text-[var(--text-faint)]" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No hay tutoriales que coincidan con &ldquo;{query}&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="text-xs font-medium text-[var(--accent-text)] hover:underline"
          >
            Ver todas las guías
          </button>
        </div>
      ) : (
        <div className="space-y-8">
          {grouped.map((group) => (
            <section key={group.category} className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                {group.category}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {group.items.map((guide) => (
                  <Link
                    key={guide.slug}
                    href={`/tutoriales/${guide.slug}`}
                    className="group bg-[var(--bg-card)] border border-[var(--border-default)] hover:border-[#F97316] rounded-xl p-5 shadow-[var(--shadow-card)] flex flex-col justify-between gap-4 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                        <span className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] font-medium">
                          {guide.category}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          {guide.readingMinutes} min
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)] transition-colors">
                        {guide.title}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                        {guide.summary}
                      </p>
                    </div>

                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)]">
                      <span>Abrir guía</span>
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
