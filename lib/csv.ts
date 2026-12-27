import { productSchema, type ProductInput } from '@/lib/validation';
import type { Product } from '@/types';

/** Minimal RFC-4180 parser: quotes, "" escapes, CRLF, BOM, and comma / semicolon / tab delimiters (Excel varies by country). */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = [',', ';', '\t'].map((d) => ({ d, n: firstLine.split(d).length })).sort((a, b) => b.n - a.n)[0].d;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  return rows;
}

/** Spreadsheet apps run cells that start with these as formulas (CSV injection). */
const FORMULA_START = /^[=+\-@\t\r]/;
const esc = (v: unknown) => {
  let s = String(v ?? '');
  // Text only: numbers (e.g. a negative value) are written as they are.
  if (typeof v === 'string' && FORMULA_START.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const PRODUCT_COLUMNS = ['name', 'barcode', 'category', 'unit', 'purchasePrice', 'sellPrice', 'stockQty', 'minStockLevel', 'expiryDate'] as const;
export type Column = (typeof PRODUCT_COLUMNS)[number];

/** UTF-8 with BOM so Excel shows Bangla correctly. */
export function productsToCsv(products: Product[]) {
  const lines = [PRODUCT_COLUMNS.join(',')];
  for (const p of products) lines.push(PRODUCT_COLUMNS.map((c) => esc(p[c])).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

export function productTemplateCsv() {
  return (
    '\uFEFF' +
    [
      PRODUCT_COLUMNS.join(','),
      'মিনিকেট চাল,,চাল-ডাল,kg,62,68,100,20,',
      'সয়াবিন তেল ১ লিটার,8901234567890,তেল,liter,170,182,24,6,2027-06-30',
    ].join('\r\n')
  );
}

const n = (s: string) => s.normalize('NFC').trim().toLowerCase().replace(/[\s_\-]+/g, '');
const ALIASES: Record<Column, string[]> = {
  name: ['name', 'product', 'productname', 'item', 'পণ্য', 'পণ্যেরনাম', 'নাম'],
  barcode: ['barcode', 'sku', 'code', 'বারকোড'],
  category: ['category', 'group', 'ক্যাটাগরি', 'ধরন'],
  unit: ['unit', 'uom', 'একক'],
  purchasePrice: ['purchaseprice', 'buyprice', 'cost', 'costprice', 'ক্রয়', 'ক্রয়মূল্য', 'ক্রয়মুল্য'],
  sellPrice: ['sellprice', 'saleprice', 'price', 'sellingprice', 'বিক্রয়', 'বিক্রয়মূল্য', 'বিক্রয়মুল্য'],
  stockQty: ['stockqty', 'stock', 'qty', 'quantity', 'স্টক', 'মজুত', 'পরিমাণ'],
  minStockLevel: ['minstocklevel', 'minstock', 'min', 'reorderlevel', 'সর্বনিম্নস্টক'],
  expiryDate: ['expirydate', 'expiry', 'expires', 'মেয়াদ', 'মেয়াদশেষ'],
};
const UNITS: Record<string, ProductInput['unit']> = {
  pcs: 'pcs', pc: 'pcs', piece: 'pcs', pieces: 'pcs', পিস: 'pcs',
  kg: 'kg', kgs: 'kg', কেজি: 'kg',
  g: 'g', gm: 'g', gram: 'g', গ্রাম: 'g',
  liter: 'liter', litre: 'liter', l: 'liter', ltr: 'liter', লিটার: 'liter',
  pack: 'pack', packet: 'pack', প্যাকেট: 'pack',
};
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const toNumber = (v: string) => {
  const ascii = v.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d))).replace(/[৳,\s]/g, '');
  return ascii === '' ? 0 : Number(ascii);
};

export type CsvProblem = { line: number; message: string };

/** Turns CSV text into validated products. Bad rows are reported (with their line number), never silently dropped. */
export type CsvProductRow = {
  line: number;
  product: ProductInput;
  /** Columns that were in the file AND had a value on this row. Only these may change an existing product. */
  provided: Column[];
};

export function parseProductsCsv(text: string): { rows: CsvProductRow[]; problems: CsvProblem[] } {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], problems: [{ line: 1, message: 'ফাইলে কোনো সারি নেই' }] };
  const header = table[0].map(n);
  const index = {} as Record<Column, number>;
  for (const col of PRODUCT_COLUMNS) {
    const names = ALIASES[col].map(n);
    index[col] = header.findIndex((h) => names.includes(h));
  }
  if (index.name < 0) return { rows: [], problems: [{ line: 1, message: 'প্রথম সারিতে "name" বা "পণ্যের নাম" কলাম থাকতে হবে' }] };

  const unitDict = Object.fromEntries(Object.entries(UNITS).map(([k, v]) => [n(k), v]));
  const rows: CsvProductRow[] = [];
  const problems: CsvProblem[] = [];
  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    // Undo the apostrophe that productsToCsv adds in front of formula-looking text, so export -> import is lossless.
    const get = (c: Column) => (index[c] >= 0 ? (cells[index[c]] ?? '').trim().replace(/^'(?=[=+\-@\t\r])/, '') : '');
    const num = (c: Column) => toNumber(get(c));
    const unitRaw = get('unit');
    const unit = unitRaw ? unitDict[n(unitRaw)] : 'pcs';
    if (!unit) return void problems.push({ line, message: `একক "${unitRaw}" চেনা যায়নি (pcs, kg, g, liter, pack)` });
    const candidate = {
      name: get('name'),
      barcode: get('barcode'),
      category: get('category') || 'অন্যান্য',
      unit,
      purchasePrice: num('purchasePrice'),
      sellPrice: num('sellPrice'),
      stockQty: num('stockQty'),
      minStockLevel: index.minStockLevel >= 0 ? num('minStockLevel') : 5,
      expiryDate: get('expiryDate') || undefined,
    };
    const parsed = productSchema.safeParse(candidate);
    if (!parsed.success) return void problems.push({ line, message: parsed.error.issues[0]?.message ?? 'ভুল তথ্য' });
    if (candidate.expiryDate && Number.isNaN(Date.parse(candidate.expiryDate))) return void problems.push({ line, message: 'মেয়াদের তারিখ YYYY-MM-DD হতে হবে' });
    const provided = PRODUCT_COLUMNS.filter((c) => get(c) !== '');
    rows.push({ line, product: parsed.data, provided });
  });
  return { rows, problems };
}
