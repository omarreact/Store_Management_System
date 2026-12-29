'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, Boxes, Home, Menu, Moon, ShoppingBag, ShoppingCart, Sun, Users, BarChart3, Settings, ChevronRight, X, Wifi, WifiOff, Cloud } from 'lucide-react';
import { useAppStore } from '@/stores/app-store';
import { getLastSyncedAt } from '@/lib/sheets';
import { Dashboard } from '@/components/modules/dashboard';
import { Products } from '@/components/modules/products';
import { POS } from '@/components/modules/pos';
import { Parties } from '@/components/modules/parties';
import { Purchases } from '@/components/modules/purchases';
import { Reports } from '@/components/modules/reports';
import { SettingsPage } from '@/components/modules/settingspage';
import { pageInfo } from '@/components/modules/shared';
import { BrandLogo } from '@/components/brand-logo';

type Page = 'dashboard' | 'products' | 'pos' | 'parties' | 'purchases' | 'reports' | 'settings';

const nav = [
  { id: 'dashboard', label: 'ড্যাশবোর্ড', href: '/app', icon: Home },
  { id: 'pos', label: 'বিক্রয় / POS', href: '/app/pos', icon: ShoppingCart },
  { id: 'products', label: 'পণ্য ও স্টক', href: '/app/products', icon: Boxes },
  { id: 'purchases', label: 'ক্রয়', href: '/app/purchases', icon: ShoppingBag },
  { id: 'parties', label: 'পার্টি ও বাকি', href: '/app/parties', icon: Users },
  { id: 'reports', label: 'রিপোর্ট', href: '/app/reports', icon: BarChart3 },
  { id: 'settings', label: 'সেটিংস', href: '/app/settings', icon: Settings },
] as const;

/** Keep the browser / installed-app bar colour in step with the app's own dark-mode switch. */
function setThemeColor(dark: boolean) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0b1716' : '#0a7c74');
}

export function StoreApp({ page }: { page: Page }) {
  const pathname = (usePathname() || '/app').replace(/\/$/, '') || '/app';
  const online = useAppStore((s) => s.online);
  const sync = useAppStore((s) => s.sync);
  const updateReady = useAppStore((s) => s.updateReady);
  const dbError = useAppStore((s) => s.dbError);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const isDark = localStorage.getItem('mudi-dark') === '1';
    setDark(isDark);
    if (isDark) document.documentElement.classList.add('theme-dark');
    else document.documentElement.classList.remove('theme-dark');
    setThemeColor(isDark);
  }, []);

  useEffect(() => {
    document.title = page === 'dashboard' ? 'PIN Store — দোকান হিসাব' : `${pageInfo[page][0]} · PIN Store`;
  }, [page]);

  const toggleDark = () => {
    setDark((v) => {
      const next = !v;
      localStorage.setItem('mudi-dark', next ? '1' : '0');
      if (next) document.documentElement.classList.add('theme-dark');
      else document.documentElement.classList.remove('theme-dark');
      setThemeColor(next);
      return next;
    });
  };

  return (
    <div className={dark ? 'theme-dark' : ''}>
      <div className="app-shell">
        <aside className={`sidebar ${menuOpen ? 'show' : ''}`}>
          <div className="brand">
            <BrandLogo size={42} />
            <div>
              <strong>PIN Store</strong>
              <small>দোকান হিসাব</small>
            </div>
            <button className="mobile-menu btn secondary small" onClick={() => setMenuOpen(false)} aria-label="Close menu">
              <X size={18} />
            </button>
          </div>
          <div className="nav-label">মেনু</div>
          <nav className="nav-list">
            {nav.map((item) => (
              <Link
                key={item.id}
                onClick={() => setMenuOpen(false)}
                className={`nav-link ${pathname === item.href || (item.href !== '/app' && pathname.startsWith(item.href)) ? 'active' : ''}`}
                href={item.href}
              >
                <item.icon size={18} />
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="side-bottom">
            <b>
              <Activity size={14} style={{ display: 'inline', marginRight: 6 }} />
              আপনার ডেটা নিরাপদ
            </b>
            <span>এই ডিভাইসেই সংরক্ষিত থাকে</span>
          </div>
          <a className="made-by" href="https://pincodeit.com" target="_blank" rel="noopener noreferrer">
            Made by <b>PINCODE IT</b>
          </a>
        </aside>
        <main className="main">
          <header className="topbar">
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <button className="mobile-menu btn secondary small" onClick={() => setMenuOpen(true)} aria-label="Open menu">
                <Menu size={18} />
              </button>
              <span className="mobile-brand"><BrandLogo size={28} /></span>
              <span className="crumb">
                <span className="crumb-root">PIN Store <ChevronRight size={13} style={{ display: 'inline', verticalAlign: 'middle' }} /> </span>{pageInfo[page][0]}
              </span>
            </div>
            <div className="top-actions">
              <div className="status">
                <span className={`dot ${online ? '' : 'off'}`}></span>
                {online ? (
                  <>
                    <Wifi size={14} />
                    অনলাইন
                  </>
                ) : (
                  <>
                    <WifiOff size={14} />
                    অফলাইন
                  </>
                )}
              </div>
              {sync.status !== 'idle' && sync.status !== 'not-configured' && (
                <Link href="/app/settings" className="status" title={sync.error ?? ''}>
                  <Cloud size={14} />
                  {sync.status === 'syncing' && 'ব্যাকআপ চলছে…'}
                  {sync.status === 'ok' && (sync.lastSyncedAt ?? getLastSyncedAt() ? 'ব্যাকআপ আপ-টু-ডেট' : 'ব্যাকআপ প্রস্তুত')}
                  {sync.status === 'error' && 'ব্যাকআপ ব্যর্থ'}
                  {sync.status === 'offline' && 'ব্যাকআপ অপেক্ষায়'}
                  {sync.status === 'needs-login' && 'Google-এ আবার সংযোগ দিন'}
                </Link>
              )}
              <button className="btn secondary small" onClick={toggleDark} aria-label="Toggle dark mode">
                {dark ? <Sun size={16} /> : <Moon size={16} />}
              </button>
            </div>
          </header>
          {updateReady && (
            <div className="banner" role="status">
              অ্যাপের নতুন সংস্করণ প্রস্তুত।
              <button className="btn small" onClick={() => window.location.reload()}>এখনই নতুন করুন</button>
            </div>
          )}
          {dbError && (
            <div className="banner error" role="alert">
              ব্রাউজারের স্টোরেজ চালু করা যায়নি, তাই তথ্য সংরক্ষিত হবে না। প্রাইভেট/ইনকগনিটো মোড বন্ধ করে বা অন্য ব্রাউজারে খুলুন। ({dbError})
            </div>
          )}
          {page === 'dashboard' ? (
            <Dashboard />
          ) : page === 'products' ? (
            <Products />
          ) : page === 'pos' ? (
            <POS />
          ) : page === 'parties' ? (
            <Parties />
          ) : page === 'purchases' ? (
            <Purchases />
          ) : page === 'reports' ? (
            <Reports />
          ) : (
            <SettingsPage />
          )}
        </main>
      </div>
    </div>
  );
}
