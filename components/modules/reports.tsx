'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, Banknote, BarChart3, FileText, ShoppingBag } from 'lucide-react';
import { db } from '@/db/database';
import { returnSale } from '@/lib/store-service';
import { localDay, taka as money } from '@/lib/money';
import { Card, Empty, Button, PageTitle } from '@/components/ui';
import { cash, pageInfo, partyBalance, Stat } from './shared';

export function Reports() {
  const allSales = useLiveQuery(() => db.sales.toArray(), []) ?? [];
  // Returned/cancelled sales stay in the database for audit but are excluded from totals.
  const sales = allSales.filter((s) => !s.returnedAt);
  const purchases = useLiveQuery(() => db.purchases.toArray(), []) ?? [];
  const products = useLiveQuery(() => db.products.toArray(), []) ?? [];
  const ledger = useLiveQuery(() => db.ledger.toArray(), []) ?? [];
  const parties = useLiveQuery(() => db.parties.toArray(), []) ?? [];
  const [msg, setMsg] = useState('');

  const low = products.filter((p) => p.stockQty <= p.minStockLevel);
  const today = localDay(new Date()); // local day, not UTC (UTC is a day behind for 6 hours in Bangladesh)
  const todays = sales.filter((s) => localDay(s.createdAt) === today);
  const todayCash = todays.reduce((n, s) => n + s.paid, 0);
  const todayDue = todays.reduce((n, s) => n + s.due, 0);
  const rev = sales.reduce((n, s) => n + s.total, 0);
  const estimated = sales.reduce(
    (n, s) => n + s.items.reduce((m, i) => m + (i.unitPrice - i.purchasePrice) * i.quantity - i.lineDiscount, 0) - s.discount,
    0
  );

  const debtors = parties.filter((p) => (p.type === 'customer' || p.type === 'both') && partyBalance(ledger, p.id!, 'receivable') > 0);
  const latestSales = [...allSales].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 15);

  async function handleReturn(saleId: number, receiptNo: string) {
    if (!confirm(`রসিদ ${receiptNo} সম্পূর্ণ ফেরত নেবেন? স্টক ফিরে আসবে এবং বাকি বাতিল হবে। এটি আর পূর্বাবস্থায় ফেরানো যাবে না।`)) return;
    try {
      const r = await returnSale(saleId, 'ইউজার ফেরত');
      setMsg(
        `রসিদ ${receiptNo} ফেরত হয়েছে।` +
          (r.refundPaid > 0 ? ` গ্রাহককে ${money(r.refundPaid)} ফেরত দিন।` : '') +
          (r.skipped.length ? ` মুছে ফেলা পণ্যের স্টক ফেরানো যায়নি: ${r.skipped.join(', ')}` : '')
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'ফেরত ব্যর্থ হয়েছে');
    }
  }

  async function pdf() {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text('Store Summary Report', 14, 20);
    doc.setFontSize(11);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 30);
    doc.text(`Total sales: BDT ${rev.toFixed(2)}`, 14, 42);
    doc.text(`Estimated gross profit: BDT ${estimated.toFixed(2)}`, 14, 50);
    doc.text(`Purchases: BDT ${purchases.reduce((n, p) => n + p.total, 0).toFixed(2)}`, 14, 58);
    doc.text(`Low stock products: ${low.length}`, 14, 66);
    doc.text(
      `Customer receivable: BDT ${
        Math.max(
          0,
          ledger.filter((e) => e.direction === 'receivable').reduce((n, e) => n + (['sale_due', 'opening_balance', 'adjustment'].includes(e.kind) ? e.amount : -e.amount), 0)
        ).toFixed(2)
      }`,
      14,
      74
    );
    let y = 88;
    doc.text('Low stock:', 14, y);
    y += 8;
    for (const p of low.slice(0, 20)) {
      doc.text(`${p.name}: ${p.stockQty} ${p.unit}`, 16, y);
      y += 7;
    }
    doc.save('store-report.pdf');
  }

  return (
    <>
      <PageTitle
        title={pageInfo.reports[0]}
        subtitle={pageInfo.reports[1]}
        action={
          <Button onClick={() => void pdf()}>
            <FileText size={16} />
            PDF ডাউনলোড
          </Button>
        }
      />
      {msg && <div className="toast">{msg}</div>}

      <div className="stats-grid">
        <Stat label="মোট বিক্রয়" value={money(rev)} hint={`${cash(sales.length)} টি রসিদ`} icon={Banknote} />
        <Stat label="আনুমানিক মোট লাভ" value={money(estimated)} hint="পণ্য ক্রয়মূল্যের ভিত্তিতে" icon={BarChart3} />
        <Stat label="মোট ক্রয়" value={money(purchases.reduce((n, p) => n + p.total, 0))} hint={`${cash(purchases.length)} টি ক্রয়`} icon={ShoppingBag} />
        <Stat label="কম স্টক" value={cash(low.length)} hint="পুনরায় ক্রয় দরকার" icon={AlertTriangle} />
      </div>

      <Card className="space-bottom">
        <div className="section-head">
          <h2>আজকের বিক্রয়</h2>
          <span className="badge">{cash(todays.length)} টি রসিদ</span>
        </div>
        <div className="two-col">
          <div>
            <span className="muted">আজ আদায়</span>
            <b style={{ display: 'block', fontSize: 20 }}>{money(todayCash)}</b>
          </div>
          <div>
            <span className="muted">আজকের বাকি</span>
            <b style={{ display: 'block', fontSize: 20 }}>{money(todayDue)}</b>
          </div>
        </div>
      </Card>

      <Card className="space-bottom">
        <div className="section-head">
          <h2>সাম্প্রতিক বিক্রয়</h2>
        </div>
        {latestSales.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>রসিদ</th>
                  <th>সময়</th>
                  <th>মোট</th>
                  <th>বাকি</th>
                  <th>কাজ</th>
                </tr>
              </thead>
              <tbody>
                {latestSales.map((s) => (
                  <tr key={s.id}>
                    <td>{s.receiptNo}</td>
                    <td>{new Date(s.createdAt).toLocaleString('bn-BD', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td>{money(s.total)}</td>
                    <td>{s.returnedAt ? '—' : s.due ? money(s.due) : <span className="badge good">পরিশোধিত</span>}</td>
                    <td>
                      {s.returnedAt ? (
                        <span className="badge warn">ফেরত হয়েছে</span>
                      ) : (
                        <button className="btn danger small" onClick={() => void handleReturn(s.id!, s.receiptNo)}>
                          ফেরত
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty text="এখনো কোনো বিক্রয় নেই" />
        )}
      </Card>

      <div className="two-col">
        <Card>
          <div className="section-head">
            <h2>গ্রাহকের বাকি তালিকা</h2>
          </div>
          {debtors.length ? (
            debtors.map((p) => (
              <div className="alert-row" key={p.id}>
                <span>{p.name}</span>
                <b>{money(partyBalance(ledger, p.id!, 'receivable'))}</b>
              </div>
            ))
          ) : (
            <Empty text="গ্রাহকের বাকি নেই" />
          )}
        </Card>
        <Card>
          <div className="section-head">
            <h2>সরবরাহকারীর বাকি</h2>
          </div>
          {parties.filter((p) => (p.type === 'supplier' || p.type === 'both') && partyBalance(ledger, p.id!, 'payable') > 0).map((p) => (
            <div className="alert-row" key={p.id}>
              <span>{p.name}</span>
              <b>{money(partyBalance(ledger, p.id!, 'payable'))}</b>
            </div>
          ))}
        </Card>
      </div>

      <Card className="space-top">
        <div className="section-head">
          <h2>কম স্টকের পণ্য</h2>
          <Link className="muted" href="/app/products">
            ইনভেন্টরি
          </Link>
        </div>
        {low.length ? (
          low.map((p) => (
            <div className="alert-row" key={p.id}>
              <span>{p.name}</span>
              <span className="badge warn">
                {cash(p.stockQty)} / ন্যূনতম {cash(p.minStockLevel)} {p.unit}
              </span>
            </div>
          ))
        ) : (
          <Empty text="কম স্টকের পণ্য নেই" />
        )}
      </Card>
    </>
  );
}
