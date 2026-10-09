import test from 'node:test';
import assert from 'node:assert/strict';
import { BirthApi, normalizeApiResult } from '../src/birth-api.js';
import { createApp } from '../src/app.js';
const input = { ubrn: '19000000000000001', dob: '2000-02-29', consent: true };
const payload = { status: 'success', BRN: input.ubrn, Dob: '29/02/2000', NameBn: 'পরীক্ষা', NameEn: 'Test Person', FatherEn: 'Test Father', MotherEn: 'Test Mother', phone: 'not-for-display', email: 'not-for-display', developer: 'not-for-display' };
test('normalizes bilingual API fields and rejects mismatched identities', () => {
  const result = normalizeApiResult(payload, input);
  assert.equal(result.status, 'success'); assert.equal(result.data.date_of_birth, input.dob);
  assert.equal(result.data.name_bn, 'পরীক্ষা'); assert.equal(result.data.father_name_en, 'Test Father');
  assert.ok(!JSON.stringify(result).includes('not-for-display'));
  for (const change of [{ BRN: '19000000000000002' }, { Dob: '28/02/2000' }, { NameBn: '', NameEn: '' }])
    assert.throws(() => normalizeApiResult({ ...payload, ...change }, input), { code: 'provider_response_invalid' });
  assert.equal(normalizeApiResult({ status: 'error', message: 'No record found' }, input).status, 'not_found');
  assert.throws(() => normalizeApiResult({ status: 'error', message: 'Server is down' }, input), { code: 'provider_rejected' });
});
test('uses a fixed server-side endpoint, requires consent, and needs no CAPTCHA', async () => {
  const service = new BirthApi(async (url, options) => {
    const request = new URL(url);
    assert.equal(request.origin, 'https://bdservice24.online'); assert.equal(request.pathname, '/free_api/birth_main.php');
    assert.equal(request.searchParams.get('brn'), input.ubrn); assert.equal(request.searchParams.get('dob'), input.dob);
    assert.equal(options.redirect, 'manual'); assert.equal(options.cache, 'no-store');
    return Response.json(payload);
  });
  assert.equal((await service.verify(input)).source, 'bdservice24.online');
  await assert.rejects(service.verify({ ...input, consent: false }), { code: 'consent_required' });
});
test('provider errors, redirects, HTML and malformed JSON never count as records', async () => {
  for (const response of [new Response('', { status: 302, headers: { Location: 'https://example.com' } }), new Response('', { status: 503 }), new Response('<html>Denied</html>', { headers: { 'Content-Type': 'text/html' } }), new Response('{bad', { headers: { 'Content-Type': 'application/json' } })])
    await assert.rejects(new BirthApi(async () => response).verify(input));
});
test('default HTTP flow works without Redis or cookies and keeps records out of logs', async () => {
  let calls = 0; const audit = [], origin = 'http://localhost:3000';
  const server = createApp({ origin, audit: event => audit.push(event), birthApi: new BirthApi(async () => { calls++; return Response.json(payload); }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (body, requestOrigin = origin) => fetch(base+'/api/v1/verify/birth-certificate', { method: 'POST', headers: { Origin: requestOrigin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    assert.equal((await (await fetch(base+'/api/v1/provider')).json()).captcha_required, false);
    assert.equal((await post({ ...input, consent: false })).status, 400);
    assert.equal((await post(input, 'https://evil.example')).status, 403);
    const response = await post(input); assert.equal(response.status, 200);
    assert.equal((await response.json()).data.registration_number, input.ubrn);
    assert.equal(response.headers.get('set-cookie'), null); assert.equal(calls, 1);
    for (const value of [input.ubrn, input.dob, payload.NameEn]) assert.ok(!JSON.stringify(audit).includes(value));
  } finally { await new Promise(resolve => server.close(resolve)); }
});
