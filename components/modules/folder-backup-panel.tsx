'use client';
import { useCallback, useEffect, useState } from 'react';
import { FolderOpen, HardDrive, RotateCcw, Save } from 'lucide-react';
import { desktop, type DesktopBackupFile } from '@/lib/desktop';
import { restoreFolderBackup, writeFolderBackup } from '@/lib/folder-backup';
import { Button, Card } from '@/components/ui';

const when = (iso: string) => new Date(iso).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' });

/** Windows app only: the daily backup folder on this PC. */
export function FolderBackupPanel() {
  const d = desktop();
  const [folder, setFolder] = useState('');
  const [files, setFiles] = useState<DesktopBackupFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const refresh = useCallback(async () => {
    if (!d) return;
    setFolder(await d.backup.folder());
    setFiles(await d.backup.list());
  }, [d]);
  useEffect(() => void refresh(), [refresh]);
  if (!d) return null;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg('');
    try {
      await fn();
      setMsg(ok);
      await refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'কাজটি হয়নি');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-top">
      <div className="section-head">
        <h2>
          <HardDrive size={18} style={{ verticalAlign: -3 }} /> কম্পিউটারে ব্যাকআপ
        </h2>
      </div>
      <p className="muted">
        প্রতিদিন নিজে থেকে একটি পূর্ণ ব্যাকআপ এই ফোল্ডারে রাখা হয় (সর্বশেষ ৩০টি থাকে):
        <br />
        <b style={{ wordBreak: 'break-all' }}>{folder}</b>
      </p>
      <div className="row-actions" style={{ margin: '12px 0' }}>
        <Button onClick={() => run(() => writeFolderBackup('manual'), 'ব্যাকআপ রাখা হয়েছে')} disabled={busy}>
          <Save size={16} /> এখনই ব্যাকআপ নিন
        </Button>
        <Button variant="secondary" onClick={() => void d.backup.openFolder()}>
          <FolderOpen size={16} /> ফোল্ডার খুলুন
        </Button>
        <Button variant="secondary" onClick={() => run(() => d.backup.chooseFolder(), 'ফোল্ডার বদলানো হয়েছে')} disabled={busy}>
          ফোল্ডার বদলান (যেমন USB / OneDrive)
        </Button>
      </div>
      {msg && <p className="toast">{msg}</p>}
      {files.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ব্যাকআপ</th>
                <th>আকার</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {files.slice(0, 7).map((f) => (
                <tr key={f.name}>
                  <td>{when(f.modifiedAt)}</td>
                  <td>{Math.max(1, Math.round(f.size / 1024))} KB</td>
                  <td>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        if (!confirm('এই ব্যাকআপ দিয়ে বর্তমান সব তথ্য বদলে যাবে (আগে বর্তমান তথ্যের একটি কপি রাখা হবে)। চালিয়ে যাবেন?')) return;
                        void run(() => restoreFolderBackup(f.name), 'ব্যাকআপ থেকে তথ্য ফিরিয়ে আনা হয়েছে');
                      }}
                    >
                      <RotateCcw size={14} /> ফিরিয়ে আনুন
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
