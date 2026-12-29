import { db } from '@/db/database';
import { localDay, round2 } from '@/lib/money';
import type { LedgerEntry, Party, Product, PurchaseLine, SaleLine, ShopSettings, StockBatch } from '@/types';

const now = () => new Date().toISOString();

/**
 * Mark the data as changed since the last cloud backup.
 * Backups are full snapshots, so ONE coalesced row is enough: the queue can never grow
 * without bound (it used to gain a row per change, forever, when no backup was configured).
 * Call it inside the same transaction as the change (db.syncQueue in the table list).
 */
async function queue(action: string, _payload?: unknown) {
  const existing = await db.syncQueue.orderBy('id').first();
  if (existing?.id !== undefined) {
    await db.syncQueue.update(existing.id, { action, createdAt: now() });
  } else {
    await db.syncQueue.add({ action, payload: null, createdAt: now(), attempts: 0 });
  }
}

/** For writes outside the service (settings, message log): tell the auto-backup something changed. */
export async function markDirty(action: string) {
  await queue(action);
}

/** Quantities (kg/litre) can be fractional: avoid 0.30000000000000004 style drift. */
const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/**
 * Ensure a product has at least one batch representing its current stock.
 * Used for migration of existing products that were created before FIFO.
 */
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

/**
 * Consume quantity from oldest batches (FIFO).
 * Returns the actual cost of goods sold.
 */
async function consumeFIFO(productId: number, qtyNeeded: number): Promise<number> {
  const batches = await db.stockBatches
    .where('productId')
    .equals(productId)
    .sortBy('receivedAt');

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

  if (remaining > 0.001) {
    throw new Error('FIFO: পর্যাপ্ত ব্যাচ নেই');
  }

  return totalCost;
}

/** Normalise a barcode for storage and comparison (trim + collapse inner whitespace, case-insensitive compare). */
export function normalizeBarcode(value: string | undefined | null) {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

const barcodeKey = (value: string | undefined | null) => normalizeBarcode(value).toLowerCase();

/**
 * Create or edit a product.
 * Editing the stock number is NOT a plain overwrite: the difference goes through the same path as a manual
 * adjustment (FIFO batch + stock movement), so batches, history and stock never drift apart.
 * `keepStock` ignores the stockQty in `input` (used by bulk CSV update, which must not touch stock).
 */
export async function saveProduct(
  input: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>,
  id?: number,
  opts: { keepStock?: boolean } = {}
): Promise<number> {
  const timestamp = now();
  const barcode = normalizeBarcode(input.barcode);
  const data = { ...input, barcode };

  return db.transaction('rw', db.products, db.stockBatches, db.stockMovements, db.syncQueue, async () => {
    // Barcode uniqueness (app-level: older databases may already contain duplicates,
    // so a unique IndexedDB index would make the upgrade fail).
    if (barcode) {
      const current = id ? await db.products.get(id) : undefined;
      // Editing a product whose barcode did not change must not be blocked by legacy duplicates.
      const unchanged = current && barcodeKey(current.barcode) === barcodeKey(barcode);
      if (!unchanged) {
        const key = barcodeKey(barcode);
        const conflict = await db.products.filter((p) => p.id !== id && barcodeKey(p.barcode) === key).first();
        if (conflict) {
          throw new Error(`বারকোড "${barcode}" ইতিমধ্যে অন্য পণ্যে ব্যবহার হচ্ছে (${conflict.name})`);
        }
      }
    }

    if (id) {
      const current = await db.products.get(id);
      if (!current) throw new Error('পণ্য পাওয়া যায়নি');
      const { stockQty, ...rest } = data;
      await db.products.update(id, { ...rest, updatedAt: timestamp });
      const delta = opts.keepStock ? 0 : round3(stockQty - current.stockQty);
      if (isNum(delta) && delta !== 0) {
        if (current.stockQty + delta < 0) throw new Error('স্টক ঋণাত্মক হতে পারে না');
        await applyStockDelta({ ...current, ...rest }, delta, 'পণ্য সম্পাদনায় স্টক সংশোধন', timestamp);
      }
      await queue('product.upsert', { id });
      return id;
    }
    const newId = (await db.products.add({ ...data, createdAt: timestamp, updatedAt: timestamp })) as number;

    // Create initial batch if opening stock > 0
    if (data.stockQty > 0) {
      await db.stockBatches.add({
        productId: newId,
        quantity: data.stockQty,
        unitCost: data.purchasePrice || 0,
        receivedAt: timestamp,
        note: 'Opening stock',
      });
    }

    await queue('product.upsert', { ...data, id: newId });
    return newId;
  });
}

export function deleteProduct(id: number) {
  return db.transaction('rw', db.products, db.stockBatches, db.syncQueue, () => deleteProductUnsafe(id));
}

async function deleteProductUnsafe(id: number) {
  await db.products.delete(id);
  await db.stockBatches.where('productId').equals(id).delete();
  await queue('product.delete', { id });
}

export function saveParty(input: Omit<Party, 'id' | 'createdAt'>, id?: number) {
  if (!input.name?.trim()) return Promise.reject(new Error('পার্টির নাম লিখুন'));
  return db.transaction('rw', db.parties, db.ledger, db.syncQueue, () => savePartyUnsafe(input, id));
}

async function savePartyUnsafe(input: Omit<Party, 'id' | 'createdAt'>, id?: number) {
  const timestamp = now();
  if (id) {
    await db.parties.update(id, input);
    const party = await db.parties.get(id);
    if (party) await queue('party.upsert', party);
    return id;
  }
  const newId = (await db.parties.add({ ...input, createdAt: timestamp })) as number;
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

/**
 * Next receipt number: S-YYMMDD-0001, counted per local day.
 * Runs inside the sale transaction, so two quick sales can never share a number.
 */
async function nextReceiptNo(timestamp: string) {
  const day = localDay(timestamp);
  const prefix = `S-${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)}-`;
  let n = (await db.sales.where('receiptNo').startsWith(prefix).count()) + 1;
  // Defensive: skip numbers that already exist (e.g. after a restore).
  while ((await db.sales.where('receiptNo').equals(`${prefix}${String(n).padStart(4, '0')}`).count()) > 0) n += 1;
  return `${prefix}${String(n).padStart(4, '0')}`;
}

export async function completeSale(input: {
  customerId?: number;
  items: SaleLine[];
  discount: number;
  paid: number;
  paymentMethod: 'cash' | 'bkash' | 'nagad' | 'due';
}) {
  if (!input.items?.length) throw new Error('কার্ট খালি');
  if (!isNum(input.discount) || input.discount < 0) throw new Error('ছাড় নেগেটিভ হতে পারে না');
  if (!isNum(input.paid) || input.paid < 0) throw new Error('পরিশোধিত টাকা নেগেটিভ হতে পারে না');

  const timestamp = now();

  return db.transaction('rw', [db.products, db.sales, db.ledger, db.stockMovements, db.stockBatches, db.syncQueue], async () => {
    const processedItems: SaleLine[] = [];
    let subtotal = 0;

    for (const item of input.items) {
      if (!isNum(item.quantity) || item.quantity <= 0) throw new Error(`${item.name}: পরিমাণ 0-এর বেশি হতে পারে না`);
      if (!isNum(item.unitPrice) || item.unitPrice < 0) throw new Error(`${item.name}: মূল্য নেগেটিভ হতে পারে না`);

      const product = await db.products.get(item.productId);
      if (!product || product.stockQty < item.quantity) {
        throw new Error(`${item.name || product?.name || 'Product'}: পর্যাপ্ত স্টক নেই`);
      }

      await ensureInitialBatch(product);

      // FIFO consumption — get actual cost
      const cogs = await consumeFIFO(item.productId, item.quantity);
      const avgCost = item.quantity > 0 ? cogs / item.quantity : 0;

      await db.products.update(item.productId, {
        stockQty: round3(product.stockQty - item.quantity),
        updatedAt: timestamp,
      });

      await db.stockMovements.add({
        productId: item.productId,
        quantity: -item.quantity,
        type: 'sale',
        note: 'FIFO বিক্রয়',
        createdAt: timestamp,
      });

      const line: SaleLine = {
        ...item,
        purchasePrice: round2(avgCost),
        lineDiscount: item.lineDiscount || 0,
      };
      processedItems.push(line);
      subtotal = round2(subtotal + item.quantity * item.unitPrice - (item.lineDiscount || 0));
    }

    const total = Math.max(0, round2(subtotal - input.discount));
    const paid = Math.min(total, Math.max(0, round2(input.paid)));
    const due = round2(total - paid);

    // A balance that is not paid must be attached to a customer, otherwise it is lost.
    if (due > 0 && !input.customerId) {
      throw new Error('বাকি বিক্রয়ের জন্য গ্রাহক সিলেক্ট করুন');
    }

    const receiptNo = await nextReceiptNo(timestamp);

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

    await queue('sale.create', {
      id,
      receiptNo,
      items: processedItems,
      subtotal,
      discount: input.discount,
      total,
      paid,
      due,
      paymentMethod: input.paymentMethod,
      createdAt: timestamp,
    });

    return { id, receiptNo, total, due };
  });
}

/**
 * Full return / cancel of a sale.
 *  - restores product stock and FIFO batches (at the cost the goods were sold at)
 *  - reverses any unpaid balance on the customer's ledger
 *  - keeps the sale for audit, marked as returned (so it cannot be returned twice)
 * Partial returns are not supported.
 */
export async function returnSale(saleId: number, reason = 'বিক্রয় ফেরত') {
  const timestamp = now();

  return db.transaction('rw', [db.products, db.sales, db.ledger, db.stockMovements, db.stockBatches, db.syncQueue], async () => {
    // Read inside the transaction so two quick clicks cannot both pass the check.
    const sale = await db.sales.get(saleId);
    if (!sale) throw new Error('বিক্রয় পাওয়া যায়নি');
    if (sale.returnedAt) throw new Error(`রসিদ ${sale.receiptNo} আগেই ফেরত নেওয়া হয়েছে`);

    const skipped: string[] = [];
    for (const item of sale.items) {
      const product = await db.products.get(item.productId);
      if (!product) {
        skipped.push(item.name);
        continue;
      }
      // Legacy product without batches: snapshot current stock first so batches stay in sync.
      await ensureInitialBatch(product);
      await db.stockBatches.add({
        productId: item.productId,
        quantity: item.quantity,
        unitCost: item.purchasePrice || 0,
        receivedAt: sale.createdAt,
        note: `ফেরত ${sale.receiptNo}`,
      });
      await db.products.update(item.productId, {
        stockQty: round3(product.stockQty + item.quantity),
        updatedAt: timestamp,
      });
      await db.stockMovements.add({
        productId: item.productId,
        quantity: item.quantity,
        type: 'return',
        note: `ফেরত: ${reason} (${sale.receiptNo})`,
        createdAt: timestamp,
      });
    }

    if (sale.due > 0 && sale.customerId) {
      await db.ledger.add({
        partyId: sale.customerId,
        kind: 'sale_return',
        amount: sale.due,
        direction: 'receivable',
        note: `বিক্রয় ফেরত ${sale.receiptNo}`,
        referenceId: saleId,
        createdAt: timestamp,
      });
    }

    await db.sales.update(saleId, { returnedAt: timestamp, returnReason: reason });
    await queue('sale.return', { saleId, receiptNo: sale.receiptNo, reason, createdAt: timestamp });

    return { success: true, receiptNo: sale.receiptNo, refundPaid: sale.paid, reversedDue: sale.customerId ? sale.due : 0, skipped };
  });
}

export async function completePurchase(input: { supplierId?: number; items: PurchaseLine[]; paid: number }) {
  if (!input.items?.length) throw new Error('ক্রয়ের আইটেম নেই');
  if (!isNum(input.paid) || input.paid < 0) throw new Error('পরিশোধিত টাকা নেগেটিভ হতে পারে না');

  const timestamp = now();
  const total = round2(input.items.reduce((s, i) => {
    if (!isNum(i.quantity) || i.quantity <= 0) throw new Error(`${i.name}: পরিমাণ 0-এর বেশি হতে পারে না`);
    if (!isNum(i.unitCost) || i.unitCost < 0) throw new Error(`${i.name}: ক্রয় মূল্য নেগেটিভ হতে পারে না`);
    return s + i.quantity * i.unitCost;
  }, 0));
  const paid = Math.min(total, Math.max(0, round2(input.paid)));
  const due = round2(total - paid);

  // Unpaid supplier balance must belong to a supplier, otherwise the payable is silently lost.
  if (due > 0 && !input.supplierId) throw new Error('বাকি ক্রয়ের জন্য সরবরাহকারী সিলেক্ট করুন');

  return db.transaction('rw', [db.products, db.purchases, db.ledger, db.stockMovements, db.stockBatches, db.syncQueue], async () => {
    const id = (await db.purchases.add({
      ...input,
      total,
      paid,
      due,
      createdAt: timestamp,
    })) as number;

    for (const item of input.items) {
      const p = await db.products.get(item.productId);
      if (!p) throw new Error(`${item.name}: পণ্য পাওয়া যায়নি`);

      await ensureInitialBatch(p);

      // Create a new FIFO batch
      await db.stockBatches.add({
        productId: item.productId,
        quantity: item.quantity,
        unitCost: item.unitCost,
        receivedAt: timestamp,
        purchaseId: id,
        note: 'ক্রয়',
      });

      await db.products.update(item.productId, {
        stockQty: round3((p.stockQty || 0) + item.quantity),
        purchasePrice: item.unitCost, // last purchase price for reference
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

export function recordPayment(
  partyId: number,
  amount: number,
  direction: 'receivable' | 'payable',
  note?: string
) {
  if (!isNum(amount) || amount <= 0) return Promise.reject(new Error('টাকার পরিমাণ শূন্যের বেশি হতে হবে'));
  return db.transaction('rw', db.parties, db.ledger, db.syncQueue, async () => {
    if (!(await db.parties.get(partyId))) throw new Error('পার্টি পাওয়া যায়নি');
    return recordPaymentUnsafe(partyId, round2(amount), direction, note);
  });
}

async function recordPaymentUnsafe(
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

export function adjustStock(productId: number, quantity: number, note: string) {
  if (!isNum(quantity)) return Promise.reject(new Error('স্টক পরিবর্তন সংখ্যা হতে হবে'));
  // One outer transaction: the read, the batch/stock writes and the queue marker commit together,
  // so a concurrent sale cannot slip in between the read and the write.
  return db.transaction('rw', [db.products, db.stockMovements, db.stockBatches, db.syncQueue], () =>
    adjustStockUnsafe(productId, quantity, note)
  );
}

/** Change a product's stock by `quantity` (+/-), keeping FIFO batches and the movement log in step. Call inside a transaction. */
async function applyStockDelta(p: Product, quantity: number, note: string, timestamp: string) {
  const newQty = round3(p.stockQty + quantity);
  if (newQty < 0) throw new Error('স্টক ঋণাত্মক হতে পারে না');
  const productId = p.id!;

  if (quantity > 0) {
    // Positive adjustment — create a new batch at current purchase price. If older stock has no
    // (or too little) batch behind it, cover that too, so POS can sell every unit the product shows.
    const batched = (await db.stockBatches.where('productId').equals(productId).toArray()).reduce((t, b) => t + b.quantity, 0);
    const shortfall = Math.max(0, round3(p.stockQty - batched));
    await db.stockBatches.add({
      productId,
      quantity: round3(quantity + shortfall),
      unitCost: p.purchasePrice || 0,
      receivedAt: timestamp,
      note: note || 'ম্যানুয়াল বাড়ানো',
    });
  } else {
    // Negative adjustment — consume via FIFO
    await ensureInitialBatch(p);
    await consumeFIFO(productId, Math.abs(quantity));
  }

  await db.products.update(productId, { stockQty: newQty, updatedAt: timestamp });
  await db.stockMovements.add({ productId, quantity, type: 'adjustment', note, createdAt: timestamp });
}

async function adjustStockUnsafe(productId: number, quantity: number, note: string) {
  const p = await db.products.get(productId);
  if (!p) throw new Error('পণ্য পাওয়া যায়নি');
  if (quantity === 0) throw new Error('স্টক পরিবর্তন 0 হতে পারে না');
  await applyStockDelta(p, quantity, note, now());
  await queue('stock.adjust', { productId });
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

/** Utility: get current FIFO batches for a product (for UI / reports) */
export async function getBatches(productId: number): Promise<StockBatch[]> {
  return db.stockBatches.where('productId').equals(productId).sortBy('receivedAt');
}

/**
 * Self-healing: make FIFO batches agree with products.stockQty.
 *  - batches short of stock -> add a "Reconciled" batch at the last purchase price
 *  - batches above stock    -> trim the oldest batches
 *  - batches of deleted products -> removed
 * Idempotent and cheap. Runs after every restore/import and once on app start, so a restored
 * backup or an older database can never leave the POS unable to sell stock it shows.
 * Returns the number of products repaired.
 */
export async function reconcileStock(): Promise<number> {
  return db.transaction('rw', db.products, db.stockBatches, async () => {
    let fixed = 0;
    const products = await db.products.toArray();
    const batches = await db.stockBatches.toArray();
    const byProduct = new Map<number, StockBatch[]>();
    for (const b of batches) {
      const list = byProduct.get(b.productId) ?? [];
      list.push(b);
      byProduct.set(b.productId, list);
    }
    const known = new Set(products.map((p) => p.id));
    const orphans = batches.filter((b) => !known.has(b.productId)).map((b) => b.id!);
    if (orphans.length) await db.stockBatches.bulkDelete(orphans);

    for (const p of products) {
      if (!p.id) continue;
      const list = (byProduct.get(p.id) ?? []).sort((a, b) => (a.receivedAt ?? '').localeCompare(b.receivedAt ?? ''));
      const sum = round3(list.reduce((n, b) => n + b.quantity, 0));
      const stock = round3(p.stockQty);
      if (Math.abs(sum - stock) < 0.0005) continue;
      fixed += 1;
      if (sum < stock) {
        await db.stockBatches.add({
          productId: p.id,
          quantity: round3(stock - sum),
          unitCost: p.purchasePrice || 0,
          // Extra stock appeared after the existing batches (old editor added stock without a batch): sell it last.
          receivedAt: list.length ? now() : p.createdAt ?? now(),
          note: 'Reconciled',
        });
      } else {
        let extra = round3(sum - stock);
        for (const b of list) {
          if (extra <= 0) break;
          const take = Math.min(b.quantity, extra);
          extra = round3(extra - take);
          if (take >= b.quantity) await db.stockBatches.delete(b.id!);
          else await db.stockBatches.update(b.id!, { quantity: round3(b.quantity - take) });
        }
      }
    }
    return fixed;
  });
}
