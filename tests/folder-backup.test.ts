import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import { saveProduct } from '@/lib/store-service';
import { ensureDailyFolderBackup, restoreFolderBackup, writeFolderBackup } from '@/lib/folder-backup';
import type { DesktopBackupFile } from '@/lib/desktop';

const files = new Map<string, { json: string; modifiedAt: string }>();
const fakeDesktop = {
  isDesktop: true,
  backup: {
    write: async (name: string, json: string) => {
      files.set(name, { json, modifiedAt: new Date().toISOString() });
      return { path: `C:/Backups/${name}` };
    },
    list: async (): Promise<DesktopBackupFile[]> =>
      [...files].map(([name, f]) => ({ name, size: f.json.length, modifiedAt: f.modifiedAt })).sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt)),
    read: async (name: string) => files.get(name)!.json,
  },
};

beforeEach(async () => {
  files.clear();
  await Promise.all(db.tables.map((t) => t.clear()));
  (globalThis as { window?: unknown }).window = { pinstore: fakeDesktop };
});
afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('Windows folder backups', () => {
  it('writes once a day, not on every start', async () => {
    await saveProduct({ name: 'Rice', barcode: '', category: 'x', unit: 'kg', purchasePrice: 1, sellPrice: 2, stockQty: 3, minStockLevel: 1 });
    expect(await ensureDailyFolderBackup()).toBe(true);
    expect(await ensureDailyFolderBackup()).toBe(false);
    expect(files.size).toBe(1);
    const [name] = files.keys();
    expect(name).toMatch(/^pinstore-\d{4}-\d{2}-\d{2}_\d{4}\.json$/);
  });

  it('a backup file restores the shop on a fresh install', async () => {
    await saveProduct({ name: 'Oil', barcode: 'O1', category: 'x', unit: 'liter', purchasePrice: 1, sellPrice: 2, stockQty: 7, minStockLevel: 1 });
    await writeFolderBackup('manual');
    const [name] = files.keys();
    expect(name).toMatch(/-manual\.json$/);
    await Promise.all(db.tables.map((t) => t.clear()));
    await restoreFolderBackup(name);
    const oil = (await db.products.toArray())[0];
    expect(oil).toMatchObject({ name: 'Oil', stockQty: 7 });
  });

  it('does nothing in a normal browser', async () => {
    delete (globalThis as { window?: unknown }).window;
    expect(await ensureDailyFolderBackup()).toBe(false);
    expect(await writeFolderBackup()).toBeNull();
  });
});
