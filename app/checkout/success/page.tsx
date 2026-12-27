import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SiteShell } from '@/components/site/shell';
import { LicenseReveal } from './reveal';

export const metadata: Metadata = { title: 'Your license key', robots: { index: false } };

export default function Success() {
  return (
    <SiteShell>
      <div className="wrap page">
        <h1>ধন্যবাদ! আপনার লাইসেন্স কী</h1>
        <p className="updated">Thank you for your purchase.</p>
        <Suspense fallback={<p>লোড হচ্ছে…</p>}>
          <LicenseReveal />
        </Suspense>
      </div>
    </SiteShell>
  );
}
