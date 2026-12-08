import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import { completePurchase, completeSale, returnSale, saveProduct } from '@/lib/store-service';
import { partyBalance } from '@/components/modules/shared';

const base = { name: 'Rice', barcode: '', category: 'x', unit: 'pcs' as const, purchasePrice: 10, sellPrice: 15, stockQty: 0, minStockLevel: 1 };

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

async function batchQty(productId: number) {
  const b = await db.stockBatches.where('productId').equals(productId).toArray();
  return b.reduce((n, x) => n + x.quantity, 0);
}

describe('barcode uniqueness', () => {
  it('rejects duplicate barcodes (trim + case-insensitive) on create', async () => {
    await saveProduct({ ...base, barcode: 'AB-1' });
    await expect(saveProduct({ ...base, name: 'Dal', barcode: '  ab-1 ' })).rejects.toThrow('ইতিমধ্যে');
    expect(await db.products.count()).toBe(1);
  });

  it('stores the trimmed barcode and allows empty barcodes to repeat', async () => {
    const id = await saveProduct({ ...base, barcode: '  123 ' });
    expect((await db.products.get(id))!.barcode).toBe('123');
    await saveProduct({ ...base, name: 'A' });
    await saveProduct({ ...base, name: 'B' });
    expect(await db.products.count()).toBe(3);
  });

  it('rejects changing a barcode to one used by another product, but allows re-saving itself', async () => {
    await saveProduct({ ...base, barcode: '111' });
    const b = await saveProduct({ ...base, name: 'B', barcode: '222' });
    await expect(saveProduct({ ...base, name: 'B', barcode: '111' }, b)).rejects.toThrow();
    await saveProduct({ ...base, name: 'B2', barcode: '222' }, b);
    expect((await db.products.get(b))!.name).toBe('B2');
  });

  it('does not block editing a product that already has a legacy duplicate barcode', async () => {
    const a = (await db.products.add({ ...base, barcode: '999', createdAt: 't', updatedAt: 't' })) as number;
    await db.products.add({ ...base, name: 'Other', barcode: '999', createdAt: 't', updatedAt: 't' });
    await saveProduct({ ...base, name: 'Renamed', barcode: '999' }, a);
    expect((await db.products.get(a))!.name).toBe('Renamed');
  });
});

describe('returnSale', () => {
  async function setup() {
    const pid = await saveProduct({ ...base, stockQty: 10, barcode: 'P1' });
    const cid = (await db.parties.add({ name: 'C', phone: '', type: 'customer', openingBalance: 0, createdAt: 't' })) as number;
    return { pid, cid };
  }

  it('restores stock + FIFO batches, reverses due and marks the sale returned', async () => {
    const { pid, cid } = await setup();
    const sale = await completeSale({
      customerId: cid,
      items: [{ productId: pid, name: 'Rice', quantity: 4, unitPrice: 15, purchasePrice: 10, lineDiscount: 0 }],
      discount: 0, paid: 20, paymentMethod: 'cash',
    });
    expect(sale.due).toBe(40);
    expect(partyBalance(await db.ledger.toArray(), cid, 'receivable')).toBe(40);
    expect((await db.products.get(pid))!.stockQty).toBe(6);
    expect(await batchQty(pid)).toBe(6);

    const res = await returnSale(sale.id as number);
    expect(res.refundPaid).toBe(20);
    expect((await db.products.get(pid))!.stockQty).toBe(10);
    expect(await batchQty(pid)).toBe(10);
    expect(partyBalance(await db.ledger.toArray(), cid, 'receivable')).toBe(0);
    expect((await db.sales.get(sale.id as number))!.returnedAt).toBeTruthy();

    // stock is sellable again through FIFO (would throw if batches were out of sync)
    await completeSale({ items: [{ productId: pid, name: 'Rice', quantity: 10, unitPrice: 15, purchasePrice: 10, lineDiscount: 0 }], discount: 0, paid: 150, paymentMethod: 'cash' });
    expect((await db.products.get(pid))!.stockQty).toBe(0);
  });

  it('restores batches at the original cost', async () => {
    const pid = await saveProduct({ ...base, stockQty: 2, purchasePrice: 10 });
    await completePurchase({ items: [{ productId: pid, name: 'Rice', quantity: 5, unitCost: 20 }], paid: 100 });
    const sale = await completeSale({ items: [{ productId: pid, name: 'Rice', quantity: 4, unitPrice: 30, purchasePrice: 0, lineDiscount: 0 }], discount: 0, paid: 120, paymentMethod: 'cash' });
    // FIFO cost: 2 @10 + 2 @20 = 60 -> avg 15
    expect((await db.sales.get(sale.id as number))!.items[0].purchasePrice).toBe(15);
    await returnSale(sale.id as number);
    const batches = await db.stockBatches.where('productId').equals(pid).toArray();
    expect(batches.some((b) => b.quantity === 4 && b.unitCost === 15)).toBe(true);
    expect(await batchQty(pid)).toBe(7);
  });

  it('prevents a second return, including concurrent ones', async () => {
    const { pid } = await setup();
    const sale = await completeSale({ items: [{ productId: pid, name: 'Rice', quantity: 3, unitPrice: 15, purchasePrice: 10, lineDiscount: 0 }], discount: 0, paid: 45, paymentMethod: 'cash' });
    const results = await Promise.allSettled([returnSale(sale.id as number), returnSale(sale.id as number)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((await db.products.get(pid))!.stockQty).toBe(10);
    await expect(returnSale(sale.id as number)).rejects.toThrow('আগেই ফেরত');
  });

  it('keeps stock/batches in sync for legacy products that had no batches', async () => {
    const pid = (await db.products.add({ ...base, stockQty: 5, barcode: '', createdAt: 't', updatedAt: 't' })) as number;
    const sale = await completeSale({ items: [{ productId: pid, name: 'Rice', quantity: 2, unitPrice: 15, purchasePrice: 10, lineDiscount: 0 }], discount: 0, paid: 30, paymentMethod: 'cash' });
    await returnSale(sale.id as number);
    expect((await db.products.get(pid))!.stockQty).toBe(5);
    expect(await batchQty(pid)).toBe(5);
  });

  it('throws for unknown sales', async () => {
    await expect(returnSale(12345)).rejects.toThrow('পাওয়া যায়নি');
  });
});

describe('completeSale due rule', () => {
  it('requires a customer when any balance is left unpaid', async () => {
    const pid = await saveProduct({ ...base, stockQty: 5 });
    const line = { productId: pid, name: 'Rice', quantity: 1, unitPrice: 15, purchasePrice: 10, lineDiscount: 0 };
    await expect(completeSale({ items: [line], discount: 0, paid: 0, paymentMethod: 'due' })).rejects.toThrow('গ্রাহক');
    await expect(completeSale({ items: [line], discount: 0, paid: 5, paymentMethod: 'cash' })).rejects.toThrow('গ্রাহক');
    expect((await db.products.get(pid))!.stockQty).toBe(5);
    expect(await db.sales.count()).toBe(0);
  });
});
