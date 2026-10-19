export const taka = (value: number) => `৳${new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 }).format(Number.isFinite(value) ? value : 0)}`;
export const todayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
