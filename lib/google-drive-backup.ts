import { exportBackup, importBackup } from '@/lib/sheets';

const DRIVE = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_NAME = 'Mudi Dokan Manager Backups';
const BACKUP_PREFIX = 'mudi-dokan-encrypted-';

export interface DriveBackupFile {
  id: string;
  name: string;
  createdTime: string;
  size?: string;
  webViewLink?: string;
}

interface DriveFileList { files?: DriveBackupFile[] }
interface DriveFile { id: string; name: string; createdTime?: string; webViewLink?: string }

async function driveRequest<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${DRIVE}/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.error?.message || `Google Drive error (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

async function findOrCreateFolder(token: string): Promise<string> {
  const query = new URLSearchParams({
    q: `name = '${FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    spaces: 'drive',
    pageSize: '20',
    orderBy: 'createdTime',
    fields: 'files(id,name)',
  });
  const found = await driveRequest<DriveFileList>(token, `files?${query}`);
  const folder = found.files?.find((file) => file.name === FOLDER_NAME);
  if (folder) return folder.id;
  const created = await driveRequest<DriveFile>(token, 'files?fields=id,name', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
  });
  return created.id;
}

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function encryptBackup(plainText: string, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plainText));
  return JSON.stringify({
    format: 'pincodeit-drive-backup',
    version: 1,
    algorithm: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: 310000,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  });
}

async function decryptBackup(envelopeText: string, password: string): Promise<string> {
  const envelope = JSON.parse(envelopeText) as {
    format?: string; version?: number; salt?: string; iv?: string; ciphertext?: string;
  };
  if (envelope.format !== 'pincodeit-drive-backup' || envelope.version !== 1 ||
      !envelope.salt || !envelope.iv || !envelope.ciphertext) {
    throw new Error('এই ফাইলটি PINCODE IT encrypted backup নয় বা ফাইলটি ক্ষতিগ্রস্ত।');
  }
  try {
    const key = await deriveKey(password, fromBase64(envelope.salt));
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(envelope.iv) },
      key,
      fromBase64(envelope.ciphertext),
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error('ব্যাকআপ পাসওয়ার্ড ভুল অথবা ব্যাকআপ ফাইলটি পরিবর্তিত হয়েছে।');
  }
}

export async function listDriveBackups(token: string): Promise<DriveBackupFile[]> {
  const folderId = await findOrCreateFolder(token);
  const query = new URLSearchParams({
    q: `'${folderId}' in parents and trashed = false and name contains '${BACKUP_PREFIX}'`,
    spaces: 'drive',
    pageSize: '100',
    orderBy: 'createdTime desc',
    fields: 'files(id,name,createdTime,size,webViewLink)',
  });
  const result = await driveRequest<DriveFileList>(token, `files?${query}`);
  return result.files ?? [];
}

export async function createDriveBackup(token: string, password: string): Promise<DriveBackupFile> {
  if (password.length < 12) throw new Error('ব্যাকআপ পাসওয়ার্ড কমপক্ষে ১২ অক্ষরের হতে হবে।');
  const folderId = await findOrCreateFolder(token);
  const source = await exportBackup();
  const encrypted = await encryptBackup(await source.text(), password);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const name = `${BACKUP_PREFIX}${stamp}.json.enc`;
  const boundary = `pincodeit_${crypto.randomUUID()}`;
  const metadata = { name, mimeType: 'application/octet-stream', parents: [folderId] };
  const body = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    'Content-Type: application/octet-stream',
    '',
    encrypted,
    `--${boundary}--`,
    '',
  ].join('\r\n');
  const response = await fetch(`${UPLOAD}/files?uploadType=multipart&fields=id,name,createdTime,size,webViewLink`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.error?.message || `Google Drive upload failed (${response.status})`);
  }
  return response.json() as Promise<DriveBackupFile>;
}

export async function restoreDriveBackup(token: string, fileId: string, password: string): Promise<void> {
  const response = await fetch(`${DRIVE}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`Google Drive download failed (${response.status})`);
  const plainText = await decryptBackup(await response.text(), password);
  const parsed = JSON.parse(plainText) as { schemaVersion?: number; data?: unknown };
  if (parsed.schemaVersion !== 1 || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('ব্যাকআপের ডেটা সংস্করণ সমর্থিত নয়।');
  }
  const file = new File([plainText], 'drive-restore.json', { type: 'application/json' });
  await importBackup(file);
}
