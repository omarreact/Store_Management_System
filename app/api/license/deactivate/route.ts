import { deactivate } from '@/lib/license/server';
import { isKeyFormat, normalizeKey } from '@/lib/license/shared';
import { cleanDeviceId, json, preflight, readJson, store } from '@/lib/license/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const OPTIONS = preflight;

/** Free this PC's seat so the key can be used on a new computer. */
export async function POST(req: Request) {
  const body = await readJson<{ key?: string; deviceId?: string }>(req);
  const key = normalizeKey(body?.key ?? '');
  const deviceId = cleanDeviceId(body?.deviceId);
  if (!isKeyFormat(key) || !deviceId) return json({ error: 'invalid request' }, 400);
  const result = await deactivate(await store(), key, deviceId);
  if ('error' in result) return json({ error: result.error }, result.status);
  return json({ ok: true });
}
