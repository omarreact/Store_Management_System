import type { Metadata } from 'next';
import { LegalPage } from '@/components/site/legal';
import { SELLER, SUPPORT_EMAIL, SITE_URL } from '@/lib/site';
import { TRIAL_DAYS, toBn } from '@/lib/license/shared';

export const metadata: Metadata = { title: 'Terms of Service' };

export default function Terms() {
  return (
    <LegalPage
      title="Terms of Service"
      bn={`সংক্ষেপে: PIN Store ${toBn(TRIAL_DAYS)} দিন ফ্রি চালানো যায়। লাইসেন্স কিনলে একটি কম্পিউটারে আজীবন ব্যবহার করতে পারবেন। আপনার দোকানের তথ্য আপনার নিজের; সেটির ব্যাকআপ রাখার দায়িত্বও আপনার।`}
    >
      <h2>1. Who we are</h2>
      <p>
        PIN Store (also called “দোকান হিসাব”) is software made and supported by {SELLER}, Bangladesh (“we”, “us”). These terms apply to the PIN Store Windows
        application, the web application at {SITE_URL}/app and this website.
      </p>
      <h2>2. Purchases and Paddle</h2>
      <p>
        Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders. Paddle provides all
        customer service inquiries and handles returns. Paddle’s{' '}
        <a href="https://www.paddle.com/legal/checkout-buyer-terms" rel="noopener">
          buyer terms
        </a>{' '}
        apply to your payment.
      </p>
      <h2>3. Free trial</h2>
      <p>You may use every feature of PIN Store free for {TRIAL_DAYS} days on each computer. After the trial, a license key is needed to keep using the app. You can always export your data, with or without a license.</p>
      <h2>4. License</h2>
      <ul>
        <li>A license is a one-time purchase that lets one person or business use PIN Store on one computer at a time, for as long as they like.</li>
        <li>You may move the license to another computer by removing it from the old one (Settings → License) or by asking support.</li>
        <li>A license includes updates and email support for one year from purchase. The version you have keeps working after that.</li>
        <li>You may not resell, share, or publish license keys, or try to bypass the license check.</li>
        <li>Activating a license needs an internet connection once. The app checks the license again now and then when online; it never stops working just because you are offline.</li>
        <li>We may cancel a license that was refunded, charged back, or obtained or shared fraudulently.</li>
      </ul>
      <h2>5. Your data</h2>
      <p>
        Your shop records are stored on your own computer (and, if you turn it on, in your own Google Drive). We do not receive or store them. You are
        responsible for keeping backups; PIN Store helps with automatic local and Google Drive backups, but we cannot recover data we never had.
      </p>
      <h2>6. Acceptable use</h2>
      <p>Use PIN Store lawfully. Tax, accounting and legal obligations of your business remain yours; reports in PIN Store are a tool, not professional advice.</p>
      <h2>7. Warranty and liability</h2>
      <p>
        We work hard to keep PIN Store accurate and reliable, but it is provided “as is” to the extent the law allows. Our total liability for any claim is
        limited to the amount you paid for the license. Nothing in these terms limits rights you have under consumer law that cannot be limited.
      </p>
      <h2>8. Changes</h2>
      <p>We may update these terms; the date above shows the latest version. Material changes will not apply retroactively to licenses already bought.</p>
      <h2>9. Contact</h2>
      <p>
        {SELLER}, Bangladesh. Email: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
      </p>
    </LegalPage>
  );
}
