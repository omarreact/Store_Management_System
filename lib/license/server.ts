/**
 * License server logic (runs only in Vercel functions — never import this from client code).
 *
 * Storage: a PRIVATE Vercel Blob store, one JSON file per license, written with ETag checks (ifMatch)
 * so two PCs activating the same key at the same moment cannot both win the single seat.
 *   licenses/<sha256(key)>.json  -> LicenseRecord
 *   txn/<paddle transaction id>.json -> { keyHash }   (lets the checkout success page show the key)
 */
import { createHash, createHmac, createPrivateKey, randomBytes, sign, timingSafeEqual } from 'node:crypto';
import { encodePayload, randomKey, type TokenPayload } from './shared';

export type Activation = { deviceId: string; deviceName?: string; activatedAt: string; lastSeenAt: string; appVersion?: string };
export type LicenseRecord = {
  key: string;
  keyHash: string;
  email?: string;
  customerId?: string;
  transactionId?: string;
  source: 'paddle' | 'manual';
  note?: string;
  status: 'active' | 'revoked';
  revokedReason?: string;
  maxActivations: number;
  activations: Activation[];
  createdAt: string;
  updatedAt: string;
};

/* ------------------------------------------------------------------ */
/* Storage (Blob in production, in-memory in tests)                    */
/* ------------------------------------------------------------------ */

export type Stored<T> = { value: T; etag: string };
export interface JsonStore {
  read<T>(path: string): Promise<Stored<T> | null>;
  /** etag: undefined = create only (fails if exists); string = replace only if unchanged. Returns false on conflict. */
  write<T>(path: string, value: T, etag?: string): Promise<boolean>;
}

export function memoryStore(): JsonStore & { data: Map<string, Stored<unknown>> } {
  const data = new Map<string, Stored<unknown>>();
  let n = 0;
  return {
    data,
    async read<T>(path: string) {
      const hit = data.get(path);
      return hit ? ({ value: structuredClone(hit.value) as T, etag: hit.etag }) : null;
    },
    async write<T>(path: string, value: T, etag?: string) {
      const cur = data.get(path);
      if (etag === undefined ? cur : cur?.etag !== etag) return false;
      data.set(path, { value: structuredClone(value), etag: `e${++n}` });
      return true;
    },
  };
}

export async function blobStore(): Promise<JsonStore> {
  const { get, put, BlobPreconditionFailedError } = await import('@vercel/blob');
  return {
    async read<T>(path: string) {
      const res = await get(path, { access: 'private', useCache: false });
      if (!res || !res.stream) return null;
      const text = await new Response(res.stream).text();
      return { value: JSON.parse(text) as T, etag: res.blob.etag };
    },
    async write<T>(path: string, value: T, etag?: string) {
      try {
        await put(path, JSON.stringify(value), {
          access: 'private',
          contentType: 'application/json',
          addRandomSuffix: false,
          ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
        });
        return true;
      } catch (e) {
        if (e instanceof BlobPreconditionFailedError) return false;
        // Creating a blob that already exists also lands here.
        if (!etag && e instanceof Error && /already exists/i.test(e.message)) return false;
        throw e;
      }
    },
  };
}

/* ------------------------------------------------------------------ */
/* Keys and tokens                                                     */
/* ------------------------------------------------------------------ */

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const licensePath = (keyHash: string) => `licenses/${keyHash}.json`;
const txnPath = (txn: string) => `txn/${txn.replace(/[^A-Za-z0-9_-]/g, '')}.json`;

export function signToken(record: LicenseRecord, deviceId: string, privateKeyB64 = process.env.LICENSE_PRIVATE_KEY): string {
  if (!privateKeyB64) throw new Error('LICENSE_PRIVATE_KEY is not configured');
  const payload: TokenPayload = {
    v: 1,
    lic: record.keyHash.slice(0, 16),
    tail: record.key.slice(-5),
    dev: deviceId,
    email: record.email,
    plan: 'lifetime',
    iat: Date.now(),
  };
  const body = encodePayload(payload);
  const key = createPrivateKey({ key: Buffer.from(privateKeyB64, 'base64'), format: 'der', type: 'pkcs8' });
  const sig = sign(null, Buffer.from(body), key);
  return `${body}.${sig.toString('base64url')}`;
}

/* ------------------------------------------------------------------ */
/* License operations                                                  */
/* ------------------------------------------------------------------ */

export async function createLicense(
  store: JsonStore,
  info: { email?: string; customerId?: string; transactionId?: string; source: LicenseRecord['source']; note?: string; maxActivations?: number },
): Promise<LicenseRecord> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const key = randomKey((n) => new Uint8Array(randomBytes(n)));
    const now = new Date().toISOString();
    const record: LicenseRecord = {
      key,
      keyHash: sha256(key),
      email: info.email,
      customerId: info.customerId,
      transactionId: info.transactionId,
      source: info.source,
      note: info.note,
      status: 'active',
      maxActivations: info.maxActivations ?? 1,
      activations: [],
      createdAt: now,
      updatedAt: now,
    };
    if (await store.write(licensePath(record.keyHash), record)) return record;
  }
  throw new Error('could not create a unique license key');
}

/** Idempotent: Paddle may deliver the same webhook more than once. */
export async function licenseForTransaction(
  store: JsonStore,
  txn: { id: string; email?: string; customerId?: string },
): Promise<{ record: LicenseRecord; created: boolean }> {
  const existing = await store.read<{ keyHash: string }>(txnPath(txn.id));
  if (existing) {
    const rec = await store.read<LicenseRecord>(licensePath(existing.value.keyHash));
    if (rec) return { record: rec.value, created: false };
  }
  const record = await createLicense(store, { email: txn.email, customerId: txn.customerId, transactionId: txn.id, source: 'paddle' });
  if (!(await store.write(txnPath(txn.id), { keyHash: record.keyHash }))) {
    // A parallel delivery won the race: use its license (ours stays unused and unknown to anyone).
    const winner = await store.read<{ keyHash: string }>(txnPath(txn.id));
    const rec = winner && (await store.read<LicenseRecord>(licensePath(winner.value.keyHash)));
    if (rec) return { record: rec.value, created: false };
  }
  return { record, created: true };
}

export async function findByTransaction(store: JsonStore, txnId: string) {
  const link = await store.read<{ keyHash: string }>(txnPath(txnId));
  if (!link) return null;
  return (await store.read<LicenseRecord>(licensePath(link.value.keyHash)))?.value ?? null;
}

export async function findByKey(store: JsonStore, key: string) {
  return store.read<LicenseRecord>(licensePath(sha256(key)));
}

type Update = (r: LicenseRecord) => LicenseRecord | { error: string; status: number };

/** Read-modify-write with ETag retry, so concurrent activations cannot overrun the seat limit. */
async function update(store: JsonStore, key: string, fn: Update) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const cur = await findByKey(store, key);
    if (!cur) return { error: 'লাইসেন্স কী সঠিক নয়', status: 404 } as const;
    const next = fn(structuredClone(cur.value));
    if ('error' in next) return next;
    next.updatedAt = new Date().toISOString();
    if (await store.write(licensePath(next.keyHash), next, cur.etag)) return { record: next } as const;
  }
  return { error: 'সার্ভার ব্যস্ত, আবার চেষ্টা করুন', status: 503 } as const;
}

export function activate(store: JsonStore, key: string, device: { deviceId: string; deviceName?: string; appVersion?: string }) {
  return update(store, key, (r) => {
    if (r.status !== 'active') return { error: 'এই লাইসেন্স বাতিল করা হয়েছে (রিফান্ড বা অপব্যবহার)', status: 403 };
    const now = new Date().toISOString();
    const mine = r.activations.find((a) => a.deviceId === device.deviceId);
    if (mine) {
      Object.assign(mine, { lastSeenAt: now, deviceName: device.deviceName ?? mine.deviceName, appVersion: device.appVersion });
      return r;
    }
    if (r.activations.length >= r.maxActivations) {
      return {
        error: `এই কী ইতিমধ্যে অন্য কম্পিউটারে (${r.activations.map((a) => a.deviceName || 'PC').join(', ')}) চালু আছে। পুরোনো কম্পিউটারের সেটিংস থেকে লাইসেন্স সরান, অথবা সাপোর্টে যোগাযোগ করুন।`,
        status: 409,
      };
    }
    r.activations.push({ deviceId: device.deviceId, deviceName: device.deviceName, appVersion: device.appVersion, activatedAt: now, lastSeenAt: now });
    return r;
  });
}

export function deactivate(store: JsonStore, key: string, deviceId: string) {
  return update(store, key, (r) => {
    r.activations = r.activations.filter((a) => a.deviceId !== deviceId);
    return r;
  });
}

export function setStatus(store: JsonStore, key: string, status: LicenseRecord['status'], reason?: string) {
  return update(store, key, (r) => ({ ...r, status, revokedReason: status === 'revoked' ? reason : undefined }));
}

export function resetActivations(store: JsonStore, key: string) {
  return update(store, key, (r) => ({ ...r, activations: [] }));
}

/* ------------------------------------------------------------------ */
/* Paddle                                                              */
/* ------------------------------------------------------------------ */

/** Paddle-Signature: "ts=<unix>;h1=<hex hmac>" over `${ts}:${rawBody}` with the notification secret. */
export function verifyPaddleSignature(rawBody: string, header: string | null, secret: string | undefined, nowMs = Date.now(), toleranceSec = 300) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(';').map((p) => p.split('=') as [string, string]));
  const ts = Number(parts.ts);
  const signatures = header
    .split(';')
    .filter((p) => p.startsWith('h1='))
    .map((p) => p.slice(3));
  if (!ts || !signatures.length || Math.abs(nowMs / 1000 - ts) > toleranceSec) return false;
  const expected = createHmac('sha256', secret).update(`${ts}:${rawBody}`).digest();
  return signatures.some((h) => {
    const got = Buffer.from(h, 'hex');
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

export function paddleApiBase() {
  return process.env.PADDLE_ENV === 'production' || process.env.NEXT_PUBLIC_PADDLE_ENV === 'production'
    ? 'https://api.paddle.com'
    : 'https://sandbox-api.paddle.com';
}

export async function paddleCustomerEmail(customerId: string | undefined): Promise<string | undefined> {
  const apiKey = process.env.PADDLE_API_KEY;
  if (!customerId || !apiKey) return undefined;
  try {
    const res = await fetch(`${paddleApiBase()}/customers/${encodeURIComponent(customerId)}`, { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!res.ok) return undefined;
    const json = (await res.json()) as { data?: { email?: string } };
    return json.data?.email;
  } catch {
    return undefined;
  }
}

/** Sends the key by email when SMTP_* env vars are set (e.g. the cPanel mailbox). Never throws. */
export async function emailLicense(record: LicenseRecord): Promise<boolean> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!record.email || !SMTP_HOST || !SMTP_USER || !SMTP_PASS) return false;
  try {
    const nodemailer = await import('nodemailer');
    const port = Number(SMTP_PORT || 465);
    const transport = nodemailer.createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } });
    const site = process.env.NEXT_PUBLIC_SITE_URL || 'https://store.pincodeit.com';
    await transport.sendMail({
      from: SMTP_FROM || `PIN Store <${SMTP_USER}>`,
      to: record.email,
      subject: 'আপনার PIN Store লাইসেন্স কী / Your PIN Store license key',
      text: [
        'PIN Store কেনার জন্য ধন্যবাদ! / Thank you for buying PIN Store!',
        '',
        `License key: ${record.key}`,
        '',
        `Download: ${site}/download`,
        'Open PIN Store → সেটিংস → লাইসেন্স, paste the key and press "চালু করুন". Internet is needed once; after that it works offline.',
        'One key works on one PC. To move to a new PC, remove the license from the old PC first (Settings → License).',
        '',
        `Help: ${site}/support`,
      ].join('\n'),
    });
    return true;
  } catch (e) {
    console.error('license email failed', e);
    return false;
  }
}
