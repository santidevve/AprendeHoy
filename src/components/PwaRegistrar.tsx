'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export type InstallPromptOutcome = 'accepted' | 'dismissed' | 'unavailable';

export interface PwaContextValue {
  canInstall: boolean;
  isInstalled: boolean;
  isIos: boolean;
  promptInstall: () => Promise<InstallPromptOutcome>;
}

export const PwaContext = createContext<PwaContextValue | null>(null);

function getStandaloneSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    'standalone' in window.navigator &&
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return mediaStandalone || iosStandalone;
}

function subscribeStandalone(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const mediaQuery = window.matchMedia('(display-mode: standalone)');
  mediaQuery.addEventListener('change', callback);
  window.addEventListener('appinstalled', callback);
  return () => {
    mediaQuery.removeEventListener('change', callback);
    window.removeEventListener('appinstalled', callback);
  };
}

function getIosSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIosDevice = /iphone|ipad|ipod/i.test(ua);
  const isIpadOs =
    window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
  return isIosDevice || isIpadOs;
}

function subscribeNoop(): () => void {
  return () => {};
}

function getFalseServerSnapshot(): boolean {
  return false;
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installedViaPrompt, setInstalledViaPrompt] = useState(false);

  const standaloneMode = useSyncExternalStore(
    subscribeStandalone,
    getStandaloneSnapshot,
    getFalseServerSnapshot
  );
  const isIos = useSyncExternalStore(
    subscribeNoop,
    getIosSnapshot,
    getFalseServerSnapshot
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setInstalledViaPrompt(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    let cleanupLoad: (() => void) | undefined;
    if ('serviceWorker' in navigator) {
      const registerServiceWorker = async () => {
        try {
          await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        } catch {
          // Safe catch if /sw.js does not exist yet (M1) or SW is blocked
        }
      };

      if (document.readyState === 'complete') {
        void registerServiceWorker();
      } else {
        const onLoad = () => {
          void registerServiceWorker();
        };
        window.addEventListener('load', onLoad, { once: true });
        cleanupLoad = () => window.removeEventListener('load', onLoad);
      }
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      cleanupLoad?.();
    };
  }, []);

  const isInstalled = standaloneMode || installedViaPrompt;

  const promptInstall = useCallback(async (): Promise<InstallPromptOutcome> => {
    if (!deferredPrompt) return 'unavailable';
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (outcome === 'accepted') {
        setInstalledViaPrompt(true);
      }
      return outcome;
    } catch {
      setDeferredPrompt(null);
      return 'unavailable';
    }
  }, [deferredPrompt]);

  const value = useMemo<PwaContextValue>(
    () => ({
      canInstall: Boolean(deferredPrompt) && !isInstalled,
      isInstalled,
      isIos,
      promptInstall,
    }),
    [deferredPrompt, isInstalled, isIos, promptInstall]
  );

  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}

export const PwaRegistrar = PwaProvider;

export function usePwaInstall(): PwaContextValue {
  const ctx = useContext(PwaContext);
  if (!ctx) {
    throw new Error('usePwaInstall debe usarse dentro de PwaRegistrar / PwaProvider');
  }
  return ctx;
}
