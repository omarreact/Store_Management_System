/**
 * Windows app only: a full backup file in a folder on the PC (default Documents\PIN Store Backups),
 * once a day and on demand. 30 files are kept. Survives a broken browser profile or a reinstall,
 * and can be copied to a USB stick or another PC.
 */
import { buildBackup, importBackupText } from '@/lib/backup';
import { desktop } from '@/lib/desktop';

const DAILY_AFTER_MS = 20 * 60 * 60 * 1000;
const KEEP = 30;

const stamp = (d = new Date()) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
};

export async function writeFolderBackup(reason: 'daily' | 'manual' = 'manual') {
  const d = desktop();
  if (!d) return null;
  const json = JSON.stringify(await buildBackup());
  return d.backup.write(`pinstore-${stamp()}${reason === 'manual' ? '-manual' : ''}.json`, json, KEEP);
}

/** Cheap to call often: writes only if the newest file is older than ~a day. */
export async function ensureDailyFolderBackup(): Promise<boolean> {
  const d = desktop();
  if (!d) return false;
  const [latest] = await d.backup.list();
  if (latest && Date.now() - new Date(latest.modifiedAt).getTime() < DAILY_AFTER_MS) return false;
  await writeFolderBackup('daily');
  return true;
}

export async function restoreFolderBackup(name: string) {
  const d = desktop();
  if (!d) throw new Error('শুধু Windows অ্যাপে');
  await importBackupText(await d.backup.read(name));
}
