'use client';
import { useEffect, useState } from 'react';
import { PADDLE, PRICE_FALLBACK } from '@/lib/site';

type PaddleEvent = { name?: string; data?: { transaction_id?: string; customer?: { email?: string } } };
type PaddleJs = {
  Environment: { set(env: string): void };
  Initialize(opts: { token: string; eventCallback?: (e: PaddleEvent) => void }): void;
  Checkout: { open(opts: { items: { priceId: string; quantity: number }[]; settings?: Record<string, unknown> }): void };
  PricePreview(opts: { items: { priceId: string; quantity: number }[] }): Promise<{ data: { details: { lineItems: { formattedTotals: { total: string } }[] } } }>;
};
declare global {
  interface Window {
    Paddle?: PaddleJs;
  }
}

let loading: Promise<PaddleJs | null> | null = null;

/** Loads Paddle.js once. Resolves null when Paddle is not configured yet (env vars missing). */
function loadPaddle(): Promise<PaddleJs | null> {
  if (!PADDLE.clientToken || !PADDLE.priceId) return Promise.resolve(null);
  return (loading ??= new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.paddle.com/paddle/v2/paddle.js';
    s.async = true;
    s.onload = () => {
      const P = window.Paddle;
      if (!P) return resolve(null);
      if (PADDLE.env === 'sandbox') P.Environment.set('sandbox');
      P.Initialize({
        token: PADDLE.clientToken,
        eventCallback: (e) => {
          // Payment done: go to the page that shows the license key (it waits for our webhook).
          if (e.name === 'checkout.completed' && e.data?.transaction_id) {
            window.location.href = `/checkout/success/?txn=${encodeURIComponent(e.data.transaction_id)}`;
          }
        },
      });
      resolve(P);
    };
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  }));
}

export function usePrice() {
  const [price, setPrice] = useState(PRICE_FALLBACK);
  useEffect(() => {
    void loadPaddle().then(async (P) => {
      if (!P) return;
      try {
        const r = await P.PricePreview({ items: [{ priceId: PADDLE.priceId, quantity: 1 }] });
        const total = r.data.details.lineItems[0]?.formattedTotals.total;
        if (total) setPrice(total);
      } catch {
        /* keep the fallback text */
      }
    });
  }, []);
  return price;
}

export function Price() {
  const price = usePrice();
  return <>{price || '—'}</>;
}

export function BuyButton({ label = 'লাইসেন্স কিনুন' }: { label?: string }) {
  const [state, setState] = useState<'idle' | 'opening' | 'unavailable'>('idle');
  const buy = async () => {
    setState('opening');
    const P = await loadPaddle();
    if (!P) return setState('unavailable');
    P.Checkout.open({ items: [{ priceId: PADDLE.priceId, quantity: 1 }], settings: { displayMode: 'overlay', theme: 'light', locale: 'en' } });
    setState('idle');
  };
  return (
    <>
      <button className="cta" onClick={buy} disabled={state === 'opening'}>
        {state === 'opening' ? 'চেকআউট খুলছে…' : label}
      </button>
      {state === 'unavailable' && (
        <p className="error-text" role="alert">
          অনলাইন পেমেন্ট এখনো চালু হয়নি। ফ্রি ট্রায়াল ডাউনলোড করে ব্যবহার শুরু করুন, অথবা সাপোর্টে লিখুন।
        </p>
      )}
    </>
  );
}
