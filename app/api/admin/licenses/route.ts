import { timingSafeEqual } from 'node:crypto';
import { createLicense, findByKey, resetActivations, setStatus } from '@/lib/license/server';
import { isKeyFormat, normalizeKey } from '@/lib/license/shared';
import { json, readJson, store } from '@/lib/license/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authorized(req: Request) {
  const want = process.env.ADMIN_TOKEN;
  const got = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!want || !got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Admin tasks (curl with "Authorization: Bearer $ADMIN_TOKEN"):
 *  {"action":"create","email":"x@y.com","note":"bKash TrxID ..."}  -> new key (e.g. a local sale outside Paddle)
 *  {"action":"get","key":"PIN-..."}                                   -> record
 *  {"action":"reset","key":"PIN-..."}                                 -> remove all PCs (customer's old PC died)
 *  {"action":"revoke"|"restore","key":"PIN-...","reason":"..."}
 */
export async function POST(req: Request) {
  if (!authorized(req)) return json({ error: 'unauthorized' }, 401);
  const body = await readJson<{ action?: string; key?: string; email?: string; note?: string; reason?: string; maxActivations?: number }>(req);
  const s = await store();
  if (body?.action === 'create') {
    const record = await createLicense(s, { email: body.email, note: body.note, source: 'manual', maxActivations: body.maxActivations });
    return json({ key: record.key, record });
  }
  const key = normalizeKey(body?.key ?? '');
  if (!isKeyFormat(key)) return json({ error: 'key required' }, 400);
  if (body?.action === 'get') {
    const found = await findByKey(s, key);
    return found ? json({ record: found.value }) : json({ error: 'not found' }, 404);
  }
  const result =
    body?.action === 'reset' ? await resetActivations(s, key)
    : body?.action === 'revoke' ? await setStatus(s, key, 'revoked', body.reason ?? 'admin')
    : body?.action === 'restore' ? await setStatus(s, key, 'active')
    : { error: 'unknown action', status: 400 };
  if ('error' in result) return json({ error: result.error }, result.status);
  return json({ record: result.record });
}
