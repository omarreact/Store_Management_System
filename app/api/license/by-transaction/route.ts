import { findByTransaction } from '@/lib/license/server';
import { json, preflight, store } from '@/lib/license/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const OPTIONS = preflight;

/**
 * Used by the checkout success page right after payment. Paddle transaction ids are long random
 * values only the buyer's browser receives, so knowing one is proof enough to see its key.
 * 404 = the payment webhook has not arrived yet: the page polls again.
 */
export async function GET(req: Request) {
  const txn = new URL(req.url).searchParams.get('txn') ?? '';
  if (!/^txn_[a-z0-9]{10,64}$/.test(txn)) return json({ error: 'invalid transaction id' }, 400);
  const record = await findByTransaction(await store(), txn);
  if (!record) return json({ status: 'pending' }, 404);
  return json({ status: record.status, key: record.key, email: record.email ?? null });
}
