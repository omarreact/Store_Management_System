import { activate, signToken } from '@/lib/license/server';
import { isKeyFormat, normalizeKey } from '@/lib/license/shared';
import { cleanDeviceId, cleanText, json, preflight, readJson, store } from '@/lib/license/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const OPTIONS = preflight;

/** Bind a license key to this PC and return a signed token the app can check offline forever. */
export async function POST(req: Request) {
  const body = await readJson<{ key?: string; deviceId?: string; deviceName?: string; appVersion?: string }>(req);
  const key = normalizeKey(body?.key ?? '');
  const deviceId = cleanDeviceId(body?.deviceId);
  if (!isKeyFormat(key)) return json({ error: 'লাইসেন্স কী-এর ফরম্যাট ভুল (PIN-XXXXX-XXXXX-XXXXX-XXXXX)' }, 400);
  if (!deviceId) return json({ error: 'ডিভাইস আইডি পাওয়া যায়নি' }, 400);
  const result = await activate(await store(), key, { deviceId, deviceName: cleanText(body?.deviceName), appVersion: cleanText(body?.appVersion, 20) });
  if ('error' in result) return json({ error: result.error }, result.status);
  return json({ token: signToken(result.record, deviceId), email: result.record.email ?? null });
}
