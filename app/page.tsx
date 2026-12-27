import Link from 'next/link';
import { SiteShell } from '@/components/site/shell';
import { Khata } from '@/components/site/khata';
import { Price } from '@/components/site/buy';
import { DOWNLOAD_URL } from '@/lib/site';
import { TRIAL_DAYS, toBn } from '@/lib/license/shared';

const features = [
  {
    title: 'বিক্রয় ও ক্যাশ মেমো',
    en: 'Point of sale and receipts',
    text: 'বারকোড স্ক্যান বা নাম লিখে পণ্য যোগ করুন, ছাড় দিন, নগদ বা বিকাশে টাকা নিন, মেমো প্রিন্ট করুন। ফেরত ও বাতিলও হয়।',
  },
  {
    title: 'স্টক ও মেয়াদ',
    en: 'Stock and expiry',
    text: 'প্রতিটি বিক্রয় ও ক্রয়ে স্টক নিজে থেকে বদলায়। কম স্টক আর মেয়াদ শেষ হতে চলা পণ্যের তালিকা ড্যাশবোর্ডেই দেখবেন। FIFO পদ্ধতিতে আসল লাভ হিসাব হয়।',
  },
  {
    title: 'বাকির খাতা',
    en: 'Customer and supplier dues',
    text: 'কোন কাস্টমারের কাছে কত বাকি, কোন সাপ্লায়ারকে কত দিতে হবে, এক জায়গায়। WhatsApp-এ বাকির রিমাইন্ডার পাঠাতে পারবেন।',
  },
  {
    title: 'রিপোর্ট',
    en: 'Reports',
    text: 'দিন, সপ্তাহ বা মাসের বিক্রয়, লাভ, খরচ ও বাকি। PDF হিসেবে নামিয়ে রাখুন বা হিসাবরক্ষককে পাঠান।',
  },
];

const faq = [
  {
    q: 'ইন্টারনেট না থাকলে চলবে?',
    a: 'হ্যাঁ। সব তথ্য আপনার কম্পিউটারেই থাকে। লাইসেন্স চালু করতে শুধু একবার ইন্টারনেট লাগে। ইন্টারনেট থাকলে ব্যাকআপ নিজে থেকেই Google Drive-এ চলে যায়।',
  },
  {
    q: 'কম্পিউটার নষ্ট হলে তথ্য হারাবে?',
    a: 'না, যদি ব্যাকআপ চালু থাকে। অ্যাপ প্রতিদিন কম্পিউটারের একটি ফোল্ডারে ব্যাকআপ রাখে, আর Google Drive সংযোগ করলে সেখানেও। নতুন কম্পিউটারে ব্যাকআপ ফাইল খুললেই সব ফিরে আসে।',
  },
  {
    q: 'একটি লাইসেন্স কয়টি কম্পিউটারে চলে?',
    a: 'একটিতে। নতুন কম্পিউটারে নিতে চাইলে পুরোনোটির সেটিংস থেকে লাইসেন্স সরিয়ে নতুনটিতে চালু করুন। পুরোনো কম্পিউটার নষ্ট হয়ে গেলে সাপোর্টে লিখুন, আমরা সরিয়ে দেব।',
  },
  {
    q: 'প্রতি মাসে টাকা দিতে হবে?',
    a: 'না। একবার কিনলে সারাজীবন ব্যবহার করবেন। কোনো মাসিক ফি নেই।',
  },
  {
    q: 'কোন কম্পিউটারে চলবে?',
    a: 'Windows 10 বা 11 (৬৪-বিট)। সাধারণ যেকোনো ল্যাপটপ বা ডেস্কটপেই চলে। ব্রাউজারে চালাতে চাইলে ওয়েব অ্যাপও আছে।',
  },
];

export default function Landing() {
  return (
    <SiteShell>
      <div className="wrap">
        <section className="hero">
          <div>
            <h1>
              খাতার হিসাব,
              <br />
              এখন কম্পিউটারে।
            </h1>
            <p className="lede">
              বিক্রয়, স্টক, বাকি আর লাভের হিসাব রাখার সহজ সফটওয়্যার, মুদি দোকান, ফার্মেসি আর ছোট দোকানের জন্য। ইন্টারনেট ছাড়াও চলে, তথ্য থাকে আপনার
              কম্পিউটারে।
              <span className="en">Shop management for Windows: sales, stock, dues and profit. Works offline.</span>
            </p>
            <div className="cta-row">
              <a className="cta" href={DOWNLOAD_URL}>
                ফ্রি ডাউনলোড ({toBn(TRIAL_DAYS)} দিন ট্রায়াল)
              </a>
              <Link className="cta quiet" href="/pricing">
                দাম দেখুন
              </Link>
            </div>
            <p className="fine">Windows 10/11 এর জন্য। ট্রায়ালে কার্ড বা রেজিস্ট্রেশন লাগে না।</p>
          </div>
          <Khata />
        </section>
      </div>

      <section className="band" id="features">
        <div className="wrap">
          <h2>দোকানের প্রতিদিনের কাজ, এক জায়গায়</h2>
          <p className="intro">লাল খাতায় যা লিখতেন, সবই আছে। সঙ্গে হিসাবটা নিজে থেকে মিলে যায়।</p>
          <ul className="ledger-list">
            {features.map((f) => (
              <li key={f.title}>
                <h3>
                  {f.title}
                  <span className="en">{f.en}</span>
                </h3>
                <p>{f.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="band">
        <div className="wrap two">
          <div>
            <h2>অফলাইনে চলে, নিজে থেকে ব্যাকআপ রাখে</h2>
          </div>
          <div className="measure">
            <p>
              কারেন্ট বা ইন্টারনেট গেলেও বিক্রি থামবে না। PIN Store আপনার কম্পিউটারেই চলে, কোনো সার্ভারের ওপর নির্ভর করে না।
            </p>
            <p>
              প্রতিদিন একটি ব্যাকআপ যায় কম্পিউটারের <b>Documents\PIN Store Backups</b> ফোল্ডারে। Google অ্যাকাউন্ট যুক্ত করলে ইন্টারনেট এলেই আপনার নিজের Google
              Drive-এও ব্যাকআপ চলে যায়। আপনার হিসাব আমরা দেখতে পাই না।
            </p>
            <p className="en">Daily local backups plus automatic backup to your own Google Drive. We never see your shop data.</p>
          </div>
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <h2>শুরু করতে চার ধাপ</h2>
          <p className="intro">আগে ব্যবহার করে দেখুন, পছন্দ হলে কিনুন।</p>
          <ol className="steps">
            <li>
              <b>ডাউনলোড করুন</b>
              <span>Setup ফাইল চালিয়ে ইনস্টল করুন।</span>
            </li>
            <li>
              <b>{toBn(TRIAL_DAYS)} দিন ফ্রি চালান</b>
              <span>সব ফিচার খোলা, কোনো শর্ত নেই।</span>
            </li>
            <li>
              <b>লাইসেন্স কিনুন</b>
              <span>
                একবারের দাম: <Price />
              </span>
            </li>
            <li>
              <b>কী বসান</b>
              <span>সেটিংস → লাইসেন্স। ট্রায়ালের সব তথ্য থেকে যায়।</span>
            </li>
          </ol>
        </div>
      </section>

      <section className="band faq">
        <div className="wrap">
          <h2>প্রশ্ন ও উত্তর</h2>
          <div style={{ marginTop: 20 }}>
            {faq.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
