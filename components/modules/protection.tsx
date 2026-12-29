'use client';

import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CloudUpload, Download, History, RotateCcw, ShieldCheck } from 'lucide-react';
import { db } from '@/db/database';
import { autoBackupBlob, createAutoBackup, listAutoBackups, restoreAutoBackup } from '@/lib/backup';
import { tryCloudBackup } from '@/lib/auto';
import { downloadBlob } from '@/lib/download';
import { getSettings } from '@/lib/store-service';
import { useAppStore } from '@/stores/app-store';
import { Button, Card } from '@/components/ui';

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const kb = (n: number) => `${Math.max(1, Math.round(n / 1024))} KB`;
const reasonLabel = { daily: 'দৈনিক (স্বয়ংক্রিয়)', 'pre-restore': 'পুনরুদ্ধারের আগে', manual: 'হাতে নেওয়া' } as const;

/** Everything the app does by itself to keep the shop's data safe, in one place. */
export function Protection() {
  const settings = useLiveQuery(() => getSettings(), []);
  const snaps = useLiveQuery(() => listAutoBackups(), []) ?? [];
  const pending = useLiveQuery(() => db.syncQueue.count(), []) ?? 0;
  const sync = useAppStore((s) => s.sync);
  const [persisted, setPersisted] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted).catch(() => {});
  }, []);

  const configured = Boolean(settings?.spreadsheetId || settings?.sheetsEndpoint);
  const auto = settings?.autoBackup !== false;

  const cloudLine = !configured
    ? 'ক্লাউড ব্যাকআপ চালু নেই — উপরে Google অ্যাকাউন্ট সংযোগ করে একটি Spreadsheet বেছে নিন।'
    : sync.status === 'syncing'
      ? 'ব্যাকআপ চলছে…'
      : sync.status === 'needs-login'
        ? 'Google-এ আবার সংযোগ দরকার — উপরের "Google অ্যাকাউন্ট সংযোগ" চাপুন। (ব্যাকআপ অপেক্ষায় আছে)'
        : sync.status === 'error'
          ? `শেষ চেষ্টা ব্যর্থ: ${sync.error ?? ''} — অ্যাপ নিজে আবার চেষ্টা করবে।`
          : sync.status === 'offline'
            ? 'অফলাইন — ইন্টারনেট এলে নিজে ব্যাকআপ হবে।'
            : pending > 0
              ? 'নতুন পরিবর্তন আছে — কিছুক্ষণের মধ্যে নিজে ব্যাকআপ হবে।'
              : 'সব পরিবর্তন ব্যাকআপ হয়ে গেছে।';

  async function run(task: () => Promise<string | void>) {
    setBusy(true);
    try {
      setMsg((await task()) || '');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'কাজটি ব্যর্থ হয়েছে');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-top">
      <div className="section-head">
        <h2>
          <ShieldCheck size={18} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }} />
          স্বয়ংক্রিয় সুরক্ষা
        </h2>
      </div>
      {msg && <div className="toast" role="status">{msg}</div>}
      <div style={{ display: 'grid', gap: 14 }}>
        <div>
          <b>ক্লাউড ব্যাকআপ</b>
          <p className="muted" style={{ margin: '4px 0 8px' }}>{cloudLine}</p>
          {sync.lastSyncedAt && <p className="muted" style={{ fontSize: 13, margin: '0 0 8px' }}>শেষ সফল ব্যাকআপ: {when(sync.lastSyncedAt)}</p>}
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8 }}>
            <input
              type="checkbox"
              checked={auto}
              disabled={!settings}
              onChange={(e) => void db.settings.put({ ...settings!, autoBackup: e.target.checked })}
            />
            পরিবর্তনের পর নিজে নিজে ব্যাকআপ নিন
          </label>
          <Button className="secondary" disabled={busy || !configured} onClick={() => void run(async () => { return (await tryCloudBackup(true)) === 'busy' ? 'একটি ব্যাকআপ এখন চলছে — একটু পরে আবার দেখুন' : 'ব্যাকআপ চেষ্টা সম্পন্ন — অবস্থা উপরে দেখুন'; })}>
            <CloudUpload size={16} /> এখনই ব্যাকআপ
          </Button>
        </div>

        <div>
          <b>এই ডিভাইসের স্বয়ংক্রিয় স্ন্যাপশট</b>
          <p className="muted" style={{ margin: '4px 0 8px' }}>
            প্রতিদিন একটি কপি (শেষ ৭টি) রাখা হয়। ব্যাকআপ পুনরুদ্ধারের আগেও বর্তমান তথ্যের একটি কপি রাখা হয়, তাই ভুল ফাইল দিলেও তথ্য ফিরে পাওয়া যায়।
            {persisted === true && ' ব্রাউজার এই ডেটা স্থায়ীভাবে রাখার অনুমতি দিয়েছে।'}
            {persisted === false && ' ব্রাউজার জায়গা কম হলে এই ডেটা মুছে ফেলতে পারে — তাই ক্লাউড ব্যাকআপ চালু রাখুন।'}
          </p>
          <Button className="secondary small" disabled={busy} onClick={() => void run(async () => ((await createAutoBackup('manual')) ? 'স্ন্যাপশট রাখা হয়েছে' : 'রাখার মতো কোনো তথ্য নেই'))}>
            <History size={15} /> এখনই স্ন্যাপশট নিন
          </Button>
          {snaps.length > 0 && (
            <div className="table-wrap" style={{ marginTop: 10 }}>
              <table>
                <thead>
                  <tr><th>সময়</th><th>ধরন</th><th>আকার</th><th /></tr>
                </thead>
                <tbody>
                  {snaps.map((s) => (
                    <tr key={s.id}>
                      <td>{when(s.createdAt)}</td>
                      <td>{reasonLabel[s.reason]}</td>
                      <td>{kb(s.bytes)}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button className="btn secondary small" aria-label="ডাউনলোড" onClick={() => void run(async () => downloadBlob(`mudi-dokan-snapshot-${s.createdAt.slice(0, 16).replace(/[:T]/g, '-')}.json`, await autoBackupBlob(s.id!)))}>
                          <Download size={14} />
                        </button>{' '}
                        <button
                          className="btn secondary small"
                          disabled={busy}
                          onClick={() => {
                            if (!confirm(`${when(s.createdAt)}-এর স্ন্যাপশট থেকে পুনরুদ্ধার করবেন? বর্তমান তথ্যের একটি কপি আগে রাখা হবে।`)) return;
                            void run(async () => {
                              await restoreAutoBackup(s.id!);
                              return 'স্ন্যাপশট থেকে পুনরুদ্ধার হয়েছে';
                            });
                          }}
                        >
                          <RotateCcw size={14} /> পুনরুদ্ধার
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
