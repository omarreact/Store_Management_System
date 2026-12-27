export const taka = (value: number) => `৳${new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 }).format(Number.isFinite(value) ? value : 0)}`;
export const todayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };

/** Round to 2 decimals (taka/paisa) so floating point drift never reaches the ledger. */
// toPrecision(15) removes binary noise first, so 1.005 (stored as 1.00499999…) rounds to 1.01.
export const round2 = (value: number) => Math.round(Number((value * 100).toPrecision(15))) / 100;
/** Local calendar day (YYYY-MM-DD) of an ISO timestamp. `toISOString().slice(0,10)` is UTC and is wrong for 6 hours a day in Bangladesh. */
export const localDay = (iso: string | Date) => {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
