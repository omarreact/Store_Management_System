import { db } from '@/db/database';
import { getSettings, markDirty, reconcileStock } from '@/lib/store-service';
import type { AutoBackup } from '@/types';

/** Data tables included in every backup (JSON file, Google Sheets, automatic snapshots). */
export const BACKUP_TABLES = ['products', 'sales', 'purchases', 'parties', 'ledger', 'stockMovements', 'stockBatches', 'messageLogs'] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];

/** v1 had no stockBatches (FIFO cost layers); v2 adds them. Both can be restored. */
export const BACKUP_SCHEMA_VERSION = 2;

type Bulk = { toArray: () => Promise<unknown[]>; clear: () => Promise<void>; bulkPut: (rows: unknown[]) => Promise<unknown> };
const table = (name: BackupTable) => db[name] as unknown as Bulk;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

export type BackupFile = { schemaVersion: number; exportedAt: string; data: Record<string, unknown[]> };

export async function buildBackup(): Promise<BackupFile> {
  const data: Record<string, unknown[]> = {};
  for (const name of BACKUP_TABLES) data[name] = await table(name).toArray();
  data.settings = [await getSettings()];
  return { schemaVersion: BACKUP_SCHEMA_VERSION, exportedAt: new Date().toISOString(), data };
}

export async function exportBackup() {
  return new Blob([JSON.stringify(await buildBackup(), null, 2)], { type: 'application/json' });
}

/** Per-table row checks. A broken file must be rejected BEFORE anything is wiped. */
const ROW_RULES: Partial<Record<BackupTable, (r: Record<string, unknown>) => boolean>> = {
  products: (r) => typeof r.name === 'string' && isNum(r.stockQty),
  sales: (r) => Array.isArray(r.items) && isNum(r.total),
  purchases: (r) => Array.isArray(r.items) && isNum(r.total),
  parties: (r) => typeof r.name === 'string',
  ledger: (r) => isNum(r.partyId) && isNum(r.amount),
  stockBatches: (r) => isNum(r.productId) && isNum(r.quantity),
};

export function parseBackup(text: string): BackupFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('ব্যাকআপ ফাইলটি পড়া যায়নি (JSON নয়)');
  }
  if (!isRecord(parsed) || !isRecord(parsed.data) || ![1, 2].includes(Number(parsed.schemaVersion))) {
    throw new Error('ব্যাকআপ ফাইলটি সঠিক নয়');
  }
  const data = parsed.data as Record<string, unknown>;
  for (const name of [...BACKUP_TABLES, 'settings'] as const) {
    const rows = data[name];
    if (rows === undefined) continue;
    if (!Array.isArray(rows) || !rows.every(isRecord)) throw new Error(`ব্যাকআপের "${name}" অংশটি নষ্ট`);
    const rule = ROW_RULES[name as BackupTable];
    if (rule && !rows.every((r) => rule(r as Record<string, unknown>))) throw new Error(`ব্যাকআপের "${name}" অংশে ভুল তথ্য আছে`);
  }
  // An incomplete file would wipe the missing tables on restore: require every table the format had.
  const required = BACKUP_TABLES.filter((t) => t !== 'stockBatches' || Number(parsed.schemaVersion) >= 2);
  for (const name of required) {
    if (!Array.isArray(data[name])) throw new Error(`ব্যাকআপ ফাইলে "${name}" অংশ নেই (অসম্পূর্ণ ফাইল)`);
  }
  if (!Array.isArray(data.products) && !Array.isArray(data.sales)) throw new Error('ব্যাকআপ ফাইলে কোনো পণ্য বা বিক্রয় নেই');
  return parsed as unknown as BackupFile;
}

/**
 * Replace local data with a backup. Safety net built in:
 *  1. the file is validated first
 *  2. a snapshot of the CURRENT data is saved on this device (restorable from Settings)
 *  3. replacement is one transaction (all or nothing)
 *  4. FIFO batches are reconciled afterwards (also fixes v1 files that carry no batches)
 *  5. the data is marked changed, so automatic cloud backup uploads the restored state
 */
export async function importBackupText(text: string) {
  const backup = parseBackup(text);
  await createAutoBackup('pre-restore');
  await replaceAllData(backup.data);
}

export async function importBackup(file: File) {
  await importBackupText(await file.text());
}

/** Shared by JSON restore, auto-snapshot restore and Google Sheets restore. */
export async function replaceAllData(data: Record<string, unknown[]>) {
  await db.transaction('rw', [...BACKUP_TABLES.map((t) => db[t]), db.settings, db.syncQueue] as never, async () => {
    for (const name of BACKUP_TABLES) {
      const rows = data[name];
      // A table missing from the file (e.g. stockBatches in a v1 backup) is emptied: it is rebuilt by reconcileStock.
      await table(name).clear();
      if (Array.isArray(rows) && rows.length) await table(name).bulkPut(rows);
    }
    if (Array.isArray(data.settings) && data.settings.length) {
      await db.settings.clear();
      await db.settings.bulkPut(data.settings as never[]);
    }
    // The data just changed wholesale: the cloud copy is now out of date, so the next automatic
    // backup must upload it even if nothing was pending before the restore.
    await markDirty('restore');
  });
  await reconcileStock();
}

/* ------------------------------------------------------------------ */
/* Automatic on-device snapshots                                       */
/* ------------------------------------------------------------------ */

const KEEP: Record<AutoBackup['reason'], number> = { daily: 7, 'pre-restore': 5, manual: 5 };
const DAILY_AFTER_MS = 20 * 60 * 60 * 1000;

async function hasAnyData() {
  // Any backed-up table counts: purchase history alone is still worth a safety copy.
  for (const t of BACKUP_TABLES) if ((await (db[t] as unknown as { count: () => Promise<number> }).count()) > 0) return true;
  return false;
}

export async function createAutoBackup(reason: AutoBackup['reason']): Promise<number | undefined> {
  if (!(await hasAnyData())) return undefined;
  const json = JSON.stringify(await buildBackup());
  const id = (await db.autoBackups.add({ createdAt: new Date().toISOString(), reason, bytes: json.length, json })) as number;
  // Prune per reason so frequent daily snapshots never push out a pre-restore safety copy.
  const same = await db.autoBackups.where('createdAt').above('').filter((b) => b.reason === reason).toArray();
  const stale = same.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(KEEP[reason]);
  if (stale.length) await db.autoBackups.bulkDelete(stale.map((b) => b.id!));
  return id;
}

/** At most one 'daily' snapshot per ~day. Cheap to call on every app start. */
export async function ensureDailyAutoBackup(): Promise<boolean> {
  const last = await db.autoBackups.orderBy('createdAt').filter((b) => b.reason === 'daily').last();
  if (last && Date.now() - new Date(last.createdAt).getTime() < DAILY_AFTER_MS) return false;
  return (await createAutoBackup('daily')) !== undefined;
}

export async function listAutoBackups(): Promise<Omit<AutoBackup, 'json'>[]> {
  const all = await db.autoBackups.orderBy('createdAt').reverse().toArray();
  return all.map(({ json: _json, ...meta }) => meta);
}

export async function restoreAutoBackup(id: number) {
  const snap = await db.autoBackups.get(id);
  if (!snap) throw new Error('স্ন্যাপশট পাওয়া যায়নি');
  await importBackupText(snap.json);
}

export async function autoBackupBlob(id: number) {
  const snap = await db.autoBackups.get(id);
  if (!snap) throw new Error('স্ন্যাপশট পাওয়া যায়নি');
  return new Blob([snap.json], { type: 'application/json' });
}
