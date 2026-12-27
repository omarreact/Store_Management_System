import { emailLicense, licenseForTransaction, paddleCustomerEmail, setStatus, findByTransaction, verifyPaddleSignature } from '@/lib/license/server';
import { store } from '@/lib/license/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type PaddleEvent = {
  event_id?: string;
  event_type?: string;
  data?: {
    id?: string;
    status?: string;
    action?: string;
    type?: string;
    customer_id?: string;
    transaction_id?: string;
    items?: Array<{ price?: { id?: string }; price_id?: string }>;
  };
};

/**
 * Paddle notification destination (Paddle → Developer tools → Notifications):
 *   URL: https://store.pincodeit.com/api/paddle/webhook
 *   Events: transaction.completed, adjustment.created, adjustment.updated
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyPaddleSignature(raw, req.headers.get('paddle-signature'), process.env.PADDLE_WEBHOOK_SECRET)) {
    return new Response('invalid signature', { status: 401 });
  }
  const event = JSON.parse(raw) as PaddleEvent;
  const data = event.data ?? {};
  const s = await store();

  if (event.event_type === 'transaction.completed' && data.id) {
    // Only our product's price creates a license (ignore other things sold on the same Paddle account).
    const priceId = process.env.NEXT_PUBLIC_PADDLE_PRICE_ID;
    const prices = (data.items ?? []).map((i) => i.price?.id ?? i.price_id);
    if (priceId && !prices.includes(priceId)) return new Response('ignored: other product', { status: 200 });
    const email = await paddleCustomerEmail(data.customer_id);
    const { record, created } = await licenseForTransaction(s, { id: data.id, email, customerId: data.customer_id });
    if (created) await emailLicense(record);
    return new Response('ok', { status: 200 });
  }

  // Full refund or chargeback approved -> the key stops working at the app's next online check.
  if ((event.event_type === 'adjustment.created' || event.event_type === 'adjustment.updated') && data.transaction_id) {
    const isLoss = data.action === 'refund' || data.action === 'chargeback' || data.action === 'chargeback_warning';
    if (isLoss && data.status === 'approved' && data.type !== 'partial') {
      const record = await findByTransaction(s, data.transaction_id);
      if (record) await setStatus(s, record.key, 'revoked', `paddle ${data.action}`);
    }
    return new Response('ok', { status: 200 });
  }

  return new Response('ignored', { status: 200 });
}
