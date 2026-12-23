import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { PwaRegistrar } from '@/components/PwaRegistrar';
import { ThemeProvider } from '@/components/ThemeProvider';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('vocaverso-theme');if(t==='dark'){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';}else{document.documentElement.classList.remove('dark');document.documentElement.style.colorScheme='light';}}catch(e){}})();`;

export const metadata: Metadata = {
  title: {
    default: 'Vocaverso — Lectura inmersiva, audio TTS y repaso SRS',
    template: '%s · Vocaverso',
  },
  description:
    'Aprende idiomas leyendo artículos reales, escuchando narración neuronal con MS Edge TTS y consolidando vocabulario con repaso espaciado SM-2, con Teacher Virtual por voz opcional.',
  applicationName: 'Vocaverso',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Vocaverso',
    statusBarStyle: 'default',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F97316' },
    { media: '(prefers-color-scheme: dark)', color: '#0F0F11' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] font-sans antialiased">
        <ThemeProvider>
          <PwaRegistrar>{children}</PwaRegistrar>
        </ThemeProvider>
      </body>
    </html>
  );
}
