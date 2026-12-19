export const taka = (value: number) => `৳${new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 }).format(Number.isFinite(value) ? value : 0)}`;
export const todayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };

/** Round to 2 decimals (taka/paisa) so floating point drift never reaches the ledger. */
export const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
/** Local calendar day (YYYY-MM-DD) of an ISO timestamp. `toISOString().slice(0,10)` is UTC and is wrong for 6 hours a day in Bangladesh. */
export const localDay = (iso: string | Date) => {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
