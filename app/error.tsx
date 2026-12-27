'use client';
import { useEffect } from 'react';

/** Last line of defence: a crash in one screen must never look like lost data. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div style={{ maxWidth: 520, margin: '12vh auto', padding: 24, textAlign: 'center', fontFamily: 'inherit' }}>
      <h1 style={{ fontSize: 24 }}>কিছু একটা সমস্যা হয়েছে</h1>
      <p style={{ color: '#5b6b61' }}>আপনার দোকানের তথ্য এই ডিভাইসে নিরাপদ আছে। পেজটি আবার চালু করুন।</p>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 18 }}>
        <button className="btn" onClick={() => reset()}>আবার চেষ্টা করুন</button>
        <button className="btn secondary" onClick={() => (window.location.href = (process.env.NEXT_PUBLIC_BASE_PATH ?? '') + '/app/')}>হোম</button>
      </div>
    </div>
  );
}
