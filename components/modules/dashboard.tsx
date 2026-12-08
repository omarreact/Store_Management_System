'use client';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ArrowUpFromLine, Banknote, BarChart3, Boxes, ChevronRight, Users, Plus } from 'lucide-react';
import { db } from '@/db/database';
import { taka as money } from '@/lib/money';
import { Card, Empty, PageTitle } from '@/components/ui';
import { cash, pageInfo, Stat, greeting } from './shared';

export function Dashboard() {
  const products = useLiveQuery(() => db.products.toArray(), []) ?? [];
  const sales = (useLiveQuery(() => db.sales.toArray(), []) ?? []).filter((s) => !s.returnedAt);
  const parties = useLiveQuery(() => db.parties.toArray(), []) ?? [];
  const ledger = useLiveQuery(() => db.ledger.toArray(), []) ?? [];

  // Derived stats recompute on every render when live data changes
  const today = new Date().toISOString().slice(0, 10);
  const todaySales = sales.filter((s) => s.createdAt.slice(0, 10) === today);
  const revenue = todaySales.reduce((n, s) => n + s.total, 0);
  const todayDue = todaySales.reduce((n, s) => n + (s.due || 0), 0);
  const due = ledger
    .filter((e) => e.direction === 'receivable')
    .reduce((n, e) => n + (['sale_due', 'opening_balance', 'adjustment'].includes(e.kind) ? e.amount : -e.amount), 0);
  const low = products.filter((p) => p.stockQty <= p.minStockLevel);
  const latest = [...sales].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);

  return (
    <>
      <PageTitle
        title={`${greeting()}!`}
        subtitle={pageInfo.dashboard[1]}
        action={
          <Link href="/pos" className="btn">
            <Plus size={17} />
            নতুন বিক্রয়
          </Link>
        }
      />
      <div className="stats-grid">
        <Stat label="আজকের বিক্রয়" value={money(revenue)} hint={`${cash(todaySales.length)} টি বিক্রয়`} icon={Banknote} />
        <Stat label="আজকের বাকি" value={money(todayDue)} hint="আজকের বিক্রয়ের বাকি" icon={ArrowUpFromLine} />
        <Stat label="মোট পণ্য" value={cash(products.length)} hint={`${cash(low.length)} টি পণ্য কম স্টকে`} icon={Boxes} />
        <Stat label="গ্রাহকের পাওনা" value={money(Math.max(0, due))} hint={`${cash(parties.length)} জন পার্টি`} icon={Users} />
      </div>
      <div className="dash-grid">
        <Card>
          <div className="section-head">
            <h2>সাম্প্রতিক বিক্রয়</h2>
            <Link href="/reports">
              সব রিপোর্ট <ChevronRight size={14} style={{ display: 'inline', verticalAlign: 'middle' }} />
            </Link>
          </div>
          {latest.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>রসিদ</th>
                    <th>সময়</th>
                    <th>মোট</th>
                    <th>বাকি</th>
                  </tr>
                </thead>
                <tbody>
                  {latest.map((s) => (
                    <tr key={s.id}>
                      <td>{s.receiptNo}</td>
                      <td>{new Date(s.createdAt).toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' })}</td>
                      <td>{money(s.total)}</td>
                      <td>{s.due ? money(s.due) : <span className="badge good">পরিশোধিত</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty text="এখনো কোনো বিক্রয় নেই। POS থেকে প্রথম বিক্রয়টি করুন।" />
          )}
        </Card>
        <Card>
          <div className="section-head">
            <h2>স্টক সতর্কতা</h2>
            <Link href="/products">পণ্য দেখুন</Link>
          </div>
          {low.length ? (
            low.slice(0, 6).map((p) => (
              <div className="alert-row" key={p.id}>
                <div>
                  <b>{p.name}</b>
                  <div className="muted" style={{ fontSize: 12 }}>
                    সর্বনিম্ন স্টক {cash(p.minStockLevel)} {p.unit}
                  </div>
                </div>
                <span className="badge warn">
                  {cash(p.stockQty)} {p.unit}
                </span>
              </div>
            ))
          ) : (
            <Empty text="কম স্টকের পণ্য নেই — সব ঠিক আছে।" />
          )}
        </Card>
      </div>
    </>
  );
}
