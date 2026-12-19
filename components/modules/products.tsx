'use client';
import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Download, FileSpreadsheet, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { db } from '@/db/database';
import { adjustStock, deleteProduct, saveProduct } from '@/lib/store-service';
import { productSchema, type ProductInput } from '@/lib/validation';
import { productsToCsv, productTemplateCsv } from '@/lib/csv';
import { importProductsCsv } from '@/lib/product-import';
import { downloadText } from '@/lib/download';
import type { Product } from '@/types';
import { Button, Card, Empty, Field, Input, PageTitle } from '@/components/ui';
import { cash, pageInfo } from './shared';
import { taka as money } from '@/lib/money';

export function Products() {
  const items = useLiveQuery(() => db.products.orderBy('name').toArray(), []) ?? [];
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Product>();
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  async function importCsv(file?: File) {
    if (!file) return;
    setError('');
    setProblems([]);
    try {
      const r = await importProductsCsv(await file.text());
      setMsg(`CSV থেকে ${cash(r.added)}টি নতুন পণ্য যোগ ও ${cash(r.updated)}টি পণ্য হালনাগাদ হয়েছে` + (r.problems.length ? ` · ${cash(r.problems.length)}টি সারি বাদ গেছে` : ''));
      setProblems(r.problems.map((p) => `সারি ${p.line}: ${p.message}`));
    } catch (e) {
      setMsg('');
      setError(e instanceof Error ? e.message : 'CSV ইমপোর্ট ব্যর্থ');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const form = useForm<ProductInput>({
    resolver: zodResolver(productSchema),
    defaultValues: { name: '', barcode: '', category: 'অন্যান্য', unit: 'pcs', purchasePrice: 0, sellPrice: 0, stockQty: 0, minStockLevel: 5, expiryDate: '' },
  });

  const visible = items.filter((p) => `${p.name} ${p.barcode} ${p.category}`.toLowerCase().includes(query.toLowerCase()));

  function openEdit(p: Product) {
    setEditing(p);
    form.reset({ ...p, expiryDate: p.expiryDate ?? '' });
    setAdding(true);
    setError('');
  }

  async function submit(data: ProductInput) {
    setError('');
    try {
      await saveProduct({ ...data, expiryDate: data.expiryDate || undefined }, editing?.id);
      setError('');
      setMsg(editing ? 'পণ্য আপডেট হয়েছে' : 'নতুন পণ্য যোগ হয়েছে');
      setAdding(false);
      setEditing(undefined);
      form.reset();
    } catch (e) {
      setMsg('');
      setError(e instanceof Error ? e.message : 'পণ্য সংরক্ষণ ব্যর্থ');
    }
  }

  return (
    <>
      <PageTitle
        title={pageInfo.products[0]}
        subtitle={pageInfo.products[1]}
        action={
          <Button
            onClick={() => {
              form.reset();
              setEditing(undefined);
              setAdding(!adding);
              setError('');
            }}
          >
            <Plus size={17} />
            পণ্য যোগ করুন
          </Button>
        }
      />
      {msg && <div className="toast">{msg}</div>}
      {error && <div className="toast" style={{ background: '#fee2e2', color: '#b91c1c' }}>{error}</div>}

      {adding && (
        <Card className="space-bottom">
          <div className="section-head">
            <h2>{editing ? 'পণ্য সম্পাদনা' : 'নতুন পণ্য'}</h2>
            <button
              className="btn secondary small"
              onClick={() => {
                setAdding(false);
                setEditing(undefined);
                setError('');
              }}
            >
              <X size={15} /> বন্ধ
            </button>
          </div>
          <form onSubmit={form.handleSubmit(submit)}>
            <div className="form-grid">
              <Field label="পণ্যের নাম *">
                <Input {...form.register('name')} placeholder="যেমন: মিনিকেট চাল" />
              </Field>
              <Field label="বারকোড">
                <Input {...form.register('barcode')} placeholder="বারকোড লিখুন" />
              </Field>
              <Field label="ক্যাটাগরি">
                <Input {...form.register('category')} placeholder="চাল-ডাল" />
              </Field>
              <Field label="একক">
                <select className="input" {...form.register('unit')}>
                  <option value="pcs">পিস</option>
                  <option value="kg">কেজি</option>
                  <option value="g">গ্রাম</option>
                  <option value="liter">লিটার</option>
                  <option value="pack">প্যাকেট</option>
                </select>
              </Field>
              <Field label="ক্রয় মূল্য">
                <Input type="number" min="0" step="0.01" {...form.register('purchasePrice')} />
              </Field>
              <Field label="বিক্রয় মূল্য">
                <Input type="number" min="0" step="0.01" {...form.register('sellPrice')} />
              </Field>
              <Field label="বর্তমান স্টক">
                <Input type="number" min="0" step="0.01" {...form.register('stockQty')} />
              </Field>
              <Field label="সর্বনিম্ন স্টক">
                <Input type="number" min="0" step="0.01" {...form.register('minStockLevel')} />
              </Field>
              <Field label="মেয়াদ শেষ">
                <Input type="date" {...form.register('expiryDate')} />
              </Field>
            </div>
            {error && <p role="alert" style={{ color: '#b91c1c', fontWeight: 600 }}>{error}</p>}
            {form.formState.errors.name && <p className="muted">{form.formState.errors.name.message}</p>}
            <div className="form-actions">
              <Button type="submit">
                <Check size={16} />
                সংরক্ষণ
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <div className="toolbar">
          <div className="search" style={{ position: 'relative', flex: 1 }}>
            <Search size={16} style={{ position: 'absolute', left: 12, top: 12, color: '#89968d' }} />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="পণ্য বা বারকোড খুঁজুন..." style={{ paddingLeft: 36 }} />
          </div>
          <span className="badge">মোট {cash(items.length)} পণ্য</span>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => void importCsv(e.target.files?.[0])} />
          <Button className="secondary small" onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> CSV ইমপোর্ট
          </Button>
          <Button className="secondary small" disabled={!items.length} onClick={() => downloadText('products.csv', productsToCsv(items))}>
            <Download size={14} /> এক্সপোর্ট
          </Button>
        </div>
        {problems.length > 0 && (
          <div className="toast" role="alert" style={{ background: '#fff3df', color: '#7a4a0c' }}>
            {problems.slice(0, 8).map((p) => <div key={p}>{p}</div>)}
            {problems.length > 8 && <div>… আরও {cash(problems.length - 8)}টি</div>}
          </div>
        )}
        {visible.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>পণ্যের নাম</th>
                  <th>বারকোড</th>
                  <th>ক্যাটাগরি</th>
                  <th>ক্রয়</th>
                  <th>বিক্রয়</th>
                  <th>স্টক</th>
                  <th>কাজ</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <b>{p.name}</b>
                      {p.expiryDate && <div className="muted" style={{ fontSize: 11 }}>মেয়াদ: {p.expiryDate}</div>}
                    </td>
                    <td>{p.barcode || '—'}</td>
                    <td>{p.category}</td>
                    <td>{money(p.purchasePrice)}</td>
                    <td>{money(p.sellPrice)}</td>
                    <td>
                      <span className={`badge ${p.stockQty <= p.minStockLevel ? 'warn' : 'good'}`}>
                        {cash(p.stockQty)} {p.unit}
                      </span>
                    </td>
                    <td>
                      <button className="btn secondary small" onClick={() => openEdit(p)}>
                        সম্পাদনা
                      </button>{' '}
                      <button
                        className="btn secondary small"
                        onClick={() => {
                          const raw = prompt(`${p.name}: স্টকের পরিবর্তন লিখুন, যেমন +5 বা -2`);
                          if (raw) {
                            const amount = Number(raw);
                            if (Number.isFinite(amount) && amount !== 0)
                              void adjustStock(p.id!, amount, 'ম্যানুয়াল স্টক সমন্বয়')
                                .then(() => setMsg('স্টক সমন্বয় হয়েছে'))
                                .catch((e) => setMsg(e instanceof Error ? e.message : 'স্টক সমন্বয় ব্যর্থ'));
                          }
                        }}
                      >
                        স্টক
                      </button>{' '}
                      <button
                        className="btn danger small"
                        onClick={() => {
                          if (confirm('এই পণ্য মুছে ফেলবেন?'))
                            void deleteProduct(p.id!).catch((e) => setMsg(e instanceof Error ? e.message : 'পণ্য মুছতে ব্যর্থ'));
                        }}
                        aria-label="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div>
            <Empty text="কোনো পণ্য নেই। একটি একটি করে যোগ করুন, অথবা Excel/CSV থেকে একসাথে ইমপোর্ট করুন।" />
            <div style={{ textAlign: 'center', marginTop: 10 }}>
              <Button className="secondary small" onClick={() => downloadText('products-template.csv', productTemplateCsv())}>
                <FileSpreadsheet size={14} /> নমুনা CSV ডাউনলোড
              </Button>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
