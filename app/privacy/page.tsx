import type { Metadata } from 'next';
import { LegalPage } from '@/components/site/legal';
import { SELLER, SUPPORT_EMAIL } from '@/lib/site';

export const metadata: Metadata = { title: 'Privacy Policy' };

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy Policy"
      bn="সংক্ষেপে: আপনার দোকানের হিসাব (পণ্য, বিক্রয়, বাকি, কাস্টমার) আমরা কখনো দেখি না বা রাখি না। লাইসেন্স চালাতে শুধু ইমেইল, লাইসেন্স কী আর কম্পিউটারের একটি অজ্ঞাত আইডি রাখি।"
    >
      <h2>Shop data stays with you</h2>
      <p>
        Products, sales, purchases, customers, suppliers and dues you enter in PIN Store are stored on your computer (in the app’s local database). {SELLER} does
        not receive, store or have access to them.
      </p>
      <h2>Google Drive and Google Sheets backup (optional)</h2>
      <p>
        If you connect a Google account, PIN Store asks only for the <code>drive.file</code> permission: access to files PIN Store itself creates in your
        Drive. Backups go directly from your computer to your Google account; they do not pass through our servers. Encrypted Drive backups are protected with a
        password only you know. You can disconnect at any time in your Google account settings.
      </p>
      <p>
        PIN Store’s use and transfer of information received from Google APIs adheres to the{' '}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>
      <h2>What we do collect</h2>
      <ul>
        <li>
          <b>Purchase details</b> from Paddle (our Merchant of Record): your email address, Paddle customer and transaction IDs. Paddle handles payment details;
          we never see card numbers.
        </li>
        <li>
          <b>License records</b>: your license key, its status, and for each activated computer a random device identifier, a device name (e.g. the computer’s
          name), app version and the dates of activation and last check.
        </li>
        <li>
          <b>Support emails</b> you send us.
        </li>
      </ul>
      <p>We use this only to deliver and verify licenses, prevent key sharing, and help you. We do not sell data or use it for advertising.</p>
      <h2>Storage and retention</h2>
      <p>License records are stored with our hosting provider (Vercel) for as long as the license exists, so you can re-activate later. Ask us to delete them at any time; the license will stop working on new computers.</p>
      <h2>Your rights</h2>
      <p>
        You can ask for a copy, correction or deletion of your personal data by emailing <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      </p>
      <h2>Contact</h2>
      <p>
        {SELLER}, Bangladesh. <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
      </p>
    </LegalPage>
  );
}
