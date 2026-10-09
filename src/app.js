import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { AppError, PortalSession, validateInput } from './portal.js';
import { configuredSessionStore, MemorySessionStore } from './session-store.js';
import { BirthApi } from './birth-api.js';

const TTL = 5 * 60 * 1000;
const random = () => randomBytes(32).toString('hex');
const equal = (a, b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function appOrigin() {
  return process.env.APP_ORIGIN || (process.env.VERCEL ? 'https://pinstore-chi.vercel.app' : 'http://localhost:3000');
}
export function createApp({ origin = appOrigin(), provider = process.env.BIRTH_PROVIDER || 'bdservice24', birthApi = new BirthApi(), portalFactory = () => new PortalSession(), store = provider === 'official' ? configuredSessionStore() : new MemorySessionStore(), audit = event => console.info(JSON.stringify(event)) } = {}) {
  const secure = origin.startsWith('https:');
  const cookieName = secure ? '__Host-bdris_session' : 'bdris_session';
  const assets = new Map([['/', ['index.html', 'text/html; charset=utf-8']], ['/app.js', ['app.js', 'text/javascript; charset=utf-8']], ['/styles.css', ['styles.css', 'text/css; charset=utf-8']]]);
  for (const [file, type] of [['assets/bengali.ttf','font/ttf'],['assets/OFL.txt','text/plain'],['certificate.js','text/javascript'],['certificate.css','text/css'],['assets/government-emblem.png','image/png'],['assets/registration-watermark.png','image/png']]) assets.set('/'+file, [file,type]);
  const server = http.createServer(async (req, res) => {
    const requestId = random().slice(0, 16);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
    const json = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(value)); };
    let operation = 'request';
    try {
      const path = new URL(req.url, origin).pathname;
      if (assets.has(path) && req.method === 'GET') {
        const [file, type] = assets.get(path);
        const contents = await readFile(new URL('../public/' + file, import.meta.url));
        res.writeHead(200, { 'Content-Type': type }); return res.end(contents);
      }
      if (path === '/health' && req.method === 'GET') return json(200, { status: 'ok' });
      if (path === '/api/v1/provider' && req.method === 'GET') return json(200, { provider, captcha_required: provider === 'official', source: provider === 'official' ? 'everify.bdris.gov.bd' : 'bdservice24.online' });
      if (!['/api/v1/captcha', '/api/v1/verify/birth-certificate'].includes(path)) return json(404, { status: 'error', message: 'Not found.' });
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return json(405, { status: 'error', message: 'Use POST.' }); }
      operation = path.endsWith('/captcha') ? 'challenge' : 'verify';
      // Configured origin rather than Host or forwarded headers determines trust.
      const origins = new Set([origin]);
      if (process.env.VERCEL) for (const hostname of [process.env.VERCEL_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL])
        if (hostname?.endsWith('.vercel.app')) origins.add(`https://${hostname}`);
      if (!origins.has(req.headers.origin) || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin'))
        throw new AppError('origin_rejected', 'This request must come from the application.', 403);
      if (!['official', 'bdservice24'].includes(provider)) throw new AppError('provider_unconfigured', 'The verification provider is not configured.', 503);
      if (provider !== 'official' && operation === 'challenge')
        throw new AppError('captcha_not_required', 'The selected provider does not require a CAPTCHA.', 409);
      // Socket address is trustworthy; forwarding headers are intentionally ignored.
      const key = req.socket.remoteAddress;
      if (!await store.rate(key)) { res.setHeader('Retry-After', '60'); throw new AppError('rate_limited', 'Too many requests. Wait a minute before trying again.', 429); }
      if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('invalid_content_type', 'Submit JSON.', 415);
      let input;
      if (req.body !== undefined) {
        const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
        if (Buffer.byteLength(raw || '') > 4096) throw new AppError('body_too_large', 'The request is too large.', 413);
        try { input = JSON.parse(raw); } catch { throw new AppError('invalid_json', 'Submit valid JSON.'); }
      } else {
        let size = 0, chunks = [];
        for await (const chunk of req) { size += chunk.length; if (size > 4096) throw new AppError('body_too_large', 'The request is too large.', 413); chunks.push(chunk); }
        try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new AppError('invalid_json', 'Submit valid JSON.'); }
      }
      if (provider !== 'official') {
        validateInput(input, { requireCaptcha: false });
        const result = await birthApi.verify(input);
        audit({ requestId, operation, status: result.status, source: 'bdservice24.online', timestamp: new Date().toISOString() });
        return json(200, result);
      }
      const sid = req.headers.cookie?.split(';').map(c => c.trim()).find(c => c.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
      const existing = sid && /^[a-f\d]{64}$/.test(sid) ? await store.get(sid) : undefined;
      if (existing?.busy) throw new AppError('session_busy', 'Wait for the current request to finish.', 409);
      if (operation === 'challenge') {
        if (existing) await store.delete(sid);
        const id = random(), session = { portal: portalFactory(), csrf: random(), expires: Date.now() + TTL, busy: true };
        await store.set(id, session);
        try {
          const image = await session.portal.challenge();
          session.busy = false;
          session.expires = Date.now() + TTL;
          await store.set(id, session);
          res.setHeader('Set-Cookie', `${cookieName}=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=300${secure ? '; Secure' : ''}`);
          audit({ requestId, operation, status: 'success', timestamp: new Date().toISOString() });
          return json(200, { status: 'success', captcha_image: image, csrf_token: session.csrf, expires_at: new Date(session.expires).toISOString() });
        } catch (error) { await store.delete(id); throw error; }
      }
      validateInput(input);
      if (!existing || existing.expires <= Date.now()) throw new AppError('session_expired', 'Load a new CAPTCHA before verifying.', 409);
      if (!equal(req.headers['x-csrf-token'], existing.csrf)) throw new AppError('csrf_rejected', 'Load a new CAPTCHA and try again.', 403);
      // Consume before submitting: a challenge cannot be replayed or sent concurrently.
      const consumed = await store.take(sid);
      if (!consumed || consumed.expires <= Date.now() || !equal(consumed.csrf, existing.csrf))
        throw new AppError('session_expired', 'Load a new CAPTCHA before verifying.', 409);
      res.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure ? '; Secure' : ''}`);
      const result = await consumed.portal.verify(input);
      audit({ requestId, operation, status: result.status, timestamp: new Date().toISOString() });
      return json(200, result);
    } catch (error) {
      const known = error instanceof AppError;
      const code = known ? error.code : ['TimeoutError', 'AbortError'].includes(error.name) ? 'provider_timeout' : 'service_unavailable';
      audit({ requestId, operation, status: 'error', code, timestamp: new Date().toISOString() });
      return json(known ? error.status : code === 'provider_timeout' ? 504 : 503, { status: 'error', error: code, message: known ? error.message : 'The verification provider could not be reached. Try again later.', request_id: requestId });
    }
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;
  return server;
}
