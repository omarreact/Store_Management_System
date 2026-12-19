import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import {
  adjustStock,
  completePurchase,
  completeSale,
  deleteProduct,
  reconcileStock,
  recordPayment,
  saveParty,
  saveProduct,
} from '@/lib/store-service';

const base = { name: 'Rice', barcode: '', category: 'x', unit: 'kg' as const, purchasePrice: 10, sellPrice: 15, stockQty: 0, minStockLevel: 1 };
const line = (productId: number, quantity: number, unitPrice = 15) => ({ productId, name: 'Rice', quantity, unitPrice, purchasePrice: 0, lineDiscount: 0 });

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

const batchSum = async (pid: number) => (await db.stockBatches.where('productId').equals(pid).toArray()).reduce((n, b) => n + b.quantity, 0);

describe('sync queue', () => {
  it('stays a single coalesced row however many changes happen (it used to grow forever)', async () => {
    const pid = await saveProduct({ ...base, stockQty: 50 });
    for (let i = 0; i < 5; i++) await completeSale({ items: [line(pid, 1)], discount: 0, paid: 15, paymentMethod: 'cash' });
    await adjustStock(pid, 3, 'x');
    expect(await db.syncQueue.count()).toBe(1);
  });
});

describe('receipt numbers', () => {
  it('are unique and sequential within a day, even for concurrent sales', async () => {
    const pid = await saveProduct({ ...base, stockQty: 100 });
    const results = await Promise.all(
      Array.from({ length: 8 }, () => completeSale({ items: [line(pid, 1)], discount: 0, paid: 15, paymentMethod: 'cash' }))
    );
    const numbers = results.map((r) => r.receiptNo);
    expect(new Set(numbers).size).toBe(8);
    expect(numbers.every((n) => /^S-\d{6}-\d{4}$/.test(n))).toBe(true);
    expect([...numbers].sort()[0]).toMatch(/-0001$/);
  });
});

describe('money precision', () => {
  it('does not leave floating point dust in totals or stock', async () => {
    const pid = await saveProduct({ ...base, stockQty: 1 });
    const sale = await completeSale({ items: [line(pid, 0.1, 0.3), line(pid, 0.2, 0.3)], discount: 0, paid: 0.09, paymentMethod: 'cash' }).catch((e) => e);
    // 0.1*0.3 + 0.2*0.3 = 0.09 exactly (not 0.09000000000000001); no customer so the unpaid rest must be rejected, paid==total is fine
    expect(sale).not.toBeInstanceOf(Error);
    expect((sale as { total: number }).total).toBe(0.09);
    expect((sale as { due: number }).due).toBe(0);
    expect((await db.products.get(pid))!.stockQty).toBe(0.7);
  });
});

describe('purchases', () => {
  it('refuses an unpaid balance without a supplier (the payable would be lost) and changes nothing', async () => {
    const pid = await saveProduct({ ...base, stockQty: 1 });
    await expect(completePurchase({ items: [{ productId: pid, name: 'Rice', quantity: 5, unitCost: 10 }], paid: 20 })).rejects.toThrow('সরবরাহকারী');
    expect((await db.products.get(pid))!.stockQty).toBe(1);
    expect(await db.purchases.count()).toBe(0);
  });

  it('links each new FIFO batch to its purchase and records the payable', async () => {
    const pid = await saveProduct({ ...base, stockQty: 0 });
    const sid = await saveParty({ name: 'Supplier', phone: '', type: 'supplier', openingBalance: 0 });
    const purchaseId = await completePurchase({ supplierId: sid, items: [{ productId: pid, name: 'Rice', quantity: 5, unitCost: 10 }], paid: 20 });
    const batches = await db.stockBatches.where('productId').equals(pid).toArray();
    expect(batches).toHaveLength(1);
    expect(batches[0].purchaseId).toBe(purchaseId);
    expect((await db.ledger.toArray()).find((e) => e.kind === 'purchase_due')!.amount).toBe(30);
  });
});

describe('stock edits keep batches and history in step', () => {
  it('editing the stock number in the product form goes through batches + a movement', async () => {
    const pid = await saveProduct({ ...base, stockQty: 10 });
    await saveProduct({ ...base, stockQty: 15 }, pid);
    expect((await db.products.get(pid))!.stockQty).toBe(15);
    expect(await batchSum(pid)).toBe(15);
    expect((await db.stockMovements.toArray()).some((m) => m.type === 'adjustment' && m.quantity === 5)).toBe(true);

    await saveProduct({ ...base, stockQty: 4 }, pid);
    expect(await batchSum(pid)).toBe(4);
  });

  it('rejects a negative result without changing anything', async () => {
    const pid = await saveProduct({ ...base, stockQty: 2 });
    await expect(adjustStock(pid, -5, 'x')).rejects.toThrow('ঋণাত্মক');
    expect((await db.products.get(pid))!.stockQty).toBe(2);
    expect(await batchSum(pid)).toBe(2);
  });

  it('keepStock (bulk update) never touches stock', async () => {
    const pid = await saveProduct({ ...base, stockQty: 10 });
    await saveProduct({ ...base, sellPrice: 99, stockQty: 1234 }, pid, { keepStock: true });
    const p = (await db.products.get(pid))!;
    expect(p.sellPrice).toBe(99);
    expect(p.stockQty).toBe(10);
  });

  it('concurrent adjustment and sale cannot oversell', async () => {
    const pid = await saveProduct({ ...base, stockQty: 5 });
    const res = await Promise.allSettled([
      adjustStock(pid, -5, 'a'),
      completeSale({ items: [line(pid, 5)], discount: 0, paid: 75, paymentMethod: 'cash' }),
    ]);
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await db.products.get(pid))!.stockQty).toBe(0);
    expect(await batchSum(pid)).toBe(0);
  });
});

describe('deletes and payments', () => {
  it('deleteProduct removes its batches', async () => {
    const pid = await saveProduct({ ...base, stockQty: 3 });
    await deleteProduct(pid);
    expect(await db.stockBatches.count()).toBe(0);
  });

  it('recordPayment rejects unknown parties and bad amounts', async () => {
    await expect(recordPayment(999, 10, 'receivable')).rejects.toThrow();
    const cid = await saveParty({ name: 'C', phone: '', type: 'customer', openingBalance: 0 });
    await expect(recordPayment(cid, 0, 'receivable')).rejects.toThrow();
    await expect(recordPayment(cid, Number.NaN, 'receivable')).rejects.toThrow();
    await recordPayment(cid, 10.005, 'receivable');
    expect((await db.ledger.toArray())[0].amount).toBe(10.01);
  });

  it('saveParty needs a name', async () => {
    await expect(saveParty({ name: '  ', phone: '', type: 'customer', openingBalance: 0 })).rejects.toThrow();
  });
});

describe('reconcileStock (self-healing)', () => {
  it('adds a batch when stock has none, trims batches that exceed stock, and drops orphans', async () => {
    const a = (await db.products.add({ ...base, name: 'A', stockQty: 5, createdAt: '2020-01-01T00:00:00.000Z', updatedAt: 't' })) as number;
    const b = (await db.products.add({ ...base, name: 'B', stockQty: 3, createdAt: 't', updatedAt: 't' })) as number;
    await db.stockBatches.bulkAdd([
      { productId: b, quantity: 2, unitCost: 1, receivedAt: '2020-01-01T00:00:00.000Z' },
      { productId: b, quantity: 4, unitCost: 2, receivedAt: '2021-01-01T00:00:00.000Z' },
      { productId: 777, quantity: 9, unitCost: 1, receivedAt: 't' },
    ]);
    expect(await reconcileStock()).toBe(2);
    expect(await batchSum(a)).toBe(5);
    expect(await batchSum(b)).toBe(3); // oldest 2 kept, newest trimmed 4 -> 1
    expect(await db.stockBatches.where('productId').equals(777).count()).toBe(0);
    expect(await reconcileStock()).toBe(0); // idempotent
  });
});
