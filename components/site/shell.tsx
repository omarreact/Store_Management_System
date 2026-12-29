import Link from 'next/link';
import type { ReactNode } from 'react';
import '@/app/site.css';
import { SELLER, SUPPORT_EMAIL } from '@/lib/site';
import { BrandLogo } from '@/components/brand-logo';

export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <div className="site">
      {/* React hoists this into <head>; Tiro Bangla is the headline face */}
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Tiro+Bangla&display=swap" precedence="default" />
      <header className="site-head">
        <div className="wrap">
          <Link href="/" className="logo" aria-label="PIN Store home">
            <BrandLogo size={40} title="" />
            <span>
              <b>PIN Store</b>
              <small>দোকান হিসাব</small>
            </span>
          </Link>
          <nav className="site-nav" aria-label="Main">
            <Link href="/#features" className="hide-sm">
              কী কী করে
            </Link>
            <Link href="/pricing">দাম</Link>
            <Link href="/support" className="hide-sm">
              সাহায্য
            </Link>
            <Link href="/download" className="cta" style={{ padding: '9px 16px', fontSize: 15 }}>
              ডাউনলোড
            </Link>
          </nav>
        </div>
      </header>
      <main>{children}</main>
      <footer className="site-foot">
        <div className="wrap">
          <p>
            © 2026 {SELLER}, Bangladesh. <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
            <br />
            Payments are processed by Paddle.com, our reseller and Merchant of Record.
          </p>
          <nav aria-label="Legal">
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/refund">Refund policy</Link>
            <Link href="/support">Support</Link>
            <Link href="/app">Web app</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
