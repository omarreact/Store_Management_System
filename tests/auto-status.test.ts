import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mocks for everything tryCloudBackup touches, so the status logic can be tested on its own.
const state = { token: '', pending: 1 };
vi.mock('@/db/database', () => ({ db: { syncQueue: { count: async () => state.pending } } }));
vi.mock('@/lib/backup', () => ({ ensureDailyAutoBackup: async () => {} }));
vi.mock('@/lib/folder-backup', () => ({ ensureDailyFolderBackup: async () => {} }));
vi.mock('@/lib/google-sheets', () => ({
  getGoogleAccessToken: () => state.token,
  silentGoogleReconnect: async () => '',
}));
vi.mock('@/lib/sheets', () => ({ getLastSyncedAt: () => '2026-12-27T00:00:00.000Z', syncBackup: async () => {} }));
vi.mock('@/lib/store-service', () => ({
  getSettings: async () => ({ spreadsheetId: 'sheet-1', autoBackup: true }),
  reconcileStock: async () => {},
}));

const { tryCloudBackup } = await import('@/lib/auto');
const { useAppStore } = await import('@/stores/app-store');

describe('cloud backup status', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  });

  it('keeps asking to reconnect Google inside the minimum gap instead of saying "pending"', async () => {
    // A successful upload starts the 2-minute minimum gap.
    state.token = 'valid';
    await tryCloudBackup(true);
    expect(useAppStore.getState().sync.status).toBe('ok');

    // The token expires and a forced backup cannot renew it.
    state.token = '';
    await tryCloudBackup(true);
    expect(useAppStore.getState().sync.status).toBe('needs-login');

    // The next automatic tick, still inside the gap, must not hide the problem.
    await tryCloudBackup();
    expect(useAppStore.getState().sync.status).toBe('needs-login');
  });
});
