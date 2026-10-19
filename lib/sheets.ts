import { db } from '@/db/database';
import { getSettings } from '@/lib/store-service';
import { backupSpreadsheet, getGoogleAccessToken } from '@/lib/google-sheets';

export const BACKUP_TABLES = ['products', 'sales', 'purchases', 'parties', 'ledger', 'stockMovements', 'messageLogs', 'settings'] as const;
type BackupTable = typeof BACKUP_TABLES[number];
type Snapshot = Record<BackupTable, Record<string, unknown>[]>;

export interface StoreBackup {
  schemaVersion: 1;
  exportedAt: string;
  data: Snapshot;
}

function assertSnapshot(value: unknown): asserts value is StoreBackup {
  if (!value || typeof value !== 'object') throw new Error('Backup content is missing.');
  const obj = value as Record<string, unknown>;
  if (obj.schemaVersion !== 1 || typeof obj.exportedAt !== 'string' ||
      !obj.data || typeof obj.data !== 'object') {
    throw new Error('Unsupported or damaged PIN Store backup.');
  }
  const data = obj.data as Record<string, unknown>;
  let recordCount = 0;
  for (const table of BACKUP_TABLES) {
    const records = data[table];
    if (!Array.isArray(records) || records.length > 200_000 ||
        !records.every(row => row && typeof row === 'object' && !Array.isArray(row))) {
      throw new Error('Invalid or missing backup table: ' + table);
    }
    recordCount += records.length;
  }
  if (recordCount > 500_000) throw new Error('Backup exceeds the supported record limit.');
  for (const table of BACKUP_TABLES.filter(name => name !== 'settings')) {
    const ids = new Set<string>();
    for (const row of data[table] as Record<string, unknown>[]) {
      if (typeof row.id !== 'number' || !Number.isSafeInteger(row.id) || row.id <= 0) {
        throw new Error('Invalid record ID in backup table: ' + table);
      }
      const key = String(row.id);
      if (ids.has(key)) throw new Error('Duplicate record ID in backup table: ' + table);
      ids.add(key);
    }
  }
  for (const row of data.settings as Record<string, unknown>[]) {
    if (row.id !== 'shop') throw new Error('Invalid shop settings record.');
  }
}

export async function exportBackup(): Promise<Blob> {
  const data = {} as Snapshot;
  await db.transaction('r', BACKUP_TABLES.map(table => db[table]) as never, async () => {
    for (const table of BACKUP_TABLES) {
      data[table] = await db[table].toArray() as unknown as Record<string, unknown>[];
    }
  });
  const snapshot: StoreBackup = { schemaVersion: 1, exportedAt: new Date().toISOString(), data };
  return new Blob([JSON.stringify(snapshot)], { type: 'application/json' });
}

export async function inspectBackup(file: Blob): Promise<{ exportedAt: string; counts: Record<BackupTable, number> }> {
  if (file.size > 50 * 1024 * 1024) throw new Error('Backup is larger than 50 MB.');
  let value: unknown;
  try { value = JSON.parse(await file.text()); }
  catch { throw new Error('Backup file is not valid JSON.'); }
  assertSnapshot(value);
  return {
    exportedAt: value.exportedAt,
    counts: Object.fromEntries(BACKUP_TABLES.map(table => [table, value.data[table].length])) as Record<BackupTable, number>
  };
}

/** Destructive restore: always require explicit user confirmation in the caller. */
export async function importBackup(file: Blob): Promise<void> {
  if (file.size > 50 * 1024 * 1024) throw new Error('Backup is larger than 50 MB.');
  let value: unknown;
  try { value = JSON.parse(await file.text()); }
  catch { throw new Error('Backup file is not valid JSON.'); }
  assertSnapshot(value);
  const snapshot: StoreBackup = value;
  const tables = [...BACKUP_TABLES.map(table => db[table]), db.syncQueue];
  await db.transaction('rw', tables as never, async () => {
    for (const table of BACKUP_TABLES) {
      // Dexie table union types are structurally wider than snapshot rows.
      const target = db[table] as unknown as {
        clear: () => Promise<void>;
        bulkPut: (rows: Record<string, unknown>[]) => Promise<unknown>
      };
      await target.clear();
      if (snapshot.data[table].length) await target.bulkPut(snapshot.data[table]);
    }
    // Old queued actions belong to the previous dataset. Request a new snapshot later.
    await db.syncQueue.clear();
    await db.syncQueue.add({
      action: 'snapshot.restored', payload: { at: new Date().toISOString() },
      createdAt: new Date().toISOString(), attempts: 0
    });
  });
}

/**
 * Legacy Google integrations retained for migration only.
 * Never mark data synchronized unless a verifiable API request succeeds.
 * Apps Script no-cors responses cannot prove that data was stored.
 */
export async function syncBackup(): Promise<{ sent: boolean; via: string }> {
  if (!navigator.onLine) throw new Error('ইন্টারনেট সংযোগ নেই');
  const settings = await getSettings();
  const token = getGoogleAccessToken();
  if (token && settings.spreadsheetId) {
    await backupSpreadsheet(token, settings.spreadsheetId);
    await db.syncQueue.clear();
    return { sent: true, via: 'google-sheets' };
  }
  if (settings.sheetsEndpoint) {
    throw new Error('Legacy Apps Script does not confirm delivery. Export a local backup or reconnect Google Sheets.');
  }
  throw new Error('Automatic cloud backup has not been configured. Create a local encrypted backup.');
}

export async function flushSyncQueue(): Promise<void> {
  if (!navigator.onLine) return;
  if (await db.syncQueue.count()) {
    const settings = await getSettings();
    if (getGoogleAccessToken() && settings.spreadsheetId) await syncBackup();
  }
}
