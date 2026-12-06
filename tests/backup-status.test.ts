import { describe, expect, it } from 'vitest';
import { backupIsDue } from '@/lib/backup-status';

const now = new Date('2026-12-07T00:00:00Z');
describe('backupIsDue', () => {
  it('is quiet for an empty shop', () => expect(backupIsDue(undefined, false, now)).toBe(false));
  it('is due when data exists and no backup was ever made', () => expect(backupIsDue(undefined, true, now)).toBe(true));
  it('is due after more than 7 days', () => expect(backupIsDue('2026-11-29T23:00:00Z', true, now)).toBe(true));
  it('is not due within 7 days', () => expect(backupIsDue('2026-12-02T00:00:00Z', true, now)).toBe(false));
});
