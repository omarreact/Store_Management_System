import type { Metadata } from 'next';
import { LegalPage } from '@/components/site/legal';
import { SUPPORT_EMAIL } from '@/lib/site';

export const metadata: Metadata = { title: 'Refund Policy' };

export default function Refund() {
  return (
    <LegalPage
      title="Refund Policy"
      bn="সংক্ষেপে: কেনার ১৪ দিনের মধ্যে কোনো প্রশ্ন ছাড়াই পুরো টাকা ফেরত পাবেন। টাকা ফেরত হলে লাইসেন্স কী বন্ধ হয়ে যাবে; আপনার তথ্য কম্পিউটারেই থাকবে।"
    >
      <h2>14-day money-back guarantee</h2>
      <p>
        If PIN Store is not right for you, ask for a full refund within 14 days of purchase. No reason is needed. Because you can try every feature free before
        buying, most people know before they pay; the guarantee is there anyway.
      </p>
      <h2>How to ask</h2>
      <p>
        Reply to your Paddle receipt email, or find your order at <a href="https://paddle.net">paddle.net</a> and request a refund. You can also email us at{' '}
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> with your order number. Paddle, our Merchant of Record, processes the refund to your original
        payment method.
      </p>
      <h2>After a refund</h2>
      <p>The license key is cancelled and the app returns to the activation screen at its next online check. Your shop data is never deleted, and you can still export it.</p>
      <h2>After 14 days</h2>
      <p>We consider refunds after 14 days case by case, for example if the app cannot run on your computer and we could not fix it. Your statutory rights are not affected.</p>
    </LegalPage>
  );
}
