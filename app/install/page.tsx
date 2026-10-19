'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, CloudOff, Download, Laptop, MonitorDown, ShieldCheck, Smartphone, Usb, Wifi } from 'lucide-react';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type Platform = 'ios' | 'android' | 'desktop' | 'other';

function detectPlatform(): Platform {
  const agent = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(agent)) return 'ios';
  if (/android/.test(agent)) return 'android';
  if (/windows|macintosh|linux/.test(agent)) return 'desktop';
  return 'other';
}

const platforms = [
  { title: 'Android', icon: Smartphone, instruction: 'Chrome-এ PIN Store খুলুন, ব্রাউজারের মেনু থেকে Install app / Add to Home screen নির্বাচন করুন।' },
  { title: 'iPhone / iPad', icon: Smartphone, instruction: 'Safari-তে PIN Store খুলে Share → Add to Home Screen → Add চাপুন।' },
  { title: 'Windows', icon: Laptop, instruction: 'Chrome বা Edge-এ PIN Store খুলুন, address bar-এর Install icon অথবা browser menu-এর Install option ব্যবহার করুন।' },
  { title: 'Mac', icon: Laptop, instruction: 'Chrome-এ Install option ব্যবহার করুন অথবা সমর্থিত Safari-তে Add to Dock নির্বাচন করুন।' },
];

export default function InstallPage() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [platform, setPlatform] = useState<Platform>('other');
  const [installed, setInstalled] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    setPlatform(detectPlatform());
    const standalone = window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setInstalled(standalone);
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
      setStatus('PIN Store successfully installed.');
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  async function install() {
    if (!prompt) return;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      setStatus(choice.outcome === 'accepted'
        ? 'Installation requested. Follow the browser instructions.'
        : 'You can install PIN Store later from your browser menu.');
    } catch {
      setStatus('Use your browser menu to install PIN Store.');
    } finally {
      setPrompt(null);
    }
  }

  return (
    <main style={{ maxWidth: 1000, margin: '0 auto', padding: '28px 16px 70px' }}>
      <Link href="/" className="btn secondary small" style={{ textDecoration: 'none' }}>
        <ArrowLeft size={16} /> দোকানে ফিরুন
      </Link>

      <section style={{ marginTop: 30, marginBottom: 28 }}>
        <span className="badge good">Official web app · No app store required</span>
        <h1 style={{ fontSize: 'clamp(28px, 5vw, 43px)', margin: '13px 0 10px' }}>
          PIN Store আপনার ডিভাইসে ইনস্টল করুন
        </h1>
        <p className="muted" style={{ fontSize: 16, maxWidth: 720 }}>
          Android, iPhone, Windows ও Mac-এ PIN Store ব্যবহার করুন। প্রথমবার অনলাইনে অ্যাপ খুলে
          ইনস্টল করলে আগে লোড করা অংশ ইন্টারনেট ছাড়াও ব্যবহার করা যাবে।
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 22 }}>
          {installed
            ? <span className="btn secondary"><CheckCircle2 size={17} /> এই ডিভাইসে ইনস্টল করা আছে</span>
            : prompt
              ? <button className="btn" onClick={() => void install()}><Download size={17} /> Install PIN Store</button>
              : <span className="badge">নিচের ডিভাইসভিত্তিক নির্দেশনা অনুসরণ করুন</span>}
          <Link href="/download" className="btn secondary" style={{ textDecoration: 'none' }}>Android APK / Windows EXE</Link>
        </div>
        {status && <p role="status" className="toast space-top">{status}</p>}
        {platform === 'ios' && <p className="muted" style={{ marginTop: 12 }}>iPhone-এ Safari ব্যবহার করে Share → Add to Home Screen চাপুন।</p>}
      </section>

      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(225px, 1fr))', gap: 15 }}>
        {platforms.map(item => (
          <article className="card" key={item.title}>
            <item.icon size={28} color="#176b4d" />
            <h2 style={{ fontSize: 19, margin: '12px 0 8px' }}>{item.title}</h2>
            <p className="muted" style={{ margin: 0 }}>{item.instruction}</p>
          </article>
        ))}
      </section>

      <section className="card space-top">
        <h2 style={{ marginTop: 0 }}>ব্যবহারযোগ্য ডিভাইস ও সংযোগ</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 15 }}>
          <div><Wifi size={22} /><strong style={{ display: 'block' }}>Offline POS</strong><p className="muted">IndexedDB-তে বিক্রয় ও স্টক সংরক্ষণ হয়।</p></div>
          <div><Usb size={22} /><strong style={{ display: 'block' }}>USB / Bluetooth scanners</strong><p className="muted">Keyboard-wedge mode সমর্থিত ডিভাইসে বারকোড ইনপুট হিসেবে ব্যবহার করুন।</p></div>
          <div><MonitorDown size={22} /><strong style={{ display: 'block' }}>Receipt printing</strong><p className="muted">Browser print ব্যবহার করুন; বিশেষ thermal printer-এর জন্য ডিভাইসভিত্তিক সমর্থন প্রয়োজন।</p></div>
          <div><ShieldCheck size={22} /><strong style={{ display: 'block' }}>Local privacy</strong><p className="muted">বর্তমানে দোকানের ডেটা এই browser profile-এ থাকে।</p></div>
        </div>
      </section>

      <section className="card space-top">
        <h2 style={{ marginTop: 0 }}>ডেটা সুরক্ষা জরুরি</h2>
        <p className="muted">
          এই release-এ cloud account sync এখনো চালু নয়। ফোন হারালে, ব্রাউজারের storage মুছে গেলে
          বা অন্য ডিভাইসে গেলে ডেটা স্বয়ংক্রিয়ভাবে ফিরে আসবে না।
          Settings থেকে নিয়মিত JSON backup ডাউনলোড করে নিরাপদ স্থানে রাখুন।
        </p>
        <p className="muted"><CloudOff size={16} style={{ display: 'inline', verticalAlign: 'middle' }} /> Multi-device live sync, encrypted cloud backup এবং native installers ভবিষ্যৎ release-এর কাজ।</p>
        <Link href="/settings" className="btn secondary" style={{ textDecoration: 'none' }}>ব্যাকআপ সেটিংস দেখুন</Link>
      </section>
    </main>
  );
}
