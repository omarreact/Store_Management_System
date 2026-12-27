'use client';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { KeyRound, ShoppingCart, Download, ShieldCheck, LogOut } from 'lucide-react';
import { activateKey, currentStatus, deactivateThisDevice, openBuyPage, recheckIfDue, type LicenseStatus } from '@/lib/license/client';
import { exportBackup } from '@/lib/backup';
import { toBn } from '@/lib/license/shared';
import { downloadBlob } from '@/lib/download';
import { localDay } from '@/lib/money';
import { Button, Card, Field, Input } from '@/components/ui';

type Listener = (s: LicenseStatus) => void;
const listeners = new Set<Listener>();
const publish = (s: LicenseStatus) => listeners.forEach((l) => l(s));

export function useLicense() {
  const [status, setStatus] = useState<LicenseStatus | null>(null);
  useEffect(() => {
    let alive = true;
    const l: Listener = (s) => alive && setStatus(s);
    listeners.add(l);
    void currentStatus().then(l);
    return () => {
      alive = false;
      listeners.delete(l);
    };
  }, []);
  return status;
}

/** The activation form, used on the lock screen and in Settings. */
export function ActivateForm({ compact = false }: { compact?: boolean }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      publish(await activateKey(key));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'লাইসেন্স চালু করা যায়নি');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="license-form">
      <Field label="লাইসেন্স কী (License key)">
        <Input
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="PIN-XXXXX-XXXXX-XXXXX-XXXXX"
          autoComplete="off"
          spellCheck={false}
          style={{ fontFamily: 'monospace', letterSpacing: 1 }}
          onKeyDown={(e) => e.key === 'Enter' && key.trim() && void submit()}
        />
      </Field>
      {error && <p className="banner error">{error}</p>}
      <div className="row-actions">
        <Button onClick={submit} disabled={busy || !key.trim()}>
          <KeyRound size={16} /> {busy ? 'চালু হচ্ছে…' : 'চালু করুন'}
        </Button>
        {!compact && (
          <Button variant="secondary" onClick={openBuyPage}>
            <ShoppingCart size={16} /> লাইসেন্স কিনুন
          </Button>
        )}
      </div>
      <p className="muted small">একবার ইন্টারনেট লাগবে; এরপর অফলাইনেও চলবে। একটি কী একটি কম্পিউটারে চলে।</p>
    </div>
  );
}

async function downloadAllData() {
  downloadBlob(`pinstore-backup-${localDay(new Date())}.json`, await exportBackup());
}

/** Wraps the shop app: trial banner while in trial, activation screen once it ends. Data export always works. */
export function LicenseGate({ children }: { children: ReactNode }) {
  const status = useLicense();

  // Weekly quiet re-check (catches refunds and keys moved to another PC). Never blocks the shop when offline.
  useEffect(() => {
    const run = () => void recheckIfDue().then((s) => s && publish(s));
    run();
    window.addEventListener('online', run);
    return () => window.removeEventListener('online', run);
  }, []);

  if (status && (status.kind === 'expired' || status.kind === 'revoked')) {
    return (
      <div className="license-lock">
        <Card className="license-card">
          <div className="license-head">
            <ShieldCheck size={28} />
            <div>
              <h1>{status.kind === 'revoked' ? 'লাইসেন্স বাতিল হয়েছে' : 'ফ্রি ট্রায়াল শেষ হয়েছে'}</h1>
              <p className="muted">
                {status.kind === 'revoked'
                  ? 'এই লাইসেন্সটি রিফান্ড বা অন্য কারণে বাতিল করা হয়েছে। সাহায্যের জন্য সাপোর্টে যোগাযোগ করুন।'
                  : 'PIN Store চালিয়ে যেতে একটি লাইসেন্স কিনে কী বসান। আপনার সব তথ্য এই কম্পিউটারেই নিরাপদ আছে।'}
              </p>
            </div>
          </div>
          <ActivateForm />
          <hr />
          <Button variant="secondary" onClick={downloadAllData}>
            <Download size={16} /> আমার সব তথ্য ডাউনলোড করুন (JSON ব্যাকআপ)
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <>
      {status?.kind === 'trial' && (
        <div className="trial-bar">
          <span>
            ফ্রি ট্রায়াল: আর <b>{toBn(status.daysLeft)}</b> দিন বাকি
          </span>
          <button className="btn small" onClick={openBuyPage}>
            লাইসেন্স কিনুন
          </button>
          <a className="trial-link" href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/app/settings/#license`}>
            কী আছে? চালু করুন
          </a>
        </div>
      )}
      {children}
    </>
  );
}

/** Settings card: shows the license, activates a key, or frees this PC's seat. */
export function LicensePanel() {
  const status = useLicense();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const remove = useCallback(async () => {
    if (!confirm('এই কম্পিউটার থেকে লাইসেন্স সরাবেন? এরপর কী-টি অন্য কম্পিউটারে চালু করা যাবে।')) return;
    setBusy(true);
    setMsg('');
    try {
      await deactivateThisDevice();
      publish(await currentStatus());
      setMsg('লাইসেন্স সরানো হয়েছে।');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'সরানো যায়নি');
    } finally {
      setBusy(false);
    }
  }, []);

  return (
    <Card className="space-top">
      <div className="section-head" id="license">
        <h2>লাইসেন্স</h2>
      </div>
      {!status && <p className="muted">লোড হচ্ছে…</p>}
      {status?.kind === 'licensed' && (
        <>
          <p className="banner">
            <span>
              ✅ লাইসেন্স চালু আছে · কী …{status.payload.tail}
              {status.payload.email ? ` · ${status.payload.email}` : ''}
            </span>
          </p>
          <Button variant="secondary" onClick={remove} disabled={busy}>
            <LogOut size={16} /> এই কম্পিউটার থেকে লাইসেন্স সরান (নতুন পিসিতে নিতে)
          </Button>
        </>
      )}
      {status?.kind === 'trial' && (
        <>
          <p className="muted">ফ্রি ট্রায়াল চলছে — আর {toBn(status.daysLeft)} দিন। লাইসেন্স কী থাকলে নিচে বসান।</p>
          <ActivateForm />
        </>
      )}
      {(status?.kind === 'expired' || status?.kind === 'revoked') && <ActivateForm />}
      {msg && <p className="muted">{msg}</p>}
    </Card>
  );
}
