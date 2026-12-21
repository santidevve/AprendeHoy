import { describe, expect, it } from 'vitest';
import {
  getAdjacentTutorials,
  getTutorialBySlug,
  searchTutorials,
  TUTORIAL_GUIDES,
} from '@/lib/tutorials';

describe('Tutorials catalog (/tutoriales)', () => {
  it('contains all 8 unique planned guide slugs with sections', () => {
    const expectedSlugs = [
      'primeros-pasos',
      'importar-url',
      'subir-y-pegar-textos',
      'lector-interactivo',
      'audio-tts',
      'repaso-srs',
      'estadisticas-y-progreso',
      'configuracion-y-atajos',
    ];
    expect(TUTORIAL_GUIDES).toHaveLength(8);
    const slugs = TUTORIAL_GUIDES.map((g) => g.slug);
    expect(new Set(slugs).size).toBe(8);
    for (const slug of expectedSlugs) {
      const guide = getTutorialBySlug(slug);
      expect(guide).toBeDefined();
      expect(guide!.sections.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('supports search and prev/next navigation across guides', () => {
    expect(searchTutorials('Anki').length).toBeGreaterThanOrEqual(1);
    expect(searchTutorials('MS Edge').length).toBeGreaterThanOrEqual(1);

    const firstAdj = getAdjacentTutorials('primeros-pasos');
    expect(firstAdj.prev).toBeNull();
    expect(firstAdj.next?.slug).toBe('importar-url');

    const lastAdj = getAdjacentTutorials('configuracion-y-atajos');
    expect(lastAdj.prev?.slug).toBe('estadisticas-y-progreso');
    expect(lastAdj.next).toBeNull();
  });
});
