import { db } from '@/db/database';
import { getSettings } from '@/lib/store-service';
import { backupSpreadsheet, getGoogleAccessToken, silentGoogleReconnect } from '@/lib/google-sheets';
import { BACKUP_TABLES } from '@/lib/backup';

// Backup file helpers live in lib/backup.ts; re-exported here so existing imports keep working.
export { exportBackup, importBackup } from '@/lib/backup';

const LAST_SYNC_KEY = 'mudi-last-sync';

export function getLastSyncedAt(): string | undefined {
  try {
    return window.localStorage.getItem(LAST_SYNC_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

let inflight: Promise<{ sent: true; via: string }> | null = null;

/**
 * Upload a full snapshot (Google Sheets, or the optional Apps Script URL).
 * - Only one upload runs at a time; callers share the same promise.
 * - Queue rows are removed only if they are older than the moment this upload READ the data, so a
 *   sale made while the upload is running is kept and sent by the next run (it used to be wiped by clear()).
 */
export function syncBackup() {
  // navigator.locks is shared by every tab of this site, so two open tabs never upload at the same time
  // (a slow upload of an older snapshot could otherwise overwrite a newer one).
  const locked = async (): Promise<Awaited<ReturnType<typeof run>>> => {
    if (typeof navigator === 'undefined' || !navigator.locks) return run();
    let out!: Awaited<ReturnType<typeof run>>;
    await navigator.locks.request('dokan-cloud-backup', async () => { out = await run(); });
    return out;
  };
  if (!inflight) inflight = locked().finally(() => (inflight = null));
  return inflight;
}

async function run() {
  if (!navigator.onLine) throw new Error('ইন্টারনেট সংযোগ নেই');
  const startedAt = new Date().toISOString();
  const settings = await getSettings();
  // An expired (1-hour) Google token is renewed silently, for the manual button as well as automatic backups.
  const token = getGoogleAccessToken() || (settings.spreadsheetId ? await silentGoogleReconnect(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || settings.googleClientId || '') : '');
  let via: string;

  if (token && settings.spreadsheetId) {
    await backupSpreadsheet(token, settings.spreadsheetId);
    via = 'google-sheets';
  } else if (settings.sheetsEndpoint) {
    const payload: Record<string, unknown[]> = {};
    for (const name of BACKUP_TABLES) payload[name] = await (db[name] as unknown as { toArray: () => Promise<unknown[]> }).toArray();
    // Apps Script endpoints do not send CORS headers, hence no-cors: the request goes out, the answer is opaque.
    await fetch(settings.sheetsEndpoint, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ action: 'backup', data: payload }),
    });
    via = 'apps-script';
  } else {
    throw new Error('Google অ্যাকাউন্ট সংযোগ করে Spreadsheet বাছুন, অথবা Apps Script URL যোগ করুন');
  }

  await db.syncQueue.where('createdAt').belowOrEqual(startedAt).delete();
  try {
    window.localStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
  } catch {
    /* storage unavailable: status line just shows no time */
  }
  return { sent: true as const, via };
}

/** Kept for existing callers: upload only when something changed. */
export async function flushSyncQueue() {
  if (!navigator.onLine) return;
  if ((await db.syncQueue.count()) > 0) await syncBackup();
}
