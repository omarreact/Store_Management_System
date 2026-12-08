import { db } from '@/db/database';
import type { LedgerEntry, Party, Product, PurchaseLine, SaleLine, ShopSettings, StockBatch } from '@/types';

const now = () => new Date().toISOString();

async function queue(action: string, payload: unknown) {
  await db.syncQueue.add({ action, payload, createdAt: now(), attempts: 0 });
}

async function ensureInitialBatch(product: Product) {
  if (!product.id || product.stockQty <= 0) return;
  const existing = await db.stockBatches.where('productId').equals(product.id).count();
  if (existing === 0) {
    await db.stockBatches.add({
      productId: product.id,
      quantity: product.stockQty,
      unitCost: product.purchasePrice || 0,
      receivedAt: product.createdAt || now(),
      note: 'Initial stock (pre-FIFO)',
    });
  }
}

async function consumeFIFO(productId: number, qtyNeeded: number): Promise<number> {
  const batches = await db.stockBatches.where('productId').equals(productId).sortBy('receivedAt');
  let remaining = qtyNeeded;
  let totalCost = 0;

  for (const batch of batches) {
    if (remaining <= 0) break;
    if (batch.quantity <= 0) continue;
    const take = Math.min(batch.quantity, remaining);
    totalCost += take * batch.unitCost;
    remaining -= take;
    if (take >= batch.quantity) {
      await db.stockBatches.delete(batch.id!);
    } else {
      await db.stockBatches.update(batch.id!, { quantity: batch.quantity - take });
    }
  }

  if (remaining > 0.001) throw new Error('FIFO: পর্যাপ্ত ব্যাচ নেই');
  return totalCost;
}

export async function saveProduct(input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>, id?: number) {
  const timestamp = now();

  // Barcode uniqueness
  if (input.barcode?.trim()) {
    const existing = await db.products.where('barcode').equals(input.barcode.trim()).toArray();
    const conflict = existing.find((p) => p.id !== id);
    if (conflict) {
      throw new Error(`বারকোড "${input.barcode}" ইতিমধ্যে অন্য পণ্যে ব্যবহার হচ্ছে (${conflict.name})`);
    }
  }

  if (id) {
    await db.products.update(id, { ...input, updatedAt: timestamp });
    await queue('product.upsert', { ...input, id, updatedAt: timestamp });
    return id;
  }

  const newId = await db.products.add({ ...input, createdAt: timestamp, updatedAt: timestamp });

  if (input.stockQty > 0) {
    await db.stockBatches.add({
      productId: newId as number,
      quantity: input.stockQty,
      unitCost: input.purchasePrice || 0,
      receivedAt: timestamp,
      note: 'Opening stock',
    });
  }

  await queue('product.upsert', { ...input, id: newId });
  return newId;
}

export async function deleteProduct(id: number) {
  await db.products.delete(id);
  await db.stockBatches.where('productId').equals(id).delete();
  await queue('product.delete', { id });
}

export async function saveParty(input: Omit<Party, 'id' | 'createdAt'>, id?: number) {
  const timestamp = now();
  if (id) {
    await db.parties.update(id, input);
    const party = await db.parties.get(id);
    if (party) await queue('party.upsert', party);
    return id;
  }
  const newId = await db.parties.add({ ...input, createdAt: timestamp });
  if (input.openingBalance) {
    await db.ledger.add({
      partyId: newId!,
      kind: 'opening_balance',
      amount: input.openingBalance,
      direction: input.type === 'supplier' ? 'payable' : 'receivable',
      note: 'প্রারম্ভিক ব্যালেন্স',
      createdAt: timestamp,
    });
  }
  const party = await db.parties.get(newId);
  if (party) await queue('party.upsert', party);
  return newId;
}

export async function completeSale(input: {
  customerId?: number;
  items: SaleLine[];
  discount: number;
  paid: number;
  paymentMethod: 'cash' | 'bkash' | 'nagad' | 'due';
}) {
  if (!input.items?.length) throw new Error('কার্ট খালি');
  if (input.discount < 0) throw new Error('ছাড় নেগেটিভ হতে পারে না');
  if (input.paid < 0) throw new Error('পরিশোধিত টাকা নেগেটিভ হতে পারে না');
  if (input.paymentMethod === 'due' && !input.customerId) {
    throw new Error('বাকি বিক্রয়ের জন্য গ্রাহক সিলেক্ট করুন');
  }

  const timestamp = now();

  return db.transaction('rw', db.products, db.sales, db.ledger, db.stockMovements, db.stockBatches, db.syncQueue, async () => {
    const processedItems: SaleLine[] = [];
    let subtotal = 0;

    for (const item of input.items) {
      if (item.quantity <= 0) throw new Error(`${item.name}: পরিমাণ 0-এর বেশি হতে পারে না`);
      if (item.unitPrice < 0) throw new Error(`${item.name}: মূল্য নেগেটিভ হতে পারে না`);

      const product = await db.products.get(item.productId);
      if (!product || product.stockQty < item.quantity) {
        throw new Error(`${item.name || product?.name || 'Product'}: পর্যাপ্ত স্টক নেই`);
      }

      await ensureInitialBatch(product);
      const cogs = await consumeFIFO(item.productId, item.quantity);
      const avgCost = item.quantity > 0 ? cogs / item.quantity : 0;

      await db.products.update(item.productId, {
        stockQty: product.stockQty - item.quantity,
        updatedAt: timestamp,
      });

      await db.stockMovements.add({
        productId: item.productId,
        quantity: -item.quantity,
        type: 'sale',
        note: 'FIFO বিক্রয়',
        createdAt: timestamp,
      });

      processedItems.push({
        ...item,
        purchasePrice: Math.round(avgCost * 100) / 100,
        lineDiscount: item.lineDiscount || 0,
      });
      subtotal += item.quantity * item.unitPrice - (item.lineDiscount || 0);
    }

    const total = Math.max(0, subtotal - input.discount);
    const paid = Math.min(total, Math.max(0, input.paid));
    const due = total - paid;
    const receiptNo = `S-${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`;

    const id = await db.sales.add({
      ...input,
      items: processedItems,
      receiptNo,
      subtotal,
      discount: input.discount,
      total,
      paid,
      due,
      createdAt: timestamp,
    });

    if (due > 0 && input.customerId) {
      await db.ledger.add({
        partyId: input.customerId,
        kind: 'sale_due',
        amount: due,
        direction: 'receivable',
        note: `বাকি বিক্রয় ${receiptNo}`,
        referenceId: id,
        createdAt: timestamp,
      });
    }

    await queue('sale.create', { id, receiptNo, items: processedItems, subtotal, discount: input.discount, total, paid, due, paymentMethod: input.paymentMethod, createdAt: timestamp });
    return { id, receiptNo, total, due };
  });
}

/**
 * Full return of a sale (FIFO-aware).
 * Restores quantity by creating a new return batch at the original COGS.
 */
export async function returnSale(saleId: number, reason = 'বিক্রয় ফেরত') {
  const sale = await db.sales.get(saleId);
  if (!sale) throw new Error('বিক্রয় পাওয়া যায়নি');

  const timestamp = now();

  return db.transaction('rw', db.products, db.sales, db.ledger, db.stockMovements, db.stockBatches, db.syncQueue, async () => {
    for (const item of sale.items) {
      const product = await db.products.get(item.productId);
      if (!product) continue;

      // Restore as a new batch at the original FIFO cost
      await db.stockBatches.add({
        productId: item.productId,
        quantity: item.quantity,
        unitCost: item.purchasePrice || product.purchasePrice || 0,
        receivedAt: timestamp,
        note: `ফেরত: ${reason} (${sale.receiptNo})`,
      });

      await db.products.update(item.productId, {
        stockQty: product.stockQty + item.quantity,
        updatedAt: timestamp,
      });

      await db.stockMovements.add({
        productId: item.productId,
        quantity: item.quantity,
        type: 'adjustment',
        note: `ফেরত: ${reason} (${sale.receiptNo})`,
        createdAt: timestamp,
      });
    }

    if (sale.due > 0 && sale.customerId) {
      await db.ledger.add({
        partyId: sale.customerId,
        kind: 'adjustment',
        amount: -sale.due,
        direction: 'receivable',
        note: `বিক্রয় ফেরত ${sale.receiptNo}`,
        referenceId: saleId,
        createdAt: timestamp,
      });
    }

    await db.sales.delete(saleId);
    await queue('sale.return', { saleId, receiptNo: sale.receiptNo, reason, createdAt: timestamp });

    return { success: true, receiptNo: sale.receiptNo };
  });
}

export async function completePurchase(input: { supplierId?: number; items: PurchaseLine[]; paid: number }) {
  if (!input.items?.length) throw new Error('ক্রয়ের আইটেম নেই');
  if (input.paid < 0) throw new Error('পরিশোধিত টাকা নেগেটিভ হতে পারে না');

  const timestamp = now();
  const total = input.items.reduce((s, i) => {
    if (i.quantity <= 0) throw new Error(`${i.name}: পরিমাণ 0-এর বেশি হতে পারে না`);
    if (i.unitCost < 0) throw new Error(`${i.name}: ক্রয় মূল্য নেগেটিভ হতে পারে না`);
    return s + i.quantity * i.unitCost;
  }, 0);
  const paid = Math.min(total, Math.max(0, input.paid));
  const due = total - paid;

  return db.transaction('rw', db.products, db.purchases, db.ledger, db.stockMovements, db.stockBatches, db.syncQueue, async () => {
    for (const item of input.items) {
      const p = await db.products.get(item.productId);
      if (!p) throw new Error(`${item.name}: পণ্য পাওয়া যায়নি`);

      await ensureInitialBatch(p);

      await db.stockBatches.add({
        productId: item.productId,
        quantity: item.quantity,
        unitCost: item.unitCost,
        receivedAt: timestamp,
        note: 'ক্রয়',
      });

      await db.products.update(item.productId, {
        stockQty: (p.stockQty || 0) + item.quantity,
        purchasePrice: item.unitCost,
        updatedAt: timestamp,
      });

      await db.stockMovements.add({
        productId: item.productId,
        quantity: item.quantity,
        type: 'purchase',
        note: 'FIFO ক্রয়',
        createdAt: timestamp,
      });
    }

    const id = await db.purchases.add({ ...input, total, paid, due, createdAt: timestamp });

    if (due > 0 && input.supplierId) {
      await db.ledger.add({
        partyId: input.supplierId,
        kind: 'purchase_due',
        amount: due,
        direction: 'payable',
        note: `সরবরাহকারী বাকি #${id}`,
        referenceId: id,
        createdAt: timestamp,
      });
    }

    await queue('purchase.create', { ...input, id, total, paid, due, createdAt: timestamp });
    return id;
  });
}

export async function recordPayment(
  partyId: number,
  amount: number,
  direction: 'receivable' | 'payable',
  note = 'ব্যালেন্স পরিশোধ'
) {
  if (amount <= 0) throw new Error('টাকার পরিমাণ শূন্যের বেশি হতে হবে');
  const timestamp = now();
  const kind: LedgerEntry['kind'] = direction === 'receivable' ? 'payment_received' : 'payment_made';
  const id = await db.ledger.add({ partyId, kind, amount, direction, note, createdAt: timestamp });
  await queue('ledger.create', { partyId, kind, amount, direction, note, createdAt: timestamp });
  return id;
}

export async function adjustStock(productId: number, quantity: number, note: string) {
  const p = await db.products.get(productId);
  if (!p) throw new Error('পণ্য পাওয়া যায়নি');
  if (quantity === 0) throw new Error('স্টক পরিবর্তন 0 হতে পারে না');

  const timestamp = now();

  await db.transaction('rw', db.products, db.stockMovements, db.stockBatches, async () => {
    if (quantity > 0) {
      await db.stockBatches.add({
        productId,
        quantity,
        unitCost: p.purchasePrice || 0,
        receivedAt: timestamp,
        note: note || 'ম্যানুয়াল বাড়ানো',
      });
    } else {
      await ensureInitialBatch(p);
      await consumeFIFO(productId, Math.abs(quantity));
    }

    const newQty = p.stockQty + quantity;
    if (newQty < 0) throw new Error('স্টক ঋণাত্মক হতে পারে না');

    await db.products.update(productId, { stockQty: newQty, updatedAt: timestamp });
    await db.stockMovements.add({ productId, quantity, type: 'adjustment', note, createdAt: timestamp });
  });

  await queue('stock.adjust', { productId, quantity, note, createdAt: timestamp });
}

export async function getSettings(): Promise<ShopSettings> {
  return (await db.settings.get('shop')) ?? {
    id: 'shop',
    shopName: 'আমার মুদি দোকান',
    phone: '',
    address: '',
    currency: '৳',
    language: 'bn',
    darkMode: false,
  };
}

export async function getBatches(productId: number): Promise<StockBatch[]> {
  return db.stockBatches.where('productId').equals(productId).sortBy('receivedAt');
}
