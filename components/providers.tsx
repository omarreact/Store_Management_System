'use client';
import { useEffect } from 'react';
import { flushSyncQueue } from '@/lib/sheets';
import { useAppStore } from '@/stores/app-store';
export function Providers({children}:{children:React.ReactNode}){const setOnline=useAppStore(s=>s.setOnline);useEffect(()=>{const update=()=>{setOnline(navigator.onLine);if(navigator.onLine)void flushSyncQueue().catch(console.error)};update();window.addEventListener('online',update);window.addEventListener('offline',update);if('serviceWorker'in navigator)void navigator.serviceWorker.register('/sw.js').catch(console.error);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)}},[setOnline]);return children;}
