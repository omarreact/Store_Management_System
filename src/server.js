import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { AppError, PortalSession, validateInput } from './portal.js';

const TTL = 5 * 60 * 1000;
const random = () => randomBytes(32).toString('hex');
const equal = (a, b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function createApp({ origin = process.env.APP_ORIGIN || 'http://localhost:3000', portalFactory = () => new PortalSession(), audit = event => console.info(JSON.stringify(event)) } = {}) {
  const sessions = new Map(), limits = new Map();
  const secure = origin.startsWith('https:');
  const cookieName = secure ? '__Host-bdris_session' : 'bdris_session';
  const assets = new Map([['/', ['index.html', 'text/html; charset=utf-8']], ['/app.js', ['app.js', 'text/javascript; charset=utf-8']], ['/styles.css', ['styles.css', 'text/css; charset=utf-8']]]);
  function prune() {
    const now = Date.now();
    for (const [id, session] of sessions) if (session.expires <= now) sessions.delete(id);
    for (const [id, entry] of limits) if (entry.until <= now) limits.delete(id);
  }
  const timer = setInterval(prune, 30000); timer.unref();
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
      if (!['/api/v1/captcha', '/api/v1/verify/birth-certificate'].includes(path)) return json(404, { status: 'error', message: 'Not found.' });
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return json(405, { status: 'error', message: 'Use POST.' }); }
      operation = path.endsWith('/captcha') ? 'challenge' : 'verify';
      // Configured origin rather than Host or forwarded headers determines trust.
      if (req.headers.origin !== origin || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin'))
        throw new AppError('origin_rejected', 'This request must come from the application.', 403);
      prune();
      // Socket address is trustworthy; forwarding headers are intentionally ignored.
      const key = req.socket.remoteAddress;
      let bucket = limits.get(key);
      if (!bucket) {
        if (limits.size >= 10000) throw new AppError('busy', 'The service is busy. Try again later.', 503);
        bucket = { count: 0, until: Date.now() + 60000 }; limits.set(key, bucket);
      }
      if (++bucket.count > 12) { res.setHeader('Retry-After', '60'); throw new AppError('rate_limited', 'Too many requests. Wait a minute before trying again.', 429); }
      if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('invalid_content_type', 'Submit JSON.', 415);
      let size = 0, chunks = [];
      for await (const chunk of req) { size += chunk.length; if (size > 4096) throw new AppError('body_too_large', 'The request is too large.', 413); chunks.push(chunk); }
      let input;
      try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new AppError('invalid_json', 'Submit valid JSON.'); }
      const sid = req.headers.cookie?.split(';').map(c => c.trim()).find(c => c.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
      const existing = sessions.get(sid);
      if (existing?.busy) throw new AppError('session_busy', 'Wait for the current request to finish.', 409);
      if (operation === 'challenge') {
        if (existing) sessions.delete(sid);
        if (sessions.size >= 500) throw new AppError('busy', 'The service is busy. Try again later.', 503);
        const id = random(), session = { portal: portalFactory(), csrf: random(), expires: Date.now() + TTL, busy: true };
        sessions.set(id, session);
        try {
          const image = await session.portal.challenge();
          session.busy = false;
          session.expires = Date.now() + TTL;
          res.setHeader('Set-Cookie', `${cookieName}=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=300${secure ? '; Secure' : ''}`);
          audit({ requestId, operation, status: 'success', timestamp: new Date().toISOString() });
          return json(200, { status: 'success', captcha_image: image, csrf_token: session.csrf, expires_at: new Date(session.expires).toISOString() });
        } catch (error) { sessions.delete(id); throw error; }
      }
      validateInput(input);
      if (!existing || existing.expires <= Date.now()) throw new AppError('session_expired', 'Load a new CAPTCHA before verifying.', 409);
      if (!equal(req.headers['x-csrf-token'], existing.csrf)) throw new AppError('csrf_rejected', 'Load a new CAPTCHA and try again.', 403);
      existing.busy = true;
      // Consume before submitting: a challenge cannot be replayed or sent concurrently.
      sessions.delete(sid);
      res.setHeader('Set-Cookie', `${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure ? '; Secure' : ''}`);
      const result = await existing.portal.verify(input);
      audit({ requestId, operation, status: result.status, timestamp: new Date().toISOString() });
      return json(200, result);
    } catch (error) {
      const known = error instanceof AppError;
      const code = known ? error.code : ['TimeoutError', 'AbortError'].includes(error.name) ? 'portal_timeout' : 'service_unavailable';
      audit({ requestId, operation, status: 'error', code, timestamp: new Date().toISOString() });
      return json(known ? error.status : code === 'portal_timeout' ? 504 : 503, { status: 'error', error: code, message: known ? error.message : 'The service could not reach the official portal. Try again later.', request_id: requestId });
    }
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;
  server.on('close', () => clearInterval(timer));
  return server;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.env.NODE_ENV === 'production' && !process.env.APP_ORIGIN?.startsWith('https://')) throw new Error('Set APP_ORIGIN to the exact HTTPS origin in production.');
  createApp().listen(Number(process.env.PORT || 3000), () => console.info('Birth verification app listening.'));
}
