import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteShell } from '@/components/site/shell';
import { DOWNLOAD_URL } from '@/lib/site';
import { TRIAL_DAYS, toBn } from '@/lib/license/shared';

export const metadata: Metadata = { title: 'Download for Windows', description: `Download PIN Store for Windows 10/11. ${TRIAL_DAYS}-day free trial.` };

export default function Download() {
  return (
    <SiteShell>
      <div className="wrap page">
        <h1>PIN Store ডাউনলোড করুন</h1>
        <p className="updated">Windows 10/11, 64-bit. {TRIAL_DAYS}-day free trial.</p>
        <p className="cta-row">
          <a className="cta" href={DOWNLOAD_URL}>
            Windows-এর জন্য ডাউনলোড (Setup.exe)
          </a>
          <Link className="cta quiet" href="/app">
            ব্রাউজারে চালান
          </Link>
        </p>
        <div className="prose" style={{ marginTop: 32 }}>
          <h2>ইনস্টল করার নিয়ম</h2>
          <ol>
            <li>ডাউনলোড হওয়া <b>PIN-Store-Setup.exe</b> ফাইলটি চালান।</li>
            <li>
              Windows “Windows protected your PC” দেখালে <b>More info → Run anyway</b> চাপুন। (আমাদের ডিজিটাল সার্টিফিকেট যুক্ত হলে এই সতর্কতা আর আসবে না।)
            </li>
            <li>ডেস্কটপের PIN Store আইকন থেকে খুলুন। {toBn(TRIAL_DAYS)} দিনের ফ্রি ট্রায়াল নিজে থেকে শুরু হবে।</li>
          </ol>
          <h2>আগে ওয়েব অ্যাপ ব্যবহার করেছেন?</h2>
          <p>
            ওয়েব অ্যাপের সেটিংস → ডেটা ব্যাকআপ থেকে JSON ব্যাকআপ নামিয়ে নিন, তারপর Windows অ্যাপের সেটিংসে সেটি রিস্টোর করুন। সব পণ্য, বিক্রয় আর বাকির হিসাব চলে আসবে।
          </p>
          <h2>নতুন ভার্সন</h2>
          <p>অ্যাপ নিজে থেকেই নতুন ভার্সন খোঁজে এবং ইন্টারনেট থাকলে আপডেট নামিয়ে রাখে; পরের বার খুললে আপডেট হয়ে যায়।</p>
        </div>
      </div>
    </SiteShell>
  );
}
