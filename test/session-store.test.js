import test from 'node:test';
import assert from 'node:assert/strict';
import { MemorySessionStore, RedisSessionStore } from '../src/session-store.js';
import { PortalSession } from '../src/portal.js';
import { createApp } from '../src/server.js';

test('local consume is atomic under concurrent requests', async () => {
  const store = new MemorySessionStore();
  await store.set('test', { expires: Date.now() + 300000 });
  const values = await Promise.all([store.take('test'), store.take('test')]);
  assert.equal(values.filter(Boolean).length, 1);
});
test('shared encrypted state survives separate instances and can only be consumed once', async () => {
  const records = new Map(); const commands = [];
  const fetchImpl = async (_, options) => {
    const command = JSON.parse(options.body); commands.push(command);
    const [op, key, value] = command; let result;
    if (op === 'SET') { records.set(key, value); result = 'OK'; }
    if (op === 'GET') result = records.get(key) || null;
    if (op === 'GETDEL') { result = records.get(key) || null; records.delete(key); }
    if (op === 'DEL') { records.delete(key); result = 1; }
    return Response.json({ result });
  };
  const options = { url: 'https://redis.example', token: 'test-only-token', encryptionKey: 'a'.repeat(64), fetchImpl };
  const first = new RedisSessionStore(options), second = new RedisSessionStore(options);
  const portal = new PortalSession();
  portal.token = 'private-government-token'; portal.captchaId = 'issued-id'; portal.action = '/UBRNVerification/Search';
  await portal.jar.setCookie('government=private-cookie; Path=/; Secure', 'https://everify.bdris.gov.bd');
  await first.set('browser', { portal, csrf: 'application-token', expires: Date.now()+300000, busy: false });
  const stored = records.get(first.key('browser'));
  assert.ok(!stored.includes(portal.token)); assert.ok(!stored.includes('private-cookie'));
  const restored = await second.get('browser');
  assert.equal(restored.portal.token, portal.token);
  assert.equal(await restored.portal.jar.getCookieString('https://everify.bdris.gov.bd'), 'government=private-cookie');
  const values = await Promise.all([first.take('browser'), second.take('browser')]);
  assert.equal(values.filter(Boolean).length, 1);
  assert.ok(commands.some(c => c[0] === 'SET' && c[3] === 'PX'));
});
test('missing production store configuration does not crash the homepage or health endpoint', async () => {
  const origin = 'https://pinstore-chi.vercel.app';
  const server = createApp({ origin, provider: 'official', store: new RedisSessionStore({}), audit: () => {} });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(base + '/')).status, 200);
    assert.equal((await fetch(base + '/health')).status, 200);
    const response = await fetch(base + '/api/v1/captcha', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(response.status, 503); assert.equal((await response.json()).error, 'session_store_unconfigured');
  } finally { await new Promise(resolve => server.close(resolve)); }
});
