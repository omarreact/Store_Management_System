import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import { createAutoBackup } from '@/lib/backup';
import { restockSuggestions } from '@/lib/insights';
import { round2 } from '@/lib/money';
import { adjustStock, reconcileStock, saveProduct } from '@/lib/store-service';
import type { Product, Sale } from '@/types';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

const base = { name: 'Rice', barcode: '', category: 'x', unit: 'kg' as const, purchasePrice: 10, sellPrice: 15, stockQty: 0, minStockLevel: 1 };
const batchSum = async (pid: number) => (await db.stockBatches.where('productId').equals(pid).toArray()).reduce((n, b) => n + b.quantity, 0);

describe('review fixes', () => {
  it('round2 rounds half-paisa values up', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(2.675)).toBe(2.68);
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(10)).toBe(10);
  });

  it('takes a snapshot when only purchase history is left', async () => {
    await db.purchases.add({ supplierId: undefined, items: [], subtotal: 0, discount: 0, total: 100, paid: 100, due: 0, createdAt: new Date().toISOString() } as never);
    expect(await createAutoBackup('daily')).toBeTypeOf('number');
  });

  it('a stock increase also covers older stock that had no batch behind it', async () => {
    const pid = await saveProduct({ ...base, stockQty: 10 });
    // Simulate the old product editor: stock raised without a batch.
    await db.products.update(pid, { stockQty: 15 });
    await adjustStock(pid, 5, 'test');
    expect((await db.products.get(pid))!.stockQty).toBe(20);
    expect(await batchSum(pid)).toBe(20);
  });

  it('reconcile does not throw on batches without receivedAt', async () => {
    const pid = await saveProduct({ ...base, stockQty: 4 });
    await db.stockBatches.add({ productId: pid, quantity: 1, unitCost: 1 } as never);
    await db.stockBatches.add({ productId: pid, quantity: 1, unitCost: 1 } as never);
    await expect(reconcileStock()).resolves.not.toThrow();
    expect(await batchSum(pid)).toBe(4);
  });

  it('a new product is judged on the days it has existed, not a full 30', () => {
    const now = new Date('2026-12-20T12:00:00Z');
    const p: Product = { id: 1, name: 'new', barcode: '', category: '', unit: 'pcs', purchasePrice: 1, sellPrice: 2, stockQty: 5, minStockLevel: 2, createdAt: new Date(now.getTime() - 3 * 86400000).toISOString(), updatedAt: 't' };
    const sale: Sale = { receiptNo: 'x', items: [{ productId: 1, name: 'new', quantity: 15, unitPrice: 2, purchasePrice: 1, lineDiscount: 0 }], subtotal: 0, discount: 0, total: 0, paid: 0, due: 0, paymentMethod: 'cash', createdAt: new Date(now.getTime() - 86400000).toISOString() };
    const [r] = restockSuggestions([p], [sale], { now });
    expect(r?.perDay).toBe(5); // 15 sold over 3 days, not 15/30
    expect(r?.daysLeft).toBe(1);
  });
});
