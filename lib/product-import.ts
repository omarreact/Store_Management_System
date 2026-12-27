import { db } from '@/db/database';
import { saveProduct } from '@/lib/store-service';
import { parseProductsCsv, type Column, type CsvProblem } from '@/lib/csv';
import type { ProductInput } from '@/lib/validation';
import type { Product } from '@/types';

export type ImportResult = { added: number; updated: number; problems: CsvProblem[] };

/**
 * Bulk add/update products from CSV text.
 * - An existing product is matched by barcode (when given), otherwise by name (case-insensitive).
 * - Existing products only change in the columns the row actually fills in. A missing column or an
 *   empty cell keeps the current value (a file with just name + price must not wipe barcodes,
 *   categories, units or minimum levels).
 * - Existing products get prices/category/unit/min-level/expiry updated, but NEVER their stock:
 *   stock only changes through purchases, sales or an explicit adjustment, so the ledger stays auditable.
 * - New products get their opening stock (and the FIFO batch that goes with it).
 * - A bad row is reported with its line number; the other rows still import.
 */
export async function importProductsCsv(text: string): Promise<ImportResult> {
  const { rows, problems } = parseProductsCsv(text);
  const existing = await db.products.toArray();
  const byBarcode = new Map(existing.filter((p) => p.barcode).map((p) => [p.barcode.toLowerCase(), p]));
  const byName = new Map(existing.map((p) => [p.name.trim().toLowerCase(), p]));
  const remember = (p: (typeof existing)[number]) => {
    byName.set(p.name.trim().toLowerCase(), p);
    if (p.barcode) byBarcode.set(p.barcode.toLowerCase(), p);
  };
  let added = 0;
  let updated = 0;

  for (const { line, product: row, provided } of rows) {
    try {
      const match = (row.barcode && byBarcode.get(row.barcode.toLowerCase())) || byName.get(row.name.trim().toLowerCase());
      if (match?.id) {
        await saveProduct(mergeUpdate(match, row, provided), match.id, { keepStock: true });
        updated++;
        // Later rows of the same file may refer to the product by its new name/barcode.
        const fresh = await db.products.get(match.id);
        if (fresh) remember(fresh);
      } else {
        const id = await saveProduct(row);
        const fresh = await db.products.get(id);
        if (fresh) remember(fresh);
        added++;
      }
    } catch (e) {
      problems.push({ line, message: `${row.name}: ${e instanceof Error ? e.message : 'সংরক্ষণ ব্যর্থ'}` });
    }
  }
  return { added, updated, problems };
}

const EDITABLE: Exclude<Column, 'stockQty'>[] = ['name', 'barcode', 'category', 'unit', 'purchasePrice', 'sellPrice', 'minStockLevel', 'expiryDate'];

/** Current product values, overwritten only by the columns this row filled in. Stock is never taken from the CSV. */
export function mergeUpdate(current: Product, row: ProductInput, provided: Column[]): ProductInput {
  const merged: ProductInput = {
    name: current.name,
    barcode: current.barcode ?? '',
    category: current.category,
    unit: current.unit,
    purchasePrice: current.purchasePrice,
    sellPrice: current.sellPrice,
    stockQty: current.stockQty,
    minStockLevel: current.minStockLevel,
    expiryDate: current.expiryDate,
  };
  const set = merged as Record<string, unknown>;
  for (const col of EDITABLE) if (provided.includes(col)) set[col] = row[col];
  return merged;
}
