import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mocks for everything tryCloudBackup touches, so the status logic can be tested on its own.
const state: { token: string; pending: number; lastSync: string; onRenew?: () => Promise<void>; onSync?: () => Promise<void> } = {
  token: '',
  pending: 1,
  lastSync: '2026-12-27T00:00:00.000Z',
};
vi.mock('@/db/database', () => ({ db: { syncQueue: { count: async () => state.pending } } }));
vi.mock('@/lib/backup', () => ({ ensureDailyAutoBackup: async () => {} }));
vi.mock('@/lib/folder-backup', () => ({ ensureDailyFolderBackup: async () => {} }));
vi.mock('@/lib/google-sheets', () => ({
  getGoogleAccessToken: () => state.token,
  silentGoogleReconnect: async () => {
    await state.onRenew?.();
    return '';
  },
}));
vi.mock('@/lib/sheets', () => ({ getLastSyncedAt: () => state.lastSync, syncBackup: async () => {
    await state.onSync?.();
  } }));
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

  it('stops asking to reconnect once Google is connected again', async () => {
    // Still needs-login from the previous test; the shop reconnects Google.
    state.token = 'fresh';
    await tryCloudBackup();
    expect(useAppStore.getState().sync.status).toBe('pending');
  });

  it('drops an old failure after a successful backup from elsewhere (e.g. Settings)', async () => {
    state.token = '';
    await tryCloudBackup(true); // needs-login again
    expect(useAppStore.getState().sync.status).toBe('needs-login');
    state.lastSync = new Date(Date.now() + 1000).toISOString(); // Settings page uploaded successfully
    await tryCloudBackup();
    expect(useAppStore.getState().sync.status).toBe('pending');
  });

  it('counts a backup that succeeded elsewhere while the failed attempt was still running', async () => {
    // During the (slow) silent renewal, the Settings page uploads successfully.
    state.onRenew = async () => {
      await new Promise((r) => setTimeout(r, 5));
      state.lastSync = new Date().toISOString();
      await new Promise((r) => setTimeout(r, 5));
    };
    await tryCloudBackup(true);
    expect(useAppStore.getState().sync.status).toBe('needs-login');
    state.onRenew = undefined;
    await tryCloudBackup();
    expect(useAppStore.getState().sync.status).toBe('pending');
  });

  it('keeps an upload error that happened after waiting for another tab\'s backup', async () => {
    state.token = 'valid';
    // While this tab waits for the cross-tab lock, another tab finishes a backup; then this upload fails.
    state.onSync = async () => {
      await new Promise((r) => setTimeout(r, 5));
      state.lastSync = new Date().toISOString();
      await new Promise((r) => setTimeout(r, 5));
      throw new Error('quota exceeded');
    };
    await tryCloudBackup(true);
    expect(useAppStore.getState().sync.status).toBe('error');
    state.onSync = undefined;
    await tryCloudBackup(); // inside the retry backoff
    expect(useAppStore.getState().sync.status).toBe('error');
  });
});
