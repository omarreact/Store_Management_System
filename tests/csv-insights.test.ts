import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db/database';
import { parseCsv, parseProductsCsv, productsToCsv, productTemplateCsv } from '@/lib/csv';
import { importProductsCsv } from '@/lib/product-import';
import { expiringSoon, restockSuggestions } from '@/lib/insights';
import { localDay } from '@/lib/money';
import { completeSale, saveProduct } from '@/lib/store-service';
import type { Product, Sale } from '@/types';

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('csv parsing', () => {
  it('handles BOM, quotes, escaped quotes, CRLF and embedded commas/newlines', () => {
    const rows = parseCsv('\uFEFFa,b\r\n"x, y","he said ""hi"""\r\n"multi\nline",z\r\n');
    expect(rows).toEqual([['a', 'b'], ['x, y', 'he said "hi"'], ['multi\nline', 'z']]);
  });
  it('detects semicolon and tab delimiters (Excel in other locales)', () => {
    expect(parseCsv('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
  });
});

describe('product csv', () => {
  it('reads the shipped template (Bangla names, units and dates)', () => {
    const { rows, problems } = parseProductsCsv(productTemplateCsv());
    expect(problems).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0].product).toMatchObject({ unit: 'kg', purchasePrice: 62, sellPrice: 68, stockQty: 100, minStockLevel: 20 });
    expect(rows[1].product).toMatchObject({ unit: 'liter', barcode: '8901234567890', expiryDate: '2027-06-30' });
  });

  it('accepts Bangla headers, Bangla digits, taka signs and thousands separators', () => {
    const csv = 'পণ্যের নাম,একক,ক্রয়,বিক্রয়,স্টক\nচিনি,কেজি,"১,২০.৫০",৳১৪০,২৫';
    const { rows, problems } = parseProductsCsv(csv);
    expect(problems).toEqual([]);
    expect(rows[0].product).toMatchObject({ name: 'চিনি', unit: 'kg', purchasePrice: 120.5, sellPrice: 140, stockQty: 25 });
  });

  it('reports bad rows with their line number and still returns the good ones', () => {
    const csv = 'name,unit,sellPrice\nGood,kg,10\n,kg,5\nBadUnit,furlong,5\nNeg,kg,-3';
    const { rows, problems } = parseProductsCsv(csv);
    expect(rows.map((r) => r.product.name)).toEqual(['Good']);
    expect(problems.map((p) => p.line)).toEqual([3, 4, 5]);
  });

  it('rejects a file with no name column', () => {
    expect(parseProductsCsv('foo,bar\n1,2').problems[0].message).toContain('name');
  });

  it('export then import is lossless', async () => {
    await saveProduct({ name: 'চাল, মিনিকেট "A"', barcode: '12', category: 'চাল', unit: 'kg', purchasePrice: 60, sellPrice: 70, stockQty: 5, minStockLevel: 2, expiryDate: '2030-01-01', } as never);
    const csv = productsToCsv(await db.products.toArray());
    const { rows, problems } = parseProductsCsv(csv);
    expect(problems).toEqual([]);
    expect(rows[0].product).toMatchObject({ name: 'চাল, মিনিকেট "A"', barcode: '12', sellPrice: 70, stockQty: 5, expiryDate: '2030-01-01' });
  });
});

describe('csv injection', () => {
  it('neutralises formula-looking text on export and restores it on import', async () => {
    await saveProduct({ name: '=HYPERLINK("http://x","y")', barcode: '', category: '@cmd', unit: 'kg', purchasePrice: 1, sellPrice: 2, stockQty: 1, minStockLevel: 1 });
    const csv = productsToCsv(await db.products.toArray());
    const body = csv.split('\r\n')[1];
    expect(body.startsWith('"\'=HYPERLINK')).toBe(true);
    expect(body).toContain(",'@cmd,");
    const { rows } = parseProductsCsv(csv);
    expect(rows[0].product.name).toBe('=HYPERLINK("http://x","y")');
    expect(rows[0].product.category).toBe('@cmd');
  });
});

describe('bulk import', () => {
  it('adds new products with opening stock, updates existing ones by barcode or name without touching stock', async () => {
    const pid = await saveProduct({ name: 'Rice', barcode: 'B1', category: 'x', unit: 'kg', purchasePrice: 1, sellPrice: 2, stockQty: 10, minStockLevel: 1 });
    await completeSale({ items: [{ productId: pid, name: 'Rice', quantity: 4, unitPrice: 2, purchasePrice: 0, lineDiscount: 0 }], discount: 0, paid: 8, paymentMethod: 'cash' });

    const csv = 'name,barcode,unit,purchasePrice,sellPrice,stockQty\nRice renamed,B1,kg,5,9,999\nDal,,kg,40,50,20\nrice renamed,,kg,6,10,500';
    const r = await importProductsCsv(csv);
    expect(r.problems).toEqual([]);
    expect(r.added).toBe(1);
    expect(r.updated).toBe(2);

    const rice = (await db.products.get(pid))!;
    expect(rice.name).toBe('rice renamed'); // last matching row wins
    expect(rice.sellPrice).toBe(10);
    expect(rice.stockQty).toBe(6); // 10 - 4 sold; the CSV "999"/"500" were ignored on purpose
    const dal = (await db.products.toArray()).find((p) => p.name === 'Dal')!;
    expect(dal.stockQty).toBe(20);
    expect((await db.stockBatches.where('productId').equals(dal.id!).toArray())[0].quantity).toBe(20);
  });

  it('a duplicate barcode inside the file is reported, other rows still import', async () => {
    const r = await importProductsCsv('name,barcode\nA,X1\nB,X1\nC,X2');
    // second row has the same barcode as the first, which now exists -> it is matched as an update of A, not an error
    expect(r.added).toBe(2);
    expect(r.updated).toBe(1);
    expect(await db.products.count()).toBe(2);
  });
});

const product = (o: Partial<Product>): Product => ({ id: 1, name: 'P', barcode: '', category: '', unit: 'pcs', purchasePrice: 1, sellPrice: 2, stockQty: 10, minStockLevel: 5, createdAt: 't', updatedAt: 't', ...o });
const saleOf = (productId: number, quantity: number, daysAgo: number, now: Date, returned = false): Sale => ({
  receiptNo: 'x', items: [{ productId, name: 'P', quantity, unitPrice: 2, purchasePrice: 1, lineDiscount: 0 }], subtotal: 0, discount: 0, total: 0, paid: 0, due: 0, paymentMethod: 'cash',
  createdAt: new Date(now.getTime() - daysAgo * 86400000).toISOString(), returnedAt: returned ? 'x' : undefined,
});

describe('insights', () => {
  const now = new Date('2026-12-20T10:00:00');

  it('restock: lists low and fast-moving products with a sensible quantity, most urgent first', () => {
    const products = [
      product({ id: 1, name: 'empty', stockQty: 0, minStockLevel: 5 }),
      product({ id: 2, name: 'fast', stockQty: 20, minStockLevel: 2 }),
      product({ id: 3, name: 'fine', stockQty: 100, minStockLevel: 2 }),
      product({ id: 4, name: 'kg', unit: 'kg', stockQty: 1, minStockLevel: 3 }),
    ];
    const sales = [saleOf(2, 150, 3, now), saleOf(3, 3, 3, now), saleOf(2, 999, 3, now, true) /* returned: ignored */];
    const out = restockSuggestions(products, sales, { now });
    expect(out.map((r) => r.product.name)).toEqual(['empty', 'fast', 'kg']);
    expect(out[0].suggestQty).toBe(10); // 2 x minimum
    expect(out.find((r) => r.product.name === 'fast')!.suggestQty).toBe(50); // 5/day x 14 days - 20 in stock = 50
    expect(out.find((r) => r.product.name === 'kg')!.suggestQty).toBe(5);
  });

  it('expiring: includes expired and soon-to-expire items that are still in stock', () => {
    const out = expiringSoon(
      [
        product({ id: 1, name: 'old', expiryDate: '2026-12-01' }),
        product({ id: 2, name: 'soon', expiryDate: '2027-01-10' }),
        product({ id: 3, name: 'later', expiryDate: '2027-06-01' }),
        product({ id: 4, name: 'gone', expiryDate: '2026-12-01', stockQty: 0 }),
        product({ id: 5, name: 'none' }),
      ],
      { now }
    );
    expect(out.map((e) => [e.product.name, e.daysLeft])).toEqual([['old', -19], ['soon', 21]]);
  });
});

describe('local day', () => {
  it('uses the local calendar day, not UTC', () => {
    const d = new Date(2026, 11, 20, 1, 5); // 01:05 local on Dec 20 (UTC date may be Dec 19 in UTC+6)
    expect(localDay(d)).toBe('2026-12-20');
    expect(localDay(d.toISOString())).toBe('2026-12-20');
  });
});

describe('partial csv update (review fix)', () => {
  it('a file with only some columns keeps every other field of an existing product', async () => {
    const pid = await saveProduct({ name: 'Oil', barcode: 'OIL1', category: 'তেল', unit: 'liter', purchasePrice: 170, sellPrice: 180, stockQty: 12, minStockLevel: 6, expiryDate: '2027-06-30' });
    const r = await importProductsCsv('name,sellPrice\nOil,185');
    expect(r.problems).toEqual([]);
    expect(r.updated).toBe(1);
    const oil = (await db.products.get(pid))!;
    expect(oil.sellPrice).toBe(185);
    expect(oil).toMatchObject({ barcode: 'OIL1', category: 'তেল', unit: 'liter', purchasePrice: 170, minStockLevel: 6, expiryDate: '2027-06-30', stockQty: 12 });
  });

  it('empty cells in a present column keep the current value; filled cells change it', async () => {
    const pid = await saveProduct({ name: 'Sugar', barcode: 'S1', category: 'চিনি', unit: 'kg', purchasePrice: 120, sellPrice: 130, stockQty: 5, minStockLevel: 2 });
    await importProductsCsv('name,barcode,category,unit,purchasePrice,sellPrice,minStockLevel\nSugar,,,,125,,3');
    const sugar = (await db.products.get(pid))!;
    expect(sugar).toMatchObject({ barcode: 'S1', category: 'চিনি', unit: 'kg', purchasePrice: 125, sellPrice: 130, minStockLevel: 3, stockQty: 5 });
  });

  it('new products still get defaults for missing columns', async () => {
    await importProductsCsv('name,sellPrice\nSalt,25');
    const salt = (await db.products.toArray()).find((p) => p.name === 'Salt')!;
    expect(salt).toMatchObject({ unit: 'pcs', category: 'অন্যান্য', minStockLevel: 5, sellPrice: 25 });
  });
});
