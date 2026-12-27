import { createHmac, generateKeyPairSync } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  activate,
  createLicense,
  deactivate,
  findByKey,
  findByTransaction,
  licenseForTransaction,
  memoryStore,
  resetActivations,
  setStatus,
  signToken,
  verifyPaddleSignature,
} from '@/lib/license/server';
import { isKeyFormat, normalizeKey, verifyToken } from '@/lib/license/shared';

const pair = generateKeyPairSync('ed25519');
const PRIV = pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
const PUB = pair.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');

let store: ReturnType<typeof memoryStore>;
beforeEach(() => {
  store = memoryStore();
});

describe('keys', () => {
  it('creates readable keys and normalizes what shopkeepers type', async () => {
    const r = await createLicense(store, { source: 'manual' });
    expect(isKeyFormat(r.key)).toBe(true);
    expect(normalizeKey(r.key.toLowerCase().replace(/-/g, ' '))).toBe(r.key);
    // look-alikes: O -> 0, I/L -> 1, and the PIN prefix itself stays intact
    expect(normalizeKey('pin-oooo1-iiiii-lllll-22222')).toBe('PIN-00001-11111-11111-22222');
    expect(normalizeKey('PIN00001111111111122222')).toBe('PIN-00001-11111-11111-22222');
  });
});

describe('activation', () => {
  it('one key, one PC: the same PC can re-activate, a second PC is refused', async () => {
    const { key } = await createLicense(store, { source: 'manual' });
    expect('record' in (await activate(store, key, { deviceId: 'device-aaaaaaaaaaaa' }))).toBe(true);
    expect('record' in (await activate(store, key, { deviceId: 'device-aaaaaaaaaaaa' }))).toBe(true);
    const second = await activate(store, key, { deviceId: 'device-bbbbbbbbbbbb', deviceName: 'Shop PC 2' });
    expect(second).toMatchObject({ status: 409 });
    expect((await findByKey(store, key))!.value.activations).toHaveLength(1);
  });

  it('two PCs racing for the last seat: exactly one wins', async () => {
    const { key } = await createLicense(store, { source: 'manual' });
    const results = await Promise.all([
      activate(store, key, { deviceId: 'device-aaaaaaaaaaaa' }),
      activate(store, key, { deviceId: 'device-bbbbbbbbbbbb' }),
      activate(store, key, { deviceId: 'device-cccccccccccc' }),
    ]);
    expect(results.filter((r) => 'record' in r)).toHaveLength(1);
    expect((await findByKey(store, key))!.value.activations).toHaveLength(1);
  });

  it('moving to a new PC: deactivate frees the seat; admin reset clears all', async () => {
    const { key } = await createLicense(store, { source: 'manual' });
    await activate(store, key, { deviceId: 'device-aaaaaaaaaaaa' });
    await deactivate(store, key, 'device-aaaaaaaaaaaa');
    expect('record' in (await activate(store, key, { deviceId: 'device-bbbbbbbbbbbb' }))).toBe(true);
    await resetActivations(store, key);
    expect('record' in (await activate(store, key, { deviceId: 'device-cccccccccccc' }))).toBe(true);
  });

  it('revoked keys cannot activate; restored ones can', async () => {
    const { key } = await createLicense(store, { source: 'manual' });
    await setStatus(store, key, 'revoked', 'refund');
    expect(await activate(store, key, { deviceId: 'device-aaaaaaaaaaaa' })).toMatchObject({ status: 403 });
    await setStatus(store, key, 'active');
    expect('record' in (await activate(store, key, { deviceId: 'device-aaaaaaaaaaaa' }))).toBe(true);
  });

  it('unknown keys are rejected', async () => {
    expect(await activate(store, 'PIN-AAAAA-AAAAA-AAAAA-AAAAA', { deviceId: 'device-aaaaaaaaaaaa' })).toMatchObject({ status: 404 });
  });
});

describe('paddle transactions', () => {
  it('the same webhook delivered twice (or in parallel) creates one license', async () => {
    const [a, b] = await Promise.all([
      licenseForTransaction(store, { id: 'txn_01abcdefghijk', email: 'a@b.c' }),
      licenseForTransaction(store, { id: 'txn_01abcdefghijk', email: 'a@b.c' }),
    ]);
    expect(a.record.key).toBe(b.record.key);
    const again = await licenseForTransaction(store, { id: 'txn_01abcdefghijk' });
    expect(again.created).toBe(false);
    expect(again.record.key).toBe(a.record.key);
    expect((await findByTransaction(store, 'txn_01abcdefghijk'))!.key).toBe(a.record.key);
  });

  it('verifies Paddle signatures, rejects tampering, wrong secret and stale timestamps', () => {
    const secret = 'pdl_ntfset_test';
    const body = '{"event_type":"transaction.completed"}';
    const ts = Math.floor(Date.now() / 1000);
    const h1 = createHmac('sha256', secret).update(`${ts}:${body}`).digest('hex');
    expect(verifyPaddleSignature(body, `ts=${ts};h1=${h1}`, secret)).toBe(true);
    expect(verifyPaddleSignature(body + ' ', `ts=${ts};h1=${h1}`, secret)).toBe(false);
    expect(verifyPaddleSignature(body, `ts=${ts};h1=${h1}`, 'other')).toBe(false);
    expect(verifyPaddleSignature(body, `ts=${ts - 3600};h1=${h1}`, secret)).toBe(false);
    expect(verifyPaddleSignature(body, `ts=${ts};h1=deadbeef;h1=${h1}`, secret)).toBe(true); // secret rotation
    expect(verifyPaddleSignature(body, null, secret)).toBe(false);
  });
});

describe('offline tokens', () => {
  it('a server-signed token verifies offline with the public key; any edit breaks it', async () => {
    const r = await createLicense(store, { source: 'manual', email: 'shop@example.com' });
    const token = signToken(r, 'device-aaaaaaaaaaaa', PRIV);
    const payload = await verifyToken(token, PUB);
    expect(payload).toMatchObject({ dev: 'device-aaaaaaaaaaaa', tail: r.key.slice(-5), email: 'shop@example.com', plan: 'lifetime' });

    const [body, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...payload, dev: 'device-zzzzzzzzzzzz' })).toString('base64url');
    expect(await verifyToken(`${forged}.${sig}`, PUB)).toBeNull();
    expect(await verifyToken(`${body}.${sig.slice(0, -2)}AA`, PUB)).toBeNull();
    expect(await verifyToken('garbage', PUB)).toBeNull();
    // signed by someone else's key
    const other = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
    expect(await verifyToken(signToken(r, 'device-aaaaaaaaaaaa', other), PUB)).toBeNull();
  });
});
