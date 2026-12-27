import type { Metadata } from 'next';
import Link from 'next/link';
import { SiteShell } from '@/components/site/shell';
import { BuyButton, Price } from '@/components/site/buy';
import { DOWNLOAD_URL } from '@/lib/site';
import { TRIAL_DAYS, toBn } from '@/lib/license/shared';

export const metadata: Metadata = { title: 'Pricing', description: 'PIN Store lifetime license for one Windows PC. One-time payment, no subscription.' };

export default function Pricing() {
  return (
    <SiteShell>
      <div className="wrap page two" style={{ alignItems: 'start' }}>
        <div className="measure">
          <h1>একবার কিনুন, সারাজীবন চালান</h1>
          <p className="updated">One-time purchase. No monthly fee.</p>
          <div className="prose">
            <p>
              আগে {toBn(TRIAL_DAYS)} দিন ফ্রি চালিয়ে দেখুন। পছন্দ হলে লাইসেন্স কিনুন। পেমেন্টের পরই এই পাতায় আর ইমেইলে আপনার লাইসেন্স কী পাবেন। অ্যাপের সেটিংস → লাইসেন্স-এ কী
              বসালেই হলো, ট্রায়ালের সব তথ্য থেকে যাবে।
            </p>
            <p>
              ক্রেডিট/ডেবিট কার্ড ও PayPal সহ Paddle-এর চেকআউটে দেখানো মাধ্যমে পেমেন্ট করা যায়। পেমেন্ট নেয় Paddle, আমাদের অনুমোদিত বিক্রেতা (Merchant of Record), তাই রসিদ ও ট্যাক্সের কাগজ তারাই
              পাঠায়।
            </p>
            <p className="en">
              Try it free for {TRIAL_DAYS} days, then buy a lifetime license for one PC. Payment is handled by Paddle. See the <Link href="/refund">refund policy</Link>.
            </p>
            <p style={{ marginTop: 20 }}>
              <a className="cta quiet" href={DOWNLOAD_URL}>
                আগে ফ্রি ট্রায়াল ডাউনলোড করুন
              </a>
            </p>
          </div>
        </div>

        <div className="memo" aria-label="PIN Store license">
          <div className="memo-head">
            <h2>ক্যাশ মেমো</h2>
            <span>PIN Store</span>
          </div>
          <div className="memo-line">
            <span>PIN Store লাইসেন্স, ১টি কম্পিউটার</span>
            <span>১ ×</span>
          </div>
          <div className="memo-line">
            <span>মেয়াদ</span>
            <span>আজীবন</span>
          </div>
          <div className="memo-line">
            <span>মাসিক ফি</span>
            <span>নেই</span>
          </div>
          <div className="memo-total">
            <span>মোট</span>
            <span>
              <Price />
            </span>
          </div>
          <ul>
            <li>সব ফিচার: POS, স্টক, ক্রয়, বাকি, রিপোর্ট</li>
            <li>অফলাইনে চলে; প্রতিদিন নিজে থেকে ব্যাকআপ</li>
            <li>Google Drive-এ এনক্রিপ্টেড ব্যাকআপ</li>
            <li>১ বছরের আপডেট ও ইমেইল সাপোর্ট</li>
            <li>অন্য কম্পিউটারে লাইসেন্স সরানো যায়</li>
          </ul>
          <BuyButton />
          <p className="note">দাম আপনার দেশের মুদ্রায় দেখানো হয়; প্রযোজ্য ট্যাক্স চেকআউটে যোগ হয়।</p>
        </div>
      </div>
    </SiteShell>
  );
}
