import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { PortalSession, parseResult, validateInput } from '../src/portal.js';

const input = { ubrn: '19000000000000001', dob: '2000-02-29', captcha_answer: '7', consent: true };
const resultHtml = `<table><tr><td>Navigation</td><td>Home</td></tr></table><table>
<tr><td>Birth Registration Number</td><td>${input.ubrn}</td></tr>
<tr><td>Date of Birth</td><td>2000-02-29</td></tr>
<tr><td>Father's Name</td><td>Test Father</td></tr>
<tr><td>Mother's Name</td><td>Test Mother</td></tr>
<tr><td>Full Name</td><td>Test Person</td></tr></table>`;
test('validates real calendar dates, string registration numbers, permission and manual CAPTCHA', () => {
  assert.doesNotThrow(() => validateInput(input));
  for (const patch of [{ dob: '2023-02-29' }, { dob: '2000-04-31' }, { dob: '2999-01-01' }, { ubrn: 19000000000000001 }, { ubrn: '1'.repeat(16) }, { consent: false }, { captcha_answer: '' }])
    assert.throws(() => validateInput({ ...input, ...patch }));
});
test('parses the result table, keeping parent names separate', () => {
  const result = parseResult(resultHtml, input.ubrn);
  assert.equal(result.status, 'success'); assert.equal(result.data.name, 'Test Person');
  assert.equal(result.data.father_name, 'Test Father'); assert.equal(result.data.mother_name, 'Test Mother');
});
test('preserves bilingual values and adjacent label/value pairs', () => {
  const html = resultHtml.replace('<td>Full Name</td><td>Test Person</td>', '<td>Full Name</td><td>পরীক্ষা</td><td>Test Person</td>');
  assert.equal(parseResult(html, input.ubrn).data.name, 'পরীক্ষা / Test Person');
  assert.equal(parseResult(resultHtml.replace('<td>Full Name</td><td>Test Person</td>', '<td>Full Name</td><td>Test Person</td><td>Gender</td><td>Female</td>'), input.ubrn).data.gender, 'Female');
});
test('never treats a form, unrelated table or wrong identity as success', () => {
  for (const html of ['<form><input name="UBRN"></form>', '<table><tr><td>Full Name</td><td>Example</td></tr></table>', resultHtml.replace(input.ubrn, '19000000000000002')])
    assert.throws(() => parseResult(html, input.ubrn), { code: 'unexpected_response' });
});
test('distinguishes CAPTCHA rejection from missing record and unknown errors', () => {
  assert.throws(() => parseResult('<div class="field-validation-error">Invalid CAPTCHA</div>', input.ubrn), { code: 'captcha_invalid' });
  assert.equal(parseResult('<p>No record found</p>', input.ubrn).status, 'not_found');
  assert.throws(() => parseResult('<div class="alert-danger">Please try later</div>', input.ubrn), { code: 'portal_validation' });
});
test('keeps issued CAPTCHA, CSRF token and cookies in the same portal session', async () => {
  let count = 0;
  const fetchImpl = async (url, options) => {
    count++;
    if (count === 1) return new Response('<form action="/UBRNVerification/Search"><input name="UBRN"><input name="__RequestVerificationToken" value="issued-token"><input name="CaptchaDeText" value="issued-id"><img id="CaptchaImage" src="/DefaultCaptcha/Generate?t=issued-id"></form>', { headers: { 'Content-Type': 'text/html', 'Set-Cookie': 'government=private; Path=/; Secure; HttpOnly' } });
    assert.equal(options.headers.Cookie, 'government=private');
    if (count === 2) { assert.match(url, /t=issued-id$/); return new Response(new Uint8Array([137,80,78,71]), { headers: { 'Content-Type': 'image/png' } }); }
    assert.equal(options.body.get('CaptchaDeText'), 'issued-id'); assert.equal(options.body.get('__RequestVerificationToken'), 'issued-token');
    assert.equal(options.body.get('CaptchaInputText'), '7'); return new Response(resultHtml, { headers: { 'Content-Type': 'text/html' } });
  };
  const session = new PortalSession(fetchImpl);
  assert.match(await session.challenge(), /^data:image\/png;base64,/);
  assert.equal((await session.verify(input)).status, 'success'); assert.equal(count, 3);
});
test('rejects external redirects and changed CAPTCHA URLs', async () => {
  const redirect = new PortalSession(async () => new Response('', { status: 302, headers: { Location: 'https://example.com/' } }));
  await assert.rejects(redirect.challenge(), { code: 'portal_redirect' });
  const invalid = new PortalSession(async () => new Response('<form><input name="UBRN"><input name="__RequestVerificationToken" value="x"><input name="CaptchaDeText" value="x"><img id="CaptchaImage" src="https://example.com/image.png"></form>', { headers: { 'Content-Type': 'text/html' } }));
  await assert.rejects(invalid.challenge(), { code: 'portal_changed' });
});
test('accepts live-portal GIF CAPTCHAs but refuses active SVG content', async () => {
  for (const type of ['image/gif', 'image/svg+xml']) {
    const session = new PortalSession(async () => new Response('image fixture', { headers: { 'Content-Type': type } }));
    if (type === 'image/gif') assert.match(await session.request('/DefaultCaptcha/Generate?t=test', {}, 'image'), /^data:image\/gif;base64,/);
    else await assert.rejects(session.request('/DefaultCaptcha/Generate?t=test', {}, 'image'), { code: 'unexpected_response' });
  }
});

async function withApp(run) {
  const audit = [], origin = 'http://localhost:3000';
  const server = createApp({ origin, provider: 'official', audit: event => audit.push(event), portalFactory: () => ({ challenge: async () => 'data:image/png;base64,iVBORw==', verify: async data => ({ ...parseResult(resultHtml, data.ubrn), source: 'everify.bdris.gov.bd', timestamp: new Date().toISOString() }) }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, data, headers = {}) => fetch(base + path, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) });
  try { await run({ post, base, audit }); } finally { await new Promise(resolve => server.close(resolve)); }
}
test('HTTP workflow verifies once, binds sessions, rejects CSRF, and omits private data from logs', async () => withApp(async ({ post, base, audit }) => {
  assert.equal((await fetch(base + '/')).status, 200);
  const challenge = await post('/api/v1/captcha', {}), cookie = challenge.headers.get('set-cookie').split(';')[0];
  assert.match(challenge.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  const captcha = await challenge.json();
  assert.equal((await post('/api/v1/verify/birth-certificate', input, { Cookie: cookie, 'X-CSRF-Token': 'wrong' })).status, 403);
  assert.equal((await post('/api/v1/verify/birth-certificate', input, { 'X-CSRF-Token': captcha.csrf_token })).status, 409);
  const headers = { Cookie: cookie, 'X-CSRF-Token': captcha.csrf_token };
  const result = await post('/api/v1/verify/birth-certificate', input, headers);
  assert.equal(result.status, 200); assert.equal((await result.json()).status, 'success');
  assert.equal((await post('/api/v1/verify/birth-certificate', input, headers)).status, 409);
  for (const privateValue of [input.ubrn, input.dob, 'Test Person', captcha.csrf_token]) assert.ok(!JSON.stringify(audit).includes(privateValue));
}));
test('HTTP endpoints reject cross-origin requests, wrong methods and excess requests', async () => withApp(async ({ post, base }) => {
  assert.equal((await post('/api/v1/captcha', {}, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(base + '/api/v1/captcha')).status, 405);
  assert.equal((await post('/api/v1/captcha', {}, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await post('/api/v1/verify/birth-certificate', { ...input, dob: '2001-02-29' })).status, 400);
  for (let i = 0; i < 10; i++) await post('/api/v1/verify/birth-certificate', input);
  const limited = await post('/api/v1/captcha', {});
  assert.equal(limited.status, 429); assert.equal(limited.headers.get('retry-after'), '60');
}));
