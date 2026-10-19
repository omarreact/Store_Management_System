'use client';

import { useEffect, useState } from 'react';
import { CloudOff, Download, FolderOpen, HardDrive, LockKeyhole, ShieldCheck, Upload } from 'lucide-react';
import { decryptBackup, encryptBackup } from '@/lib/backup-crypto';
import {
  enableFolderAutoBackup, folderBackupSupported, getBackupFolder,
  lastFolderBackup, saveEncryptedFolderBackup, selectBackupFolder
} from '@/lib/device-folder-backup';
import { exportBackup, importBackup, inspectBackup } from '@/lib/sheets';
import { Button, Card, Field, Input } from '@/components/ui';

type Inspection = Awaited<ReturnType<typeof inspectBackup>>;

function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
}

export function SecureBackupPanel() {
  const [passphrase, setPassphrase] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [folder, setFolder] = useState<string | null>(null);
  const [folderSupported, setFolderSupported] = useState(false);
  const [auto, setAuto] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [pending, setPending] = useState<Blob | null>(null);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [ack, setAck] = useState(false);

  useEffect(() => {
    setFolderSupported(folderBackupSupported());
    void getBackupFolder().then(setFolder).catch(() => undefined);
    setLastSaved(lastFolderBackup());
    const onSaved = () => setLastSaved(lastFolderBackup());
    window.addEventListener('pinstore-backup-complete', onSaved);
    return () => window.removeEventListener('pinstore-backup-complete', onSaved);
  }, []);

  useEffect(() => {
    if (!auto || passphrase.length < 12 || !folder) return;
    return enableFolderAutoBackup(passphrase, error => setStatus(error));
  }, [auto, passphrase, folder]);

  async function run<T>(action: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    setStatus('');
    try { return await action(); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Backup operation failed.'); }
    finally { setBusy(false); }
  }

  function requirePasswordConfirmation() {
    if (passphrase.length < 12) throw new Error('Use at least 12 characters for your recovery password.');
    if (passphrase !== repeat) throw new Error('Backup password confirmation does not match.');
  }

  async function download() {
    await run(async () => {
      requirePasswordConfirmation();
      const encrypted = await encryptBackup(await exportBackup(), passphrase);
      downloadFile(encrypted, 'PINSTORE-encrypted-' + new Date().toISOString().slice(0, 10) + '.json');
      setStatus('Encrypted backup file created. Keep it and its password in separate safe places.');
    });
  }

  async function chooseFolder() {
    await run(async () => {
      requirePasswordConfirmation();
      const name = await selectBackupFolder();
      setFolder(name);
      setStatus('Folder selected. Cloud syncing depends on the folder sync software installed on this device.');
    });
  }

  async function saveFolderNow() {
    await run(async () => {
      requirePasswordConfirmation();
      const filename = await saveEncryptedFolderBackup(passphrase, true);
      setStatus('Saved and verified encrypted backup: ' + filename);
    });
  }

  async function openEncrypted(file?: File) {
    if (!file) return;
    setPending(null);
    setInspection(null);
    setAck(false);
    await run(async () => {
      const plain = await decryptBackup(file, passphrase);
      const details = await inspectBackup(plain);
      setPending(plain);
      setInspection(details);
      setStatus('Backup decrypted and validated. Review its contents before restoring.');
    });
  }

  async function restore() {
    if (!pending || !ack) return;
    await run(async () => {
      await importBackup(pending);
      setPending(null);
      setInspection(null);
      setAck(false);
      setAuto(false);
      setStatus('Restore completed. Verify products, sales and customer balances before using POS.');
    });
  }

  return (
    <Card className="space-top">
      <div className="section-head"><h2><LockKeyhole size={18} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 8 }} />Encrypted backup & recovery</h2></div>
      <p className="muted">Works without Google Sheets. This is a portable, password-encrypted backup. Remember your password: PIN Store cannot recover or reset it.</p>
      {status && <div className="toast" role="status">{status}</div>}
      <div className="two-col" style={{ alignItems: 'end' }}>
        <Field label="Backup recovery password (12+ characters)">
          <Input type="password" autoComplete="off" value={passphrase} onChange={event => { setPassphrase(event.target.value); setAuto(false); }} />
        </Field>
        <Field label="Confirm password for creating backups">
          <Input type="password" autoComplete="off" value={repeat} onChange={event => setRepeat(event.target.value)} />
        </Field>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
        <Button disabled={busy} onClick={() => void download()}><Download size={17} /> Download encrypted backup</Button>
        <label className="btn secondary" htmlFor="restore-encrypted-file">
          <Upload size={17} /> Open encrypted backup
          <input className="file-input" id="restore-encrypted-file" type="file" accept=".json" onChange={event => void openEncrypted(event.target.files?.[0])}/>
        </label>
      </div>
      {inspection && pending && (
        <div style={{ padding: 15, border: '1px solid var(--line)', borderRadius: 12, marginTop: 16 }}>
          <strong>Restore review</strong>
          <p className="muted">Backup date: {new Date(inspection.exportedAt).toLocaleString()}</p>
          <p className="muted">
            Products: {inspection.counts.products} · Sales: {inspection.counts.sales} · Purchases: {inspection.counts.purchases} · Customers/suppliers: {inspection.counts.parties}
          </p>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <input type="checkbox" checked={ack} onChange={event => setAck(event.target.checked)} />
            <span>I understand that restoring will replace all local shop records on this device.</span>
          </label>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <Button disabled={!ack || busy} onClick={() => void restore()}>Confirm restore</Button>
            <Button className="secondary" onClick={() => { setPending(null); setInspection(null); setAck(false); }}>Cancel</Button>
          </div>
        </div>
      )}
      <div style={{ borderTop: '1px solid var(--line)', marginTop: 20, paddingTop: 18 }}>
        <h3 style={{ marginTop: 0 }}><HardDrive size={18} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 8 }} />Automatic folder backup (supported browsers)</h3>
        <p className="muted">Choose a local folder, including a OneDrive/Dropbox-synced folder. Backups run approximately every 15 minutes while PIN Store is open and unlocked. Folder permission can expire and cloud syncing is managed by your operating system.</p>
        <p className="muted">Selected: {folder || 'None'} · Last backup: {lastSaved ? new Date(lastSaved).toLocaleString() : 'Not yet'}</p>
        {folderSupported ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Button className="secondary" disabled={busy} onClick={() => void chooseFolder()}><FolderOpen size={17} /> Choose backup folder</Button>
          <Button className="secondary" disabled={!folder || busy} onClick={() => void saveFolderNow()}><ShieldCheck size={17} /> Backup now</Button>
          <Button className="secondary" disabled={!folder || passphrase.length < 12} onClick={() => setAuto(value => !value)}>
            {auto ? 'Stop automatic backups' : 'Enable automatic backups this session'}
          </Button>
        </div> : <p className="muted"><CloudOff size={16} style={{ display: 'inline' }}/> This browser cannot write automatic folder backups. Use encrypted download and import instead.</p>}
        {auto && <p className="muted">Automatic local backups enabled until this tab closes or the password changes. If permission expires, use Backup now to reauthorize.</p>}
      </div>
    </Card>
  );
}
