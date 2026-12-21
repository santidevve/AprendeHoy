import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Vocaverso — Lectura inmersiva, audio TTS y repaso SRS',
    short_name: 'Vocaverso',
    description:
      'Aprende idiomas leyendo artículos reales, escuchando narración MS Edge TTS y consolidando vocabulario con repaso espaciado SM-2.',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#F5F5F4',
    theme_color: '#F97316',
    lang: 'es',
    categories: ['education', 'books', 'productivity'],
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
