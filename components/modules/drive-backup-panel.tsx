'use client';

import { useCallback, useEffect, useState } from 'react';
import { Cloud, RefreshCw, ShieldCheck, UploadCloud, RotateCcw } from 'lucide-react';
import { getGoogleAccessToken } from '@/lib/google-sheets';
import { createDriveBackup, listDriveBackups, restoreDriveBackup, type DriveBackupFile } from '@/lib/google-drive-backup';
import { Button, Card, Field, Input } from '@/components/ui';

const LAST_BACKUP_KEY = 'mudi-drive-last-backup';

export function DriveBackupPanel() {
  const [password, setPassword] = useState('');
  const [files, setFiles] = useState<DriveBackupFile[]>([]);
  const [selected, setSelected] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const token = getGoogleAccessToken();

  const refresh = useCallback(async () => {
    const accessToken = getGoogleAccessToken();
    if (!accessToken) { setNotice('আগে Google অ্যাকাউন্ট সংযোগ করুন।'); return; }
    setBusy(true);
    try {
      const items = await listDriveBackups(accessToken);
      setFiles(items);
      setSelected((current) => current && items.some((item) => item.id === current) ? current : items[0]?.id ?? '');
      setNotice(items.length ? `${items.length}টি encrypted backup পাওয়া গেছে।` : 'এখনও কোনো Drive backup নেই।');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Backup history লোড হয়নি।'); }
    finally { setBusy(false); }
  }, []);

  const backup = useCallback(async (automatic = false) => {
    const accessToken = getGoogleAccessToken();
    if (!accessToken) { if (!automatic) setNotice('আগে Google অ্যাকাউন্ট সংযোগ করুন।'); return; }
    if (password.length < 12) { if (!automatic) setNotice('কমপক্ষে ১২ অক্ষরের backup password দিন।'); return; }
    setBusy(true);
    try {
      const file = await createDriveBackup(accessToken, password);
      localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString());
      setFiles((current) => [file, ...current.filter((item) => item.id !== file.id)]);
      setSelected(file.id);
      setNotice(automatic ? 'স্বয়ংক্রিয় দৈনিক Drive backup সম্পন্ন হয়েছে।' : 'Encrypted Google Drive backup সম্পন্ন হয়েছে।');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Drive backup ব্যর্থ হয়েছে।'); }
    finally { setBusy(false); }
  }, [password]);

  useEffect(() => {
    if (!token || password.length < 12) return;
    const maybeBackup = () => {
      const last = localStorage.getItem(LAST_BACKUP_KEY);
      if (!last || Date.now() - new Date(last).getTime() >= 24 * 60 * 60 * 1000) void backup(true);
    };
    maybeBackup();
    const timer = window.setInterval(maybeBackup, 30 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [token, password, backup]);

  return <Card className="space-top">
    <div className="section-head"><h2><Cloud size={18} style={{display:'inline',verticalAlign:'middle',marginRight:8}}/>Google Drive encrypted backup</h2></div>
    <p className="muted">আপনার Google Drive-এর ব্যক্তিগত “Mudi Dokan Manager Backups” ফোল্ডারে encrypted backup রাখা হবে। Google-ও আপনার backup-এর plaintext দেখতে পারবে না। এই password হারালে backup restore করা যাবে না।</p>
    <div style={{display:'grid',gap:10}}>
      <Field label="Backup encryption password">
        <Input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="কমপক্ষে ১২ অক্ষর; নিরাপদে সংরক্ষণ করুন"/>
      </Field>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <Button disabled={busy || !token || password.length < 12} onClick={() => void backup()}><UploadCloud size={16}/>এখনই encrypted backup</Button>
        <Button className="secondary" disabled={busy || !token} onClick={() => void refresh()}><RefreshCw size={16}/>Backup history</Button>
      </div>
      {notice && <p className="muted" role="status" style={{margin:0}}>{notice}</p>}
      {files.length > 0 && <>
        <Field label="পুনরুদ্ধারের জন্য backup নির্বাচন">
          <select className="input" value={selected} onChange={(event) => setSelected(event.target.value)}>
            {files.map((file) => <option key={file.id} value={file.id}>{new Date(file.createdTime).toLocaleString('bn-BD')} · {file.name}</option>)}
          </select>
        </Field>
        <Button className="secondary" disabled={busy || !token || !selected || password.length < 12} onClick={() => {
          if (!window.confirm('বর্তমান দোকানের সব রেকর্ড নির্বাচিত backup দিয়ে প্রতিস্থাপন হবে। আগে একটি JSON backup ডাউনলোড করে রাখুন। চালিয়ে যাবেন?')) return;
          setBusy(true);
          void restoreDriveBackup(token, selected, password).then(() => setNotice('Google Drive backup সফলভাবে restore হয়েছে।'))
            .catch((error: unknown) => setNotice(error instanceof Error ? error.message : 'Restore ব্যর্থ হয়েছে।'))
            .finally(() => setBusy(false));
        }}><RotateCcw size={16}/>নির্বাচিত backup restore</Button>
      </>}
      <p className="muted" style={{fontSize:12,margin:0}}><ShieldCheck size={14} style={{display:'inline',verticalAlign:'middle',marginRight:5}}/>AES-256-GCM encryption · PBKDF2-SHA256 key derivation · প্রতিদিন সর্বোচ্চ একটি স্বয়ংক্রিয় backup (এই Settings backup panel খোলা ও সংযুক্ত থাকলে)।</p>
    </div>
  </Card>;
}
