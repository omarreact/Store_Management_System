import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { computeStatus } from '@/lib/license/client';
import { createLicense, memoryStore, signToken } from '@/lib/license/server';

const pair = generateKeyPairSync('ed25519');
const PRIV = pair.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
const PUB = pair.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');
const DAY = 86_400_000;
const now = Date.UTC(2027, 0, 10);

describe('license status in the app', () => {
  it('trial counts down from the first start and ends after 14 days', async () => {
    expect(await computeStatus({ trialStartedAt: now }, 'dev-a', now, PUB)).toMatchObject({ kind: 'trial', daysLeft: 14 });
    expect(await computeStatus({ trialStartedAt: now - 13.5 * DAY }, 'dev-a', now, PUB)).toMatchObject({ kind: 'trial', daysLeft: 1 });
    expect(await computeStatus({ trialStartedAt: now - 14 * DAY }, 'dev-a', now, PUB)).toEqual({ kind: 'expired' });
  });

  it('winding the clock back does not extend the trial', async () => {
    const state = { trialStartedAt: now - 20 * DAY, lastSeenAt: now };
    expect(await computeStatus(state, 'dev-a', now - 10 * DAY, PUB)).toEqual({ kind: 'expired' });
  });

  it('a valid token for THIS PC = licensed, offline; a copied token from another PC is not', async () => {
    const r = await createLicense(memoryStore(), { source: 'manual' });
    const token = signToken(r, 'dev-a-0000000000000', PRIV);
    const expired = { trialStartedAt: now - 99 * DAY, key: r.key, token };
    expect(await computeStatus(expired, 'dev-a-0000000000000', now, PUB)).toMatchObject({ kind: 'licensed', key: r.key });
    expect(await computeStatus(expired, 'dev-b-0000000000000', now, PUB)).toEqual({ kind: 'expired' });
  });

  it('revoked wins over everything', async () => {
    const r = await createLicense(memoryStore(), { source: 'manual' });
    const token = signToken(r, 'dev-a-0000000000000', PRIV);
    expect(await computeStatus({ revoked: true, key: r.key, token, trialStartedAt: now }, 'dev-a-0000000000000', now, PUB)).toEqual({ kind: 'revoked' });
  });
});
