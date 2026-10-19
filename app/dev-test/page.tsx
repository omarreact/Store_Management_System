'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, FlaskConical, XCircle } from 'lucide-react';
import { db } from '@/db/database';
import { encryptBackup, decryptBackup } from '@/lib/backup-crypto';
import { folderBackupSupported } from '@/lib/device-folder-backup';

type Result = { name: string; passed: boolean; details: string };

export default function DevelopmentTest() {
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);

  async function runTests() {
    setBusy(true);
    const next: Result[] = [];
    async function test(name: string, task: () => Promise<void>) {
      try { await task(); next.push({ name, passed: true, details: 'Passed' }); }
      catch (error) { next.push({ name, passed: false, details: error instanceof Error ? error.message : String(error) }); }
      setResults([...next]);
    }

    await test('IndexedDB opens and products can be read', async () => {
      await db.open();
      await db.products.count();
      await db.sales.count();
    });
    await test('AES-GCM encrypt/decrypt round-trip', async () => {
      const sample = '{"sample":"PIN Store developer test"}';
      const cipher = await encryptBackup(new Blob([sample]), 'pinstore-test-password-2026');
      const plain = await decryptBackup(cipher, 'pinstore-test-password-2026');
      if (await plain.text() !== sample) throw new Error('Plaintext mismatch.');
    });
    await test('Wrong password rejects recovery', async () => {
      const cipher = await encryptBackup(new Blob(['{"ok":true}']), 'pinstore-test-password-2026');
      try { await decryptBackup(cipher, 'incorrect-password'); }
      catch { return; }
      throw new Error('Incorrect password was accepted!');
    });
    await test('Failed transaction rolls back without changing products', async () => {
      const count = await db.products.count();
      try {
        await db.transaction('rw', db.products, async () => {
          await db.products.add({
            name: '__PINSTORE_QA_TEST__', barcode: '', category: 'QA', unit: 'pcs',
            purchasePrice: 0, sellPrice: 0, stockQty: 0, minStockLevel: 0,
            createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
          });
          throw new Error('QA_ROLLBACK');
        });
      } catch (error) {
        if (!(error instanceof Error) || error.message !== 'QA_ROLLBACK') throw error;
      }
      if (await db.products.count() !== count) throw new Error('Rollback left a product behind.');
    });
    setBusy(false);
  }

  const capabilities = [
    ['Internet connectivity (currently reported)', typeof navigator !== 'undefined' && navigator.onLine],
    ['Browser IndexedDB', typeof indexedDB !== 'undefined'],
    ['Web Crypto AES-GCM', typeof crypto !== 'undefined' && !!crypto.subtle],
    ['Offline app service worker', typeof navigator !== 'undefined' && 'serviceWorker' in navigator],
    ['Camera access API', typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia],
    ['Automatic folder backup API', folderBackupSupported()]
  ] as const;

  return (
    <main style={{ maxWidth: 780, margin: '0 auto', padding: '28px 16px 70px' }}>
      <Link href="/" className="btn secondary small" style={{ textDecoration: 'none' }}><ArrowLeft size={16}/> Return to PIN Store</Link>
      <div className="page-title space-top">
        <div><h1><FlaskConical size={25} style={{ display: 'inline', verticalAlign: 'middle' }}/> Development diagnostics</h1>
          <p>Local-only checks. No shop data is uploaded; test transaction data is rolled back.</p></div>
      </div>
      <section className="card">
        <h2 style={{ marginTop: 0 }}>Device capabilities</h2>
        {capabilities.map(([name, supported]) => <div className="alert-row" key={name}>
          <span>{name}</span><strong>{supported ? 'Available' : 'Unavailable'}</strong>
        </div>)}
        <p className="muted">Unavailable hardware APIs may require browser permissions or a native app. This does not test physical hardware.</p>
      </section>
      <section className="card space-top">
        <h2 style={{ marginTop: 0 }}>Automated browser smoke tests</h2>
        <button className="btn" disabled={busy} onClick={() => void runTests()}>{busy ? 'Testing…' : 'Run development tests'}</button>
        {results.map(result => <div key={result.name} className="alert-row">
          <span>{result.passed ? <CheckCircle2 size={16} color="#24724e" style={{ display: 'inline' }}/> : <XCircle size={16} color="#c44" style={{ display: 'inline' }}/>} {result.name}</span>
          <span className="muted" style={{ maxWidth: '45%', textAlign: 'right' }}>{result.details}</span>
        </div>)}
      </section>
      <p className="muted space-top">Important: a passed smoke test does not mean cloud backups, live device synchronization or native printer drivers are ready.</p>
    </main>
  );
}
