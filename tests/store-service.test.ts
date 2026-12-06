import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import { adjustStock, completePurchase, completeSale, deleteProduct, recordPayment, saveParty, saveProduct } from '@/lib/store-service';

const base = { barcode: '', category: 'x', unit: 'pcs' as const, purchasePrice: 5, sellPrice: 10, stockQty: 100, minStockLevel: 1 };
async function product(name = 'Rice') { return (await saveProduct({ name, ...base }))!; }
const line = (productId: number, quantity = 1) => ({ productId, name: 'Rice', quantity, unitPrice: 10, purchasePrice: 5, lineDiscount: 0 });

beforeEach(async () => { await Promise.all(db.tables.map(t => t.clear())); });

describe('completeSale', () => {
  it('rejects a due amount without a customer, leaving stock untouched', async () => {
    const id = await product();
    await expect(completeSale({ items: [line(id, 2)], discount: 0, paid: 5, paymentMethod: 'cash' })).rejects.toThrow();
    expect((await db.products.get(id))!.stockQty).toBe(100);
    expect(await db.sales.count()).toBe(0);
  });
  it('records the due in the ledger when a customer is chosen', async () => {
    const id = await product();
    const cust = (await saveParty({ name: 'A', phone: '', type: 'customer', openingBalance: 0 }))!;
    await completeSale({ customerId: cust, items: [line(id, 2)], discount: 0, paid: 5, paymentMethod: 'cash' });
    expect((await db.ledger.toArray()).filter(e => e.kind === 'sale_due')[0].amount).toBe(15);
  });
  it('gives every receipt a unique number, even in the same millisecond', async () => {
    const id = await product();
    const results = await Promise.all(Array.from({ length: 10 }, () => completeSale({ items: [line(id)], discount: 0, paid: 10, paymentMethod: 'cash' })));
    expect(new Set(results.map(r => r.receiptNo)).size).toBe(10);
    const stored = await db.sales.toArray();
    expect(new Set(stored.map(s => s.receiptNo)).size).toBe(10);
  });
});

describe('recordPayment', () => {
  it('rejects a payment larger than the balance owed', async () => {
    const id = await product();
    const cust = (await saveParty({ name: 'A', phone: '', type: 'customer', openingBalance: 0 }))!;
    await completeSale({ customerId: cust, items: [line(id, 2)], discount: 0, paid: 10, paymentMethod: 'cash' });
    await expect(recordPayment(cust, 11, 'receivable')).rejects.toThrow();
    await recordPayment(cust, 10, 'receivable');
    await expect(recordPayment(cust, 1, 'receivable')).rejects.toThrow();
  });
});

describe('deleteProduct', () => {
  it('refuses when a past sale or purchase references the product', async () => {
    const sold = await product('Sold'); const bought = await product('Bought'); const free = await product('Free');
    await completeSale({ items: [line(sold)], discount: 0, paid: 10, paymentMethod: 'cash' });
    await completePurchase({ items: [{ productId: bought, name: 'Bought', quantity: 1, unitCost: 5 }], paid: 5 });
    await expect(deleteProduct(sold)).rejects.toThrow();
    await expect(deleteProduct(bought)).rejects.toThrow();
    await deleteProduct(free);
    expect(await db.products.get(free)).toBeUndefined();
  });
});

describe('sync queue', () => {
  it('holds at most one pending job however many actions run', async () => {
    const id = await product();
    for (let i = 0; i < 5; i++) await adjustStock(id, 1, 'n');
    expect(await db.syncQueue.count()).toBe(1);
  });
});
