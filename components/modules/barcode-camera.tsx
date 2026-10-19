'use client';

import { useEffect, useRef } from 'react';
import type { Html5Qrcode } from 'html5-qrcode';

export interface BarcodeCameraProps {
  onScan: (code: string) => void;
  onError?: (message: string) => void;
}

/** Camera adapter used by POS. Hardware keyboard-wedge scanners use the same POS input. */
export function BarcodeCamera({ onScan, onError }: BarcodeCameraProps) {
  const scanRef = useRef(onScan);
  const errorRef = useRef(onError);
  const recentRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  scanRef.current = onScan;
  errorRef.current = onError;

  useEffect(() => {
    let closed = false;
    let started = false;
    let scanner: Html5Qrcode | null = null;
    async function begin() {
      try {
        const { Html5Qrcode: QrcodeReader } = await import('html5-qrcode');
        if (closed) return;
        const reader = new QrcodeReader('pinstore-camera-reader');
        scanner = reader;
        if (closed) return;
        await reader.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 160 } },
          (decoded) => {
            const code = decoded.trim();
            if (!code) return;
            const time = Date.now();
            if (recentRef.current.code === code && time - recentRef.current.time < 1400) return;
            recentRef.current = { code, time };
            if ('vibrate' in navigator) navigator.vibrate(35);
            scanRef.current(code);
          },
          () => { /* barcode not in current video frame */ }
        );
        started = true;
        if (closed) await reader.stop();
      } catch (error) {
        if (!closed) errorRef.current?.(error instanceof Error ? error.message : 'Unable to start camera scanner.');
      }
    }
    void begin();
    return () => {
      closed = true;
      if (scanner) {
        const reader = scanner;
        if (started) void reader.stop().catch(() => undefined).finally(() => { try { reader.clear(); } catch { /* already cleared */ } });
      }
    };
  }, []);

  return (
    <section className="scanner" aria-label="Live camera barcode scanner">
      <div id="pinstore-camera-reader" />
      <p className="muted" style={{ fontSize: 12, textAlign: 'center' }}>
        Point the camera at a product barcode. Scanning remains active until you close it.
      </p>
    </section>
  );
}
