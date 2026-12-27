/**
 * License format shared by the app (offline checks) and the license API (signing).
 *
 * A purchase gives a license KEY (PIN-XXXXX-XXXXX-XXXXX-XXXXX). Activating it on a PC returns a signed
 * ACTIVATION TOKEN bound to that PC's device id. The app keeps the token and checks it offline with the
 * public key below, so after one online activation the shop never needs the internet again.
 */
import { verifyAsync } from '@noble/ed25519';

/** Ed25519 public key (raw, hex). The matching private key lives only in the license server's env (LICENSE_PRIVATE_KEY). */
export const LICENSE_PUBLIC_KEY_HEX = '8373e1ade0b2e0f34a7a5f72f7cf817629f6a5ff36192ba4cef8fbc2036a8b12';

export const TRIAL_DAYS = 14;
export const PRODUCT_NAME = 'PIN Store';

/** Where the app talks to the license API (absolute, because the Windows app runs from pinstore://). */
export const LICENSE_API_BASE = (process.env.NEXT_PUBLIC_LICENSE_API || 'https://store.pincodeit.com').replace(/\/$/, '');

export type TokenPayload = {
  v: 1;
  /** first 16 hex chars of sha256(key): identifies the license without revealing the key */
  lic: string;
  /** last 5 chars of the key, for display ("…-7KQ2M") */
  tail: string;
  dev: string;
  email?: string;
  plan: 'lifetime';
  /** issued at, ms */
  iat: number;
};

// Crockford base32 without I, L, O, U: nothing a shopkeeper can misread when typing a key.
const KEY_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const KEY_RE = /^PIN(-[0-9A-HJKMNP-TV-Z]{5}){4}$/;

export function normalizeKey(input: string): string {
  const s = input.toUpperCase().replace(/[\s_]/g, '');
  // Strip the "PIN" prefix BEFORE fixing look-alike characters (its I must not become 1).
  const body = s.replace(/^PIN-?/, '').replace(/-/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (body.length !== 20) return s;
  return 'PIN-' + body.match(/.{5}/g)!.join('-');
}

export const isKeyFormat = (key: string) => KEY_RE.test(key);

export function randomKey(random: (n: number) => Uint8Array): string {
  const bytes = random(20);
  let body = '';
  for (const b of bytes) body += KEY_ALPHABET[b & 31];
  return 'PIN-' + body.match(/.{5}/g)!.join('-');
}

const b64url = {
  encode(bytes: Uint8Array) {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  decode(text: string) {
    const s = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  },
};
export { b64url };

const hexToBytes = (hex: string) => Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16));
const utf8 = (s: string) => new TextEncoder().encode(s);

export function encodePayload(p: TokenPayload) {
  return b64url.encode(utf8(JSON.stringify(p)));
}

/** Returns the payload if the token is genuine (signed by our server) and unaltered; otherwise null. */
export async function verifyToken(token: string, publicKeyHex = LICENSE_PUBLIC_KEY_HEX): Promise<TokenPayload | null> {
  try {
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;
    const ok = await verifyAsync(b64url.decode(sig), utf8(body), hexToBytes(publicKeyHex));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(b64url.decode(body))) as TokenPayload;
    return payload.v === 1 ? payload : null;
  } catch {
    return null;
  }
}

/** Bangla digits for numbers shown inside Bangla text. */
export const toBn = (n: number | string) => String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
