'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Download, ExternalLink, HardDriveDownload, Laptop, MonitorDown, ShieldCheck, Smartphone, WifiOff } from 'lucide-react';

const version = '1.0.0';
// Must be a verified, public HTTPS object-storage origin; private GitHub artifacts are not public.
const configuredOrigin = process.env.NEXT_PUBLIC_PINSTORE_DOWNLOAD_BASE || '';
function safeBase(origin: string): string | null {
  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
    return url.origin + url.pathname.replace(/\/$/, '');
  } catch { return null; }
}
const downloads = [
  { id: 'android', title: 'Android APK', detail: 'For Android phones and tablets · Download and install the signed APK.',
    filename: 'PINStore-Android.apk', icon: Smartphone, ext: 'APK', need: 'Android' },
  { id: 'windows', title: 'Windows Setup', detail: 'Normal desktop installer for Windows 10/11 (x64).',
    filename: 'PINStore-Windows-Setup.exe', icon: Laptop, ext: 'EXE', need: 'Windows x64' },
  { id: 'portable', title: 'Windows Portable', detail: 'Runs without a conventional installation on Windows (x64).',
    filename: 'PINStore-Windows-Portable.exe', icon: MonitorDown, ext: 'EXE', need: 'Windows x64' }
] as const;

export default function DownloadPage() {
  const base = useMemo(() => safeBase(configuredOrigin), []);
  const [device, setDevice] = useState('unknown');
  useEffect(() => {
    const agent = navigator.userAgent.toLowerCase();
    setDevice(/android/.test(agent) ? 'android' : /win/.test(agent) ? 'windows' : /iphone|ipad|ipod/.test(agent) ? 'ios' : 'desktop');
  }, []);

  return (
    <main style={{ maxWidth: 1050, margin: '0 auto', padding: '24px 16px 70px' }}>
      <Link href="/" className="btn secondary small" style={{ textDecoration: 'none' }}><ArrowLeft size={16}/> Back to PIN Store</Link>
      <header style={{ margin: '32px 0 25px' }}>
        <p className="badge good">PIN Store · Offline-first</p>
        <h1 style={{ fontSize: 'clamp(29px,5vw,43px)', margin: '12px 0' }}>Get PIN Store for your device</h1>
        <p className="muted" style={{ maxWidth: 760, fontSize: 16 }}>
          One grocery POS for Android, iPhone, Windows and Mac. Local products, stock, and sales
          continue working even without internet after your app is installed and initialized.
        </p>
        <div style={{ display:'flex', gap: 10, flexWrap:'wrap', marginTop: 20 }}>
          <Link className="btn" href="/install" style={{textDecoration:'none'}}><Download size={18}/> Install from browser (PWA)</Link>
          <Link className="btn secondary" href="/dev-test" style={{textDecoration:'none'}}>Run device diagnostics</Link>
        </div>
      </header>
      {!base && <section className="toast" role="status" style={{ padding: 16, marginBottom: 20, background: '#fff3df', color:'#715109' }}>
        Native installers have not been published to a public download host yet. Use the installable
        web app above. When the signed build is uploaded and verified, the official APK and EXE links will appear here.
      </section>}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 14 }}>
        {downloads.map(item => (
          <article key={item.id} className="card" style={{ display:'flex', flexDirection:'column', gap: 12 }}>
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center'}}>
              <item.icon size={31} color="#176b4d"/>
              <span className="badge">{item.ext} · {item.need}</span>
            </div>
            <h2 style={{fontSize:19, margin:0}}>{item.title}</h2>
            <p className="muted" style={{margin:0, flex:1}}>{item.detail}</p>
            {base
              ? <a className="btn" style={{textDecoration:'none'}} href={base + '/' + item.filename} rel="noopener noreferrer" aria-label={'Download ' + item.title}>
                  <HardDriveDownload size={18}/> Download {item.ext} <ExternalLink size={15}/>
                </a>
              : <span className="btn secondary" style={{ opacity: .65, cursor:'not-allowed' }}>
                  <WifiOff size={16}/> Awaiting signed release
                </span>}
            {device === item.id || (device === 'windows' && item.id === 'portable') ? <span className="badge good">For your device</span> : null}
          </article>
        ))}
      </section>
      <section className="card space-top">
        <h2 style={{marginTop:0}}>iPhone and Mac</h2>
        <p className="muted">
          On iPhone, use Safari → Share → Add to Home Screen. On Mac, install the browser app
          through Safari or Chrome. Native iOS and macOS signed installers are separate releases.
        </p>
        <Link href="/install">View device installation instructions →</Link>
      </section>
      <section className="card space-top">
        <h2 style={{marginTop:0}}><ShieldCheck size={19} style={{display:'inline',verticalAlign:'middle'}}/> Installation and data safety</h2>
        <p className="muted">
          Download only from the official PIN Store site. Verify the publisher and checksum when provided.
          Browser, Android and desktop apps store their local databases separately. Moving to a different
          platform requires an encrypted backup and explicit restore; live account sync is not yet available.
          Windows installers require code signing to avoid system warnings; an unsigned build is for developer tests only.
        </p>
        <p className="muted">Build version: {version}. Wired and wireless scanner support depends on hardware HID compatibility and device permissions.</p>
      </section>
    </main>
  );
}
