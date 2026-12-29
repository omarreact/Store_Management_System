import { localDay } from '@/lib/money';
import type { Product, Sale } from '@/types';

export type Restock = { product: Product; perDay: number; daysLeft: number | null; suggestQty: number };

const DAY = 24 * 60 * 60 * 1000;

/**
 * "What should I buy?" without any setup. Looks at the last `windowDays` of (non-returned) sales,
 * and lists products that are at/under their minimum or will run out within `urgentDays`.
 * Suggested quantity = enough for `coverDays` of sales (or twice the minimum), whichever is larger.
 */
export function restockSuggestions(
  products: Product[],
  sales: Sale[],
  opts: { now?: Date; windowDays?: number; coverDays?: number; urgentDays?: number } = {}
): Restock[] {
  const now = opts.now ?? new Date();
  const windowDays = opts.windowDays ?? 30;
  const coverDays = opts.coverDays ?? 14;
  const urgentDays = opts.urgentDays ?? 5;
  const since = now.getTime() - windowDays * DAY;

  const sold = new Map<number, number>();
  for (const s of sales) {
    if (s.returnedAt || new Date(s.createdAt).getTime() < since) continue;
    for (const l of s.items) sold.set(l.productId, (sold.get(l.productId) ?? 0) + l.quantity);
  }

  const out: Restock[] = [];
  for (const p of products) {
    if (!p.id) continue;
    // A product added 3 days ago has only 3 days of sales: dividing by 30 would hide a fast seller.
    const ageDays = p.createdAt ? (now.getTime() - new Date(p.createdAt).getTime()) / DAY : windowDays;
    const days = Math.min(windowDays, Math.max(1, Number.isFinite(ageDays) ? ageDays : windowDays));
    const perDay = (sold.get(p.id) ?? 0) / days;
    const daysLeft = perDay > 0 ? p.stockQty / perDay : null;
    const low = p.stockQty <= p.minStockLevel;
    const runningOut = daysLeft !== null && daysLeft < urgentDays;
    if (!low && !runningOut) continue;
    const target = Math.max(p.minStockLevel * 2, perDay * coverDays);
    const raw = Math.max(0, target - p.stockQty);
    const whole = p.unit === 'pcs' || p.unit === 'pack';
    const suggestQty = whole ? Math.ceil(raw) : Math.ceil(raw * 10) / 10;
    if (suggestQty <= 0) continue;
    out.push({ product: p, perDay, daysLeft, suggestQty });
  }
  // empty shelves first (fastest sellers first), then the ones that run out soonest
  const rank = (r: Restock) => (r.product.stockQty <= 0 ? -1 : (r.daysLeft ?? Infinity));
  return out.sort((a, b) => rank(a) - rank(b) || b.perDay - a.perDay || a.product.stockQty - b.product.stockQty);
}

export type Expiring = { product: Product; daysLeft: number };

/** Products with stock whose expiry date is within `withinDays` (negative daysLeft = already expired). */
export function expiringSoon(products: Product[], opts: { now?: Date; withinDays?: number } = {}): Expiring[] {
  const now = opts.now ?? new Date();
  const withinDays = opts.withinDays ?? 30;
  const today = new Date(localDay(now) + 'T00:00:00');
  const out: Expiring[] = [];
  for (const p of products) {
    if (!p.expiryDate || p.stockQty <= 0) continue;
    const d = new Date(p.expiryDate + 'T00:00:00');
    if (Number.isNaN(d.getTime())) continue;
    const daysLeft = Math.round((d.getTime() - today.getTime()) / DAY);
    if (daysLeft <= withinDays) out.push({ product: p, daysLeft });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

/** Plain-text shopping list (WhatsApp / print friendly). */
export function restockText(shopName: string, rows: Restock[]) {
  const lines = rows.map((r, i) => `${i + 1}. ${r.product.name} — ${r.suggestQty} ${r.product.unit} (স্টক ${r.product.stockQty})`);
  return `${shopName} — কেনার তালিকা (${new Date().toLocaleDateString('bn-BD')})\n${lines.join('\n')}`;
}
