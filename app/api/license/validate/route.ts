import { findByKey, signToken } from '@/lib/license/server';
import { isKeyFormat, normalizeKey } from '@/lib/license/shared';
import { cleanDeviceId, json, preflight, readJson, store } from '@/lib/license/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const OPTIONS = preflight;

/**
 * Occasional online re-check. Answers:
 *  active        -> a fresh token
 *  revoked       -> refunded / blocked: the app stops
 *  not_activated -> this PC was removed from the license (e.g. moved to another PC)
 */
export async function POST(req: Request) {
  const body = await readJson<{ key?: string; deviceId?: string }>(req);
  const key = normalizeKey(body?.key ?? '');
  const deviceId = cleanDeviceId(body?.deviceId);
  if (!isKeyFormat(key) || !deviceId) return json({ status: 'invalid' }, 400);
  const found = await findByKey(await store(), key);
  if (!found) return json({ status: 'invalid' }, 404);
  const r = found.value;
  if (r.status !== 'active') return json({ status: 'revoked', reason: r.revokedReason ?? null });
  if (!r.activations.some((a) => a.deviceId === deviceId)) return json({ status: 'not_activated' });
  return json({ status: 'active', token: signToken(r, deviceId) });
}
