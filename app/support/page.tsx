import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteShell } from '@/components/site/shell';
import { SUPPORT_EMAIL } from '@/lib/site';

export const metadata: Metadata = { title: 'Support' };

export default function Support() {
  return (
    <SiteShell>
      <div className="wrap page">
        <h1>সাহায্য</h1>
        <p className="updated">Support: we reply within one working day.</p>
        <div className="prose">
          <p>
            ইমেইল করুন: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>। লাইসেন্স সংক্রান্ত প্রশ্নে আপনার কী-এর শেষ ৫টি অক্ষর বা Paddle অর্ডার নম্বর লিখে দিন।
          </p>
          <h2>লাইসেন্স কী হারিয়ে গেছে</h2>
          <p>পেমেন্টের ইমেইলটি খুঁজুন, অথবা আমাদের লিখুন; কেনার সময় দেওয়া ইমেইল থেকে লিখলে আমরা কী আবার পাঠিয়ে দেব।</p>
          <h2>নতুন কম্পিউটারে নিতে চাই</h2>
          <p>পুরোনো কম্পিউটারে: সেটিংস → লাইসেন্স → “এই কম্পিউটার থেকে লাইসেন্স সরান”। তারপর নতুনটিতে কী বসান। পুরোনো কম্পিউটার নষ্ট হলে আমাদের লিখুন।</p>
          <h2>তথ্য নতুন কম্পিউটারে নেওয়া</h2>
          <p>
            পুরোনো কম্পিউটারের <b>Documents\PIN Store Backups</b> ফোল্ডার থেকে সর্বশেষ ফাইলটি নিন, অথবা Google Drive ব্যাকআপ ব্যবহার করুন। নতুন কম্পিউটারে সেটিংস → ডেটা
            ব্যাকআপ → রিস্টোর।
          </p>
          <h2>টাকা ফেরত</h2>
          <p>
            কেনার ১৪ দিনের মধ্যে: <Link href="/refund">রিফান্ড পলিসি</Link> দেখুন।
          </p>
        </div>
      </div>
    </SiteShell>
  );
}
