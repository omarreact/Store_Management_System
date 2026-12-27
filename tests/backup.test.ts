import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import {
  buildBackup,
  createAutoBackup,
  ensureDailyAutoBackup,
  importBackupText,
  listAutoBackups,
  parseBackup,
  restoreAutoBackup,
} from '@/lib/backup';
import { completePurchase, completeSale, saveParty, saveProduct } from '@/lib/store-service';

const base = { name: 'Rice', barcode: '', category: 'x', unit: 'kg' as const, purchasePrice: 10, sellPrice: 15, stockQty: 0, minStockLevel: 1 };

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

async function seed() {
  const pid = await saveProduct({ ...base, stockQty: 10 });
  const sid = await saveParty({ name: 'Sup', phone: '', type: 'supplier', openingBalance: 0 });
  await completePurchase({ supplierId: sid, items: [{ productId: pid, name: 'Rice', quantity: 5, unitCost: 20 }], paid: 100 });
  await completeSale({ items: [{ productId: pid, name: 'Rice', quantity: 12, unitPrice: 30, purchasePrice: 0, lineDiscount: 0 }], discount: 0, paid: 360, paymentMethod: 'cash' });
  return pid;
}
const batches = async () => (await db.stockBatches.toArray()).map((b) => [b.quantity, b.unitCost]);

describe('backup file validation', () => {
  it.each([
    ['not json', '{oops'],
    ['wrong shape', JSON.stringify({ hello: 1 })],
    ['future version', JSON.stringify({ schemaVersion: 99, data: { products: [] } })],
    ['table not an array', JSON.stringify({ schemaVersion: 2, data: { products: {} } })],
    ['bad product row', JSON.stringify({ schemaVersion: 2, data: { products: [{ name: 5 }] } })],
    ['no records at all', JSON.stringify({ schemaVersion: 2, data: { settings: [] } })],
  ])('rejects %s', (_label, text) => {
    expect(() => parseBackup(text)).toThrow();
  });

  it('a rejected file changes nothing and makes no snapshot', async () => {
    await seed();
    const before = JSON.stringify((await buildBackup()).data);
    await expect(importBackupText('{"schemaVersion":2,"data":{"products":[{"name":1}]}}')).rejects.toThrow();
    expect(JSON.stringify((await buildBackup()).data)).toBe(before);
    expect(await db.autoBackups.count()).toBe(0);
  });
});

describe('backup round trip', () => {
  it('restores everything including FIFO cost layers (they used to be lost)', async () => {
    const pid = await seed();
    const text = JSON.stringify(await buildBackup());
    const costLayers = await batches();
    expect(costLayers.length).toBeGreaterThan(0);

    await Promise.all(db.tables.map((t) => t.clear()));
    await importBackupText(text);

    expect(await db.products.count()).toBe(1);
    expect(await db.sales.count()).toBe(1);
    expect(await batches()).toEqual(costLayers);
    const stock = (await db.products.get(pid))!.stockQty;
    expect(stock).toBe(3);
  });

  it('restoring over existing data replaces stale batches instead of mixing them', async () => {
    await seed();
    const text = JSON.stringify(await buildBackup());
    // data drifts after the backup was taken
    const pid = (await db.products.toArray())[0].id!;
    await completeSale({ items: [{ productId: pid, name: 'Rice', quantity: 2, unitPrice: 30, purchasePrice: 0, lineDiscount: 0 }], discount: 0, paid: 60, paymentMethod: 'cash' });
    await importBackupText(text);
    expect((await db.products.get(pid))!.stockQty).toBe(3);
    expect((await db.stockBatches.toArray()).reduce((n, b) => n + b.quantity, 0)).toBe(3);
  });

  it('an old v1 file (no batches) restores and the batches are rebuilt automatically', async () => {
    const pid = await seed();
    const v1 = await buildBackup();
    delete v1.data.stockBatches;
    v1.schemaVersion = 1;
    await Promise.all(db.tables.map((t) => t.clear()));
    await importBackupText(JSON.stringify(v1));
    expect((await db.stockBatches.where('productId').equals(pid).toArray()).reduce((n, b) => n + b.quantity, 0)).toBe(3);
    // and the product is sellable through FIFO
    await completeSale({ items: [{ productId: pid, name: 'Rice', quantity: 3, unitPrice: 30, purchasePrice: 0, lineDiscount: 0 }], discount: 0, paid: 90, paymentMethod: 'cash' });
    expect((await db.products.get(pid))!.stockQty).toBe(0);
  });
});

describe('automatic snapshots', () => {
  it('restoring first saves a pre-restore copy, so a wrong file is recoverable', async () => {
    await seed();
    const goodText = JSON.stringify(await buildBackup());
    await db.products.clear(); // user "loses" their data...
    await db.products.add({ ...base, name: 'Other', stockQty: 1, createdAt: 't', updatedAt: 't' });
    const otherOnly = await buildBackup();
    await importBackupText(goodText);
    const snaps = await listAutoBackups();
    expect(snaps.some((s) => s.reason === 'pre-restore')).toBe(true);
    // the pre-restore snapshot contains the data that was replaced
    const id = snaps.find((s) => s.reason === 'pre-restore')!.id!;
    await restoreAutoBackup(id);
    expect((await db.products.toArray()).map((p) => p.name)).toEqual(otherOnly.data.products.map((p) => (p as { name: string }).name));
  });

  it('makes one daily snapshot, keeps the last 7, and never snapshots an empty database', async () => {
    expect(await ensureDailyAutoBackup()).toBe(false);
    await seed();
    expect(await ensureDailyAutoBackup()).toBe(true);
    expect(await ensureDailyAutoBackup()).toBe(false); // already have today's

    for (let i = 0; i < 10; i++) await createAutoBackup('daily');
    expect((await db.autoBackups.toArray()).filter((s) => s.reason === 'daily')).toHaveLength(7);
    for (let i = 0; i < 8; i++) await createAutoBackup('pre-restore');
    const all = await db.autoBackups.toArray();
    expect(all.filter((s) => s.reason === 'pre-restore')).toHaveLength(5);
    expect(all.filter((s) => s.reason === 'daily')).toHaveLength(7); // dailies are not pushed out by the others
  });
});

describe('review fixes', () => {
  it('rejects a backup that is missing required tables', async () => {
    const { parseBackup } = await import('@/lib/backup');
    const partial = JSON.stringify({ schemaVersion: 2, exportedAt: 'x', data: { products: [] } });
    expect(() => parseBackup(partial)).toThrow();
  });
});

describe('restore marks data for cloud backup (review fix)', () => {
  it('a restore leaves one pending sync row even if the queue was empty before', async () => {
    await seed();
    const text = JSON.stringify(await buildBackup());
    await db.syncQueue.clear();
    await importBackupText(text);
    const q = await db.syncQueue.toArray();
    expect(q).toHaveLength(1);
    expect(q[0].action).toBe('restore');
  });

  it('a rejected backup does not mark anything', async () => {
    await db.syncQueue.clear();
    await expect(importBackupText('{"schemaVersion":2,"data":{"products":[{"name":1}]}}')).rejects.toThrow();
    expect(await db.syncQueue.count()).toBe(0);
  });
});
