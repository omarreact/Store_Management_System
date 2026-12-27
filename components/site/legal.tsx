import type { ReactNode } from 'react';
import { SiteShell } from './shell';
import { LEGAL_UPDATED } from '@/lib/site';

export function LegalPage({ title, bn, children }: { title: string; bn: string; children: ReactNode }) {
  return (
    <SiteShell>
      <div className="wrap page">
        <h1>{title}</h1>
        <p className="updated">Last updated {LEGAL_UPDATED}</p>
        <div className="prose">
          <p style={{ background: 'var(--wash)', padding: '14px 16px', borderRadius: 6 }}>{bn}</p>
          {children}
        </div>
      </div>
    </SiteShell>
  );
}
