'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ArrowUpFromLine, Copy, Hourglass, Banknote, BarChart3, Boxes, ChevronRight, Users, Plus } from 'lucide-react';
import { db } from '@/db/database';
import { localDay, taka as money } from '@/lib/money';
import { expiringSoon, restockSuggestions, restockText } from '@/lib/insights';
import { getSettings } from '@/lib/store-service';
import { Card, Empty, PageTitle } from '@/components/ui';
import { cash, pageInfo, Stat, greeting } from './shared';

export function Dashboard() {
  const products = useLiveQuery(() => db.products.toArray(), []) ?? [];
  const sales = (useLiveQuery(() => db.sales.toArray(), []) ?? []).filter((s) => !s.returnedAt);
  const parties = useLiveQuery(() => db.parties.toArray(), []) ?? [];
  const ledger = useLiveQuery(() => db.ledger.toArray(), []) ?? [];

  // Derived stats recompute on every render when live data changes
  // Local calendar day: the UTC date is wrong for six hours every day in Bangladesh (UTC+6).
  const today = localDay(new Date());
  const todaySales = sales.filter((s) => localDay(s.createdAt) === today);
  const revenue = todaySales.reduce((n, s) => n + s.total, 0);
  const todayDue = todaySales.reduce((n, s) => n + (s.due || 0), 0);
  const due = ledger
    .filter((e) => e.direction === 'receivable')
    .reduce((n, e) => n + (['sale_due', 'opening_balance', 'adjustment'].includes(e.kind) ? e.amount : -e.amount), 0);
  const low = products.filter((p) => p.stockQty <= p.minStockLevel);
  const restock = restockSuggestions(products, sales);
  const expiring = expiringSoon(products);
  const [copied, setCopied] = useState(false);
  async function copyList() {
    const shop = (await getSettings()).shopName;
    await navigator.clipboard?.writeText(restockText(shop, restock)).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }
  const latest = [...sales].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5);

  return (
    <>
      <PageTitle
        title={`${greeting()}!`}
        subtitle={pageInfo.dashboard[1]}
        action={
          <Link href="/app/pos" className="btn">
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
            <Link href="/app/reports">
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
            <h2>কেনার তালিকা</h2>
            {restock.length > 0 ? (
              <button className="btn secondary small" onClick={() => void copyList()}>
                <Copy size={14} /> {copied ? 'কপি হয়েছে' : 'তালিকা কপি'}
              </button>
            ) : (
              <Link href="/app/products">পণ্য দেখুন</Link>
            )}
          </div>
          {restock.length ? (
            restock.slice(0, 6).map(({ product: p, suggestQty, daysLeft }) => (
              <div className="alert-row" key={p.id}>
                <div>
                  <b>{p.name}</b>
                  <div className="muted" style={{ fontSize: 12 }}>
                    স্টক {cash(p.stockQty)} {p.unit}
                    {daysLeft !== null && p.stockQty > 0 ? ` · আর ~${cash(Math.max(1, Math.round(daysLeft)))} দিন চলবে` : ''}
                  </div>
                </div>
                <span className="badge warn">কিনুন {cash(suggestQty)} {p.unit}</span>
              </div>
            ))
          ) : (
            <Empty text="কম স্টকের পণ্য নেই — সব ঠিক আছে।" />
          )}
          {restock.length > 6 && <p className="muted" style={{ fontSize: 12, margin: '10px 0 0' }}>আরও {cash(restock.length - 6)}টি পণ্য — "তালিকা কপি" চাপলে সব পাবেন।</p>}
        </Card>
        {expiring.length > 0 && (
          <Card>
            <div className="section-head">
              <h2>
                <Hourglass size={17} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />
                মেয়াদ শেষ হচ্ছে
              </h2>
              <Link href="/app/products">পণ্য দেখুন</Link>
            </div>
            {expiring.slice(0, 6).map(({ product: p, daysLeft }) => (
              <div className="alert-row" key={p.id}>
                <div>
                  <b>{p.name}</b>
                  <div className="muted" style={{ fontSize: 12 }}>মেয়াদ {p.expiryDate} · স্টক {cash(p.stockQty)} {p.unit}</div>
                </div>
                <span className={`badge ${daysLeft < 0 ? 'bad' : 'warn'}`}>{daysLeft < 0 ? 'মেয়াদোত্তীর্ণ' : daysLeft === 0 ? 'আজ শেষ' : `${cash(daysLeft)} দিন`}</span>
              </div>
            ))}
          </Card>
        )}
      </div>
    </>
  );
}
