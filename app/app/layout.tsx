import type { Metadata } from 'next';
import { Providers } from '@/components/providers';
import { LicenseGate } from '@/components/license-gate';

export const metadata: Metadata = {
  title: 'দোকান হিসাব',
  manifest: '/manifest.webmanifest',
  robots: { index: false },
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <LicenseGate>{children}</LicenseGate>
    </Providers>
  );
}
