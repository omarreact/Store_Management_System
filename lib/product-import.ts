import { db } from '@/db/database';
import { saveProduct } from '@/lib/store-service';
import { parseProductsCsv, type CsvProblem } from '@/lib/csv';

export type ImportResult = { added: number; updated: number; problems: CsvProblem[] };

/**
 * Bulk add/update products from CSV text.
 * - An existing product is matched by barcode (when given), otherwise by name (case-insensitive).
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

  for (const { line, product: row } of rows) {
    try {
      const match = (row.barcode && byBarcode.get(row.barcode.toLowerCase())) || byName.get(row.name.trim().toLowerCase());
      if (match?.id) {
        await saveProduct({ ...row, stockQty: match.stockQty }, match.id, { keepStock: true });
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
