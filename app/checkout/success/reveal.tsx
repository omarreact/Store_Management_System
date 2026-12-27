'use client';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { LICENSE_API_BASE } from '@/lib/license/shared';
import { DOWNLOAD_URL, SUPPORT_EMAIL } from '@/lib/site';

type State = { kind: 'waiting' } | { kind: 'ready'; key: string; email: string | null } | { kind: 'error'; message: string };

/** Paddle's webhook usually reaches us within seconds; poll for up to ~2 minutes. */
export function LicenseReveal() {
  const txn = useSearchParams().get('txn') ?? '';
  const [state, setState] = useState<State>({ kind: 'waiting' });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!/^txn_[a-z0-9]+$/.test(txn)) {
      setState({ kind: 'error', message: 'এই পাতার লিংকে লেনদেনের নম্বর নেই।' });
      return;
    }
    let stop = false;
    let tries = 0;
    const poll = async () => {
      tries++;
      try {
        const res = await fetch(`${LICENSE_API_BASE}/api/license/by-transaction?txn=${encodeURIComponent(txn)}`, { cache: 'no-store' });
        const data = (await res.json()) as { key?: string; email?: string | null };
        if (res.ok && data.key) return !stop && setState({ kind: 'ready', key: data.key, email: data.email ?? null });
      } catch {
        /* retry */
      }
      if (stop) return;
      if (tries >= 40) return setState({ kind: 'error', message: 'কী তৈরি হতে দেরি হচ্ছে। কয়েক মিনিট পরে পাতাটি আবার খুলুন, অথবা সাপোর্টে লিখুন।' });
      setTimeout(poll, 3000);
    };
    void poll();
    return () => {
      stop = true;
    };
  }, [txn]);

  if (state.kind === 'waiting') return <p className="lede">পেমেন্ট নিশ্চিত হচ্ছে, কী তৈরি হচ্ছে… (সাধারণত কয়েক সেকেন্ড)</p>;
  if (state.kind === 'error')
    return (
      <div className="prose">
        <p className="error-text">{state.message}</p>
        <p>
          সাপোর্ট: <a href={`mailto:${SUPPORT_EMAIL}?subject=License%20key%20${encodeURIComponent(txn)}`}>{SUPPORT_EMAIL}</a> (লেনদেন নম্বর: {txn || '—'})
        </p>
      </div>
    );

  const copy = async () => {
    await navigator.clipboard.writeText(state.key).catch(() => {});
    setCopied(true);
  };
  return (
    <div className="prose">
      <div className="keybox">{state.key}</div>
      <p className="cta-row">
        <button className="cta quiet" onClick={copy}>
          {copied ? 'কপি হয়েছে' : 'কী কপি করুন'}
        </button>
        <a className="cta" href={DOWNLOAD_URL}>
          PIN Store ডাউনলোড
        </a>
      </p>
      <h2>এরপর কী করবেন</h2>
      <ol>
        <li>কী-টি কোথাও লিখে বা সেভ করে রাখুন। {state.email ? `${state.email}-এ ইমেইলেও পাঠানো হয়েছে।` : ''}</li>
        <li>PIN Store খুলুন → সেটিংস → লাইসেন্স → কী বসিয়ে “চালু করুন” চাপুন (একবার ইন্টারনেট লাগবে)।</li>
        <li>
          ব্রাউজারে চালালে <Link href="/app/settings/#license">ওয়েব অ্যাপের সেটিংস</Link> থেকেও চালু করা যায়।
        </li>
      </ol>
      <p className="en">Keep this key safe. Open PIN Store → Settings → License, paste the key and press activate. One key works on one PC.</p>
    </div>
  );
}
