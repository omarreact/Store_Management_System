'use client';
import { useEffect } from 'react';
import { startAutomation } from '@/lib/auto';
import { useAppStore } from '@/stores/app-store';

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

export function Providers({ children }: { children: React.ReactNode }) {
  const setOnline = useAppStore((s) => s.setOnline);
  const setUpdateReady = useAppStore((s) => s.setUpdateReady);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    const stopAutomation = startAutomation();

    if ('serviceWorker' in navigator) {
      // The very first install also fires 'controllerchange'; skip only that one. Every later takeover is
      // a new version: tell the user instead of reloading under their feet (the POS cart lives in memory).
      let skipNext = !navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (skipNext) skipNext = false;
        else setUpdateReady(true);
      });
      void navigator.serviceWorker.register(`${BASE}/sw.js`, { scope: `${BASE}/` }).then((reg) => reg.update().catch(() => {})).catch(console.error);
    }

    return () => {
      stopAutomation();
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, [setOnline, setUpdateReady]);

  return children;
}
