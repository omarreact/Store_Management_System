import { db } from '@/db/database';
import { getSettings } from '@/lib/store-service';

export const BACKUP_REMINDER_DAYS = 7;

export async function markBackupDone(at = new Date()) {
  await db.settings.put({ ...(await getSettings()), lastBackupAt: at.toISOString() });
}

/** True when the shop has data and no backup was made in the last BACKUP_REMINDER_DAYS days. */
export function backupIsDue(lastBackupAt: string | undefined, hasData: boolean, now = new Date()) {
  if (!hasData) return false;
  if (!lastBackupAt) return true;
  return now.getTime() - new Date(lastBackupAt).getTime() > BACKUP_REMINDER_DAYS * 86_400_000;
}
