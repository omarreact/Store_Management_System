/**
 * Client-only portable PIN Store backup encryption.
 * Passwords and derived keys never leave the current browser tab.
 */
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const FORMAT = 'PINSTORE-AES256-GCM';
const ITERATIONS = 310_000;
const MAX_ENCRYPTED_BYTES = 75 * 1024 * 1024;

export interface EncryptedBackup {
  format: typeof FORMAT;
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  createdAt: string;
}

function base64(bytes: Uint8Array): string {
  let result = '';
  const chunk = 0x4000;
  for (let i = 0; i < bytes.length; i += chunk) {
    result += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(result);
}

function unbase64(value: string): Uint8Array {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4 !== 0) {
    throw new Error('Invalid encrypted backup encoding.');
  }
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function derive(passphrase: string, salt: Uint8Array, iterations: number) {
  const source = await crypto.subtle.importKey('raw', encoder.encode(passphrase).buffer as ArrayBuffer, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt.buffer as ArrayBuffer, iterations },
    source,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBackup(blob: Blob, passphrase: string): Promise<Blob> {
  if (passphrase.length < 12) throw new Error('Use a backup password with at least 12 characters.');
  if (blob.size > MAX_ENCRYPTED_BYTES) throw new Error('Backup is too large for browser encryption.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(passphrase, salt, ITERATIONS);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv.buffer as ArrayBuffer }, key, await blob.arrayBuffer());
  const envelope: EncryptedBackup = {
    format: FORMAT, version: 1, kdf: 'PBKDF2-SHA256', iterations: ITERATIONS,
    salt: base64(salt), iv: base64(iv), ciphertext: base64(new Uint8Array(encrypted)),
    createdAt: new Date().toISOString()
  };
  return new Blob([JSON.stringify(envelope)], { type: 'application/json' });
}

export async function decryptBackup(file: Blob, passphrase: string): Promise<Blob> {
  if (!passphrase) throw new Error('Enter the backup password.');
  if (file.size > MAX_ENCRYPTED_BYTES * 1.5) throw new Error('Encrypted backup is too large.');
  let envelope: Partial<EncryptedBackup>;
  try { envelope = JSON.parse(await file.text()) as Partial<EncryptedBackup>; }
  catch { throw new Error('Invalid encrypted backup file.'); }
  if (envelope.format !== FORMAT || envelope.version !== 1 ||
    envelope.kdf !== 'PBKDF2-SHA256' || envelope.iterations !== ITERATIONS ||
    typeof envelope.ciphertext !== 'string' ||
    typeof envelope.salt !== 'string' || typeof envelope.iv !== 'string') {
    throw new Error('Unsupported or invalid PIN Store encrypted backup.');
  }
  const salt = unbase64(envelope.salt);
  const iv = unbase64(envelope.iv);
  const payload = unbase64(envelope.ciphertext);
  if (salt.length !== 16 || iv.length !== 12 || payload.length > MAX_ENCRYPTED_BYTES) {
    throw new Error('Invalid encrypted backup parameters.');
  }
  const key = await derive(passphrase, salt, ITERATIONS);
  try {
    const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv.buffer as ArrayBuffer }, key, payload.buffer as ArrayBuffer);
    // Decode/reencode to ensure UTF-8 data is a JSON document before returning.
    const text = decoder.decode(plaintext);
    JSON.parse(text);
    return new Blob([text], { type: 'application/json' });
  } catch {
    throw new Error('Incorrect backup password or a damaged backup file.');
  }
}
