import { db } from '@/db/database';
import { ensureDailyAutoBackup } from '@/lib/backup';
import { ensureDailyFolderBackup } from '@/lib/folder-backup';
import { silentGoogleReconnect, getGoogleAccessToken } from '@/lib/google-sheets';
import { getLastSyncedAt, syncBackup } from '@/lib/sheets';
import { getSettings, reconcileStock } from '@/lib/store-service';
import { useAppStore, type SyncState } from '@/stores/app-store';

const TICK_MS = 60_000; // how often we look for unsent changes
const MIN_GAP_MS = 2 * 60_000; // never upload more often than this
const MAX_BACKOFF_MS = 15 * 60_000;

let failures = 0;
let nextTryAt = 0;
let lastUploadAt = 0;
let busy = false;
// The outcome of the latest real attempt (error or needs-login). While waiting to retry we keep showing it,
// so neither an older failure nor an unrelated earlier state can replace what actually happened last.
let lastOutcome: SyncState | null = null;
let lastOutcomeAt = 0;

/**
 * Remember a failure with the moment it became true. needs-login is dated from the start of the attempt (an upload
 * that succeeds elsewhere during silent renewal is newer); an upload error is dated when it happened, because the
 * upload may first wait for another tab's backup, and a failure after that wait is newer than that backup.
 */
function setOutcome(o: SyncState, at: number) {
  lastOutcome = o;
  lastOutcomeAt = at;
  return o;
}

/**
 * The remembered failure, or null once it no longer holds: a later successful upload from anywhere
 * (e.g. the Settings page) or a fresh Google token clears it, together with the retry backoff.
 */
function currentProblem(): SyncState | null {
  if (!lastOutcome) return null;
  const syncedAt = Date.parse(getLastSyncedAt() ?? '') || 0;
  const recovered = syncedAt > lastOutcomeAt || (lastOutcome.status === 'needs-login' && !!getGoogleAccessToken());
  if (!recovered) return lastOutcome;
  lastOutcome = null;
  failures = 0;
  nextTryAt = 0;
  return null;
}

const setSync = (s: Parameters<ReturnType<typeof useAppStore.getState>['setSync']>[0]) => useAppStore.getState().setSync(s);

/**
 * One automatic cloud-backup attempt. Safe to call as often as you like: it does nothing unless
 * something changed, the shop is online and a backup target is configured, and after a failure it
 * waits (30s, 1m, 2m ... max 15m) instead of hammering Google.
 */
export async function tryCloudBackup(force = false): Promise<'busy' | void> {
  if (busy) return 'busy';
  busy = true;
  let attemptStartedAt = Date.now();
  try {
    if (!navigator.onLine) return setSync({ status: 'offline' });
    const settings = await getSettings();
    if (!settings.spreadsheetId && !settings.sheetsEndpoint) return setSync({ status: 'not-configured' });
    if (settings.autoBackup === false && !force) return;
    const pending = (await db.syncQueue.count()) > 0;
    if (!pending && !force) return setSync({ status: 'ok', lastSyncedAt: getLastSyncedAt() });
    const now = Date.now();
    // Unsent changes are waiting for the next allowed attempt: say so instead of "up to date".
    // During retry backoff keep showing the error (and its reason); otherwise unsent changes just wait for the next slot.
    const problem = currentProblem();
    if (!force && now < nextTryAt) return problem ? setSync(problem) : undefined;
    // Inside the minimum gap, a standing problem (needs-login, error) still wins over "waiting".
    if (!force && now - lastUploadAt < MIN_GAP_MS) return setSync(problem ?? { status: 'pending', lastSyncedAt: getLastSyncedAt() });

    attemptStartedAt = Date.now();
    if (settings.spreadsheetId && !getGoogleAccessToken()) {
      const token = await silentGoogleReconnect(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || settings.googleClientId || '');
      // The Apps Script URL needs no Google sign-in: fall back to it instead of stopping.
      if (!token && !settings.sheetsEndpoint) {
        return setSync(setOutcome({ status: 'needs-login' }, attemptStartedAt));
      }
    }

    setSync({ status: 'syncing', error: undefined });
    await syncBackup();
    failures = 0;
    nextTryAt = 0;
    lastOutcome = null;
    lastUploadAt = Date.now();
    setSync({ status: 'ok', lastSyncedAt: getLastSyncedAt(), error: undefined });
  } catch (e) {
    failures += 1;
    nextTryAt = Date.now() + Math.min(MAX_BACKOFF_MS, 30_000 * 2 ** (failures - 1));
    setSync(setOutcome({ status: 'error', error: e instanceof Error ? e.message : 'ব্যাকআপ ব্যর্থ' }, Date.now()));
  } finally {
    busy = false;
  }
}

/**
 * Everything that should "just happen" while the shop uses the app:
 *  - ask the browser to keep the data (prevents silent eviction when the disk is low)
 *  - repair stock/batch drift
 *  - one on-device snapshot per day (7 kept)
 *  - cloud backup after changes, when the network returns, and when the tab is hidden/closed
 */
export function startAutomation(): () => void {
  let stopped = false;

  void (async () => {
    try {
      await db.open();
    } catch (e) {
      useAppStore.getState().setDbError(e instanceof Error ? e.message : 'Browser storage unavailable');
      return;
    }
    try {
      await navigator.storage?.persist?.();
      await reconcileStock();
      await ensureDailyAutoBackup();
      await ensureDailyFolderBackup().catch((e) => console.error('folder backup failed', e));
    } catch (e) {
      console.error('startup maintenance failed', e);
    }
    if (!stopped) void tryCloudBackup();
  })();

  const timer = setInterval(() => void tryCloudBackup(), TICK_MS);
  // The Windows app often stays open for days: check the daily folder backup every hour too.
  const folderTimer = setInterval(() => void ensureDailyFolderBackup().catch(() => {}), 60 * 60_000);
  const onOnline = () => void tryCloudBackup();
  const onHidden = () => {
    if (document.visibilityState === 'hidden') void tryCloudBackup();
  };
  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onHidden);
  return () => {
    stopped = true;
    clearInterval(timer);
    clearInterval(folderTimer);
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onHidden);
  };
}
