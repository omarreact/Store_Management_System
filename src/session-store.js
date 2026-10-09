import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { CookieJar } from 'tough-cookie';
import { AppError, PortalSession } from './portal.js';

export class MemorySessionStore {
  constructor() { this.sessions = new Map(); this.limits = new Map(); }
  prune() {
    for (const [key, value] of this.sessions) if (value.expires <= Date.now()) this.sessions.delete(key);
    for (const [key, value] of this.limits) if (value.until <= Date.now()) this.limits.delete(key);
  }
  async get(key) { this.prune(); return this.sessions.get(key); }
  async set(key, value) {
    this.prune();
    if (this.sessions.size >= 500 && !this.sessions.has(key)) throw new AppError('busy', 'The service is busy. Try later.', 503);
    this.sessions.set(key, value);
  }
  async delete(key) { this.sessions.delete(key); }
  async take(key) { this.prune(); const value = this.sessions.get(key); this.sessions.delete(key); return value; }
  async rate(key) {
    this.prune(); let value = this.limits.get(key);
    if (!value) {
      if (this.limits.size >= 10000) throw new AppError('busy', 'The service is busy. Try later.', 503);
      value = { count: 0, until: Date.now() + 60000 }; this.limits.set(key, value);
    }
    return ++value.count <= 12;
  }
}

export class RedisSessionStore {
  constructor({ url, token, encryptionKey, fetchImpl = fetch, prefix = 'bdris:v1' }) {
    this.url = url; this.token = token; this.encryptionKey = encryptionKey; this.fetch = fetchImpl; this.prefix = prefix;
  }
  ready() {
    if (!this.url?.startsWith('https://') || !this.token || !/^[a-f\d]{64}$/i.test(this.encryptionKey || ''))
      throw new AppError('session_store_unconfigured', 'Verification is not configured yet. Please use the official portal.', 503);
  }
  async command(command) {
    this.ready();
    const response = await this.fetch(this.url, { method: 'POST', headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(command), signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new AppError('session_store_unavailable', 'Verification is temporarily unavailable. Try later.', 503);
    const result = await response.json();
    if (result.error) throw new AppError('session_store_unavailable', 'Verification is temporarily unavailable. Try later.', 503);
    return result.result;
  }
  key(id) { return `${this.prefix}:session:${id}`; }
  seal(value) {
    const portal = value.portal;
    const data = JSON.stringify({ csrf: value.csrf, expires: value.expires, busy: value.busy, portal: { token: portal.token, captchaId: portal.captchaId, action: portal.action, jar: portal.jar.serializeSync() } });
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', Buffer.from(this.encryptionKey, 'hex'), iv);
    const encrypted = Buffer.concat([cipher.update(data, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
  }
  open(value) {
    if (!value) return undefined;
    try {
      const buffer = Buffer.from(value, 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', Buffer.from(this.encryptionKey, 'hex'), buffer.subarray(0, 12));
      decipher.setAuthTag(buffer.subarray(12, 28));
      const data = JSON.parse(Buffer.concat([decipher.update(buffer.subarray(28)), decipher.final()]).toString('utf8'));
      const portal = new PortalSession(); Object.assign(portal, data.portal); portal.jar = CookieJar.deserializeSync(data.portal.jar);
      return { ...data, portal };
    } catch { throw new AppError('session_expired', 'Load a new CAPTCHA before verifying.', 409); }
  }
  async get(key) { return this.open(await this.command(['GET', this.key(key)])); }
  async set(key, value) { this.ready(); await this.command(['SET', this.key(key), this.seal(value), 'PX', Math.max(1, value.expires - Date.now())]); }
  async delete(key) { await this.command(['DEL', this.key(key)]); }
  async take(key) { return this.open(await this.command(['GETDEL', this.key(key)])); }
  async rate(key) {
    const id = createHash('sha256').update(key || 'service').digest('hex');
    const count = await this.command(['EVAL', "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],60000) end; return n", '1', `${this.prefix}:limit:${id}`]);
    return count <= 12;
  }
}
export function configuredSessionStore() {
  if (process.env.VERCEL || process.env.SESSION_STORE === 'redis') return new RedisSessionStore({
    url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
    encryptionKey: process.env.SESSION_ENCRYPTION_KEY,
  });
  return new MemorySessionStore();
}
