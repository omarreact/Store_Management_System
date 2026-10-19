import { db } from '@/db/database';
import { encryptBackup } from '@/lib/backup-crypto';
import { exportBackup } from '@/lib/sheets';

const INTERVAL_MS = 15 * 60 * 1000;
const LAST_BACKUP_KEY = 'pinstore-last-folder-backup';
const FILENAME = /^PINSTORE-backup-\d{8}T\d{6}-[a-f0-9-]+\.json$/;
let running = false;

interface HandlePermissions {
  queryPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>;
}

function getPermissionTarget(handle: FileSystemDirectoryHandle): HandlePermissions {
  return handle as unknown as HandlePermissions;
}

export function folderBackupSupported(): boolean {
  return typeof window !== 'undefined' &&
    typeof (window as Window & { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

export async function selectBackupFolder(): Promise<string> {
  const picker = (window as Window & {
    showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<FileSystemDirectoryHandle>
  }).showDirectoryPicker;
  if (!picker) throw new Error('This browser does not support automatic folder backups.');
  // Called synchronously from a user button gesture.
  const handle = await picker.call(window, { mode: 'readwrite' });
  await db.backupTargets.put({ id: 'local-folder', handle });
  return handle.name;
}

export async function getBackupFolder(): Promise<string | null> {
  const target = await db.backupTargets.get('local-folder');
  return target?.handle.name ?? null;
}

export function lastFolderBackup(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(LAST_BACKUP_KEY);
}

async function removeOldBackups(handle: FileSystemDirectoryHandle): Promise<void> {
  const enumerable = handle as unknown as {
    entries?: () => AsyncIterable<[string, FileSystemHandle]>
  };
  if (!enumerable.entries) return;
  const names: string[] = [];
  for await (const [name, item] of enumerable.entries()) {
    if (item.kind === 'file' && FILENAME.test(name)) names.push(name);
  }
  names.sort().reverse();
  // Only delete PIN Store backup files: never touch user's other files.
  for (const old of names.slice(7)) await handle.removeEntry(old);
}

export async function saveEncryptedFolderBackup(passphrase: string, allowPermissionPrompt = false): Promise<string> {
  if (running) throw new Error('A backup is already running.');
  running = true;
  try {
    const target = await db.backupTargets.get('local-folder');
    if (!target) throw new Error('Choose a backup folder first.');
    const permissions = getPermissionTarget(target.handle);
    let state = await permissions.queryPermission?.({ mode: 'readwrite' }) ?? 'prompt';
    if (state !== 'granted' && allowPermissionPrompt) {
      state = await permissions.requestPermission?.({ mode: 'readwrite' }) ?? 'denied';
    }
    if (state !== 'granted') throw new Error('Folder permission expired. Open PIN Store and allow folder access.');

    const filename = 'PINSTORE-backup-' +
      new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '') +
      '-' + crypto.randomUUID() + '.json';
    const contents = await encryptBackup(await exportBackup(), passphrase);
    const file = await target.handle.getFileHandle(filename, { create: true });
    const writable = await file.createWritable();
    try {
      await writable.write(contents);
      await writable.close();
    } catch (error) {
      await writable.abort().catch(() => undefined);
      throw error;
    }
    const verified = await file.getFile();
    if (verified.size !== contents.size) throw new Error('Backup file size verification failed.');
    const at = new Date().toISOString();
    localStorage.setItem(LAST_BACKUP_KEY, at);
    await removeOldBackups(target.handle);
    window.dispatchEvent(new Event('pinstore-backup-complete'));
    return filename;
  } finally {
    running = false;
  }
}

/** Foreground best-effort backup while a user has unlocked the current session. */
export function enableFolderAutoBackup(passphrase: string, onError?: (message: string) => void): () => void {
  let stopped = false;
  async function tick() {
    if (stopped || document.hidden || running) return;
    try {
      if (!(await db.backupTargets.get('local-folder'))) return;
      const previous = Date.parse(lastFolderBackup() || '') || 0;
      if (Date.now() - previous < INTERVAL_MS) return;
      // Do not keep writing unmodified snapshot versions every 15 minutes.
      const lastChange = await db.syncQueue.orderBy('id').last();
      if (previous && lastChange && Date.parse(lastChange.createdAt) <= previous &&
          Date.now() - previous < 24 * 60 * 60 * 1000) return;
      await saveEncryptedFolderBackup(passphrase);
    } catch (error) {
      onError?.(error instanceof Error ? error.message : 'Automatic folder backup failed.');
    }
  }
  const timer = window.setInterval(() => void tick(), 60_000);
  const onOnline = () => { void tick(); };
  const onFocus = () => { void tick(); };
  window.addEventListener('online', onOnline);
  window.addEventListener('focus', onFocus);
  void tick();
  return () => {
    stopped = true;
    clearInterval(timer);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('focus', onFocus);
  };
}
