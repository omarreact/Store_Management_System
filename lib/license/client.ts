'use client';
/**
 * In-app licensing: 14-day trial, one-time activation, offline verification.
 *
 * State is kept in localStorage and, in the Windows app, also in a file in the app's data folder
 * (via the desktop bridge), so clearing browser storage inside the app does not reset the trial.
 * The shop's data is NEVER locked away: an expired trial still lets the owner download a full backup.
 */
import { LICENSE_API_BASE, TRIAL_DAYS, normalizeKey, verifyToken, type TokenPayload } from './shared';
import { desktop } from '@/lib/desktop';

const STORAGE_KEY = 'pinstore-license';
const DEVICE_KEY = 'pinstore-device-id';
const DAY = 86_400_000;
const RECHECK_EVERY_MS = 7 * DAY;

export type LicenseState = {
  key?: string;
  token?: string;
  trialStartedAt?: number;
  /** latest clock time we have seen: winding the PC clock back does not extend the trial */
  lastSeenAt?: number;
  lastCheckAt?: number;
  revoked?: boolean;
};

export type LicenseStatus =
  | { kind: 'licensed'; payload: TokenPayload; key: string }
  | { kind: 'trial'; daysLeft: number; endsAt: number }
  | { kind: 'expired' }
  | { kind: 'revoked' };

const readLocal = (): LicenseState => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as LicenseState;
  } catch {
    return {};
  }
};

/** Merge two copies: keep the earliest trial start, the latest clock reading, and any license we know of. */
function merge(a: LicenseState, b: LicenseState): LicenseState {
  const min = (x?: number, y?: number) => (x && y ? Math.min(x, y) : x || y);
  const max = (x?: number, y?: number) => (x && y ? Math.max(x, y) : x || y);
  return {
    key: a.key || b.key,
    token: a.token || b.token,
    trialStartedAt: min(a.trialStartedAt, b.trialStartedAt),
    lastSeenAt: max(a.lastSeenAt, b.lastSeenAt),
    lastCheckAt: max(a.lastCheckAt, b.lastCheckAt),
    revoked: a.revoked || b.revoked,
  };
}

export async function loadState(): Promise<LicenseState> {
  const fromDesktop = (await desktop()?.license.get().catch(() => null)) ?? {};
  return merge(readLocal(), fromDesktop as LicenseState);
}

export async function saveState(state: LicenseState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage blocked */
  }
  await desktop()?.license.set(state).catch(() => {});
}

export async function getDeviceId(): Promise<string> {
  const fromDesktop = await desktop()?.deviceId().catch(() => null);
  if (fromDesktop) return fromDesktop;
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      const bytes = crypto.getRandomValues(new Uint8Array(18));
      id = 'web-' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'web-unavailable-storage';
  }
}

async function deviceName(): Promise<string> {
  const fromDesktop = await desktop()?.deviceName().catch(() => null);
  if (fromDesktop) return fromDesktop;
  const ua = navigator.userAgent;
  return /Windows/.test(ua) ? 'Windows browser' : /Android/.test(ua) ? 'Android browser' : /Mac/.test(ua) ? 'Mac browser' : 'Browser';
}

/** Pure status calculation (exported for tests). */
export async function computeStatus(state: LicenseState, deviceId: string, now: number, publicKeyHex?: string): Promise<LicenseStatus> {
  if (state.revoked) return { kind: 'revoked' };
  if (state.token && state.key) {
    const payload = await verifyToken(state.token, publicKeyHex);
    if (payload && payload.dev === deviceId) return { kind: 'licensed', payload, key: state.key };
  }
  const start = state.trialStartedAt ?? now;
  const effectiveNow = Math.max(now, state.lastSeenAt ?? 0);
  const endsAt = start + TRIAL_DAYS * DAY;
  if (effectiveNow < endsAt) return { kind: 'trial', daysLeft: Math.max(1, Math.ceil((endsAt - effectiveNow) / DAY)), endsAt };
  return { kind: 'expired' };
}

/** Called on every app start: starts the trial on first run and refreshes the clock reading. */
export async function currentStatus(): Promise<LicenseStatus> {
  const now = Date.now();
  const state = await loadState();
  const next: LicenseState = { ...state, trialStartedAt: state.trialStartedAt ?? now, lastSeenAt: Math.max(now, state.lastSeenAt ?? 0) };
  await saveState(next);
  return computeStatus(next, await getDeviceId(), now);
}

async function api<T>(path: string, body: unknown): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(`${LICENSE_API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}

export async function activateKey(rawKey: string): Promise<LicenseStatus> {
  if (!navigator.onLine) throw new Error('লাইসেন্স চালু করতে একবার ইন্টারনেট সংযোগ লাগবে');
  const key = normalizeKey(rawKey);
  const deviceId = await getDeviceId();
  const { ok, data } = await api<{ token?: string; error?: string }>('/api/license/activate', {
    key,
    deviceId,
    deviceName: await deviceName(),
    appVersion: desktop()?.version ?? 'web',
  });
  if (!ok || !data.token) throw new Error(data.error || 'লাইসেন্স চালু করা যায়নি');
  const state = await loadState();
  const next = { ...state, key, token: data.token, revoked: false, lastCheckAt: Date.now() };
  const status = await computeStatus(next, deviceId, Date.now());
  if (status.kind !== 'licensed') throw new Error('সার্ভারের উত্তর যাচাই করা যায়নি — অ্যাপ আপডেট করুন');
  await saveState(next);
  return status;
}

/** Free this PC's seat (before moving to a new computer). Back to trial/expired afterwards. */
export async function deactivateThisDevice(): Promise<void> {
  const state = await loadState();
  if (!state.key) return;
  if (!navigator.onLine) throw new Error('লাইসেন্স সরাতে ইন্টারনেট সংযোগ লাগবে');
  const { ok, data } = await api<{ error?: string }>('/api/license/deactivate', { key: state.key, deviceId: await getDeviceId() });
  if (!ok) throw new Error(data.error || 'লাইসেন্স সরানো যায়নি');
  await saveState({ ...state, key: undefined, token: undefined });
}

/**
 * Quiet weekly re-check while online. Only a definite answer from the server changes anything:
 * no internet, a timeout or a server error leaves a working shop working.
 */
export async function recheckIfDue(force = false): Promise<LicenseStatus | null> {
  const state = await loadState();
  if (!state.key || !navigator.onLine) return null;
  if (!force && state.lastCheckAt && Date.now() - state.lastCheckAt < RECHECK_EVERY_MS) return null;
  try {
    const deviceId = await getDeviceId();
    const { data } = await api<{ status?: string; token?: string }>('/api/license/validate', { key: state.key, deviceId });
    let next: LicenseState = { ...state, lastCheckAt: Date.now() };
    if (data.status === 'active' && data.token) next = { ...next, token: data.token, revoked: false };
    else if (data.status === 'revoked') next = { ...next, token: undefined, revoked: true };
    else if (data.status === 'not_activated') next = { ...next, token: undefined };
    else return null; // unknown answer: change nothing
    await saveState(next);
    return computeStatus(next, deviceId, Date.now());
  } catch {
    return null;
  }
}

export const BUY_URL = `${LICENSE_API_BASE}/pricing`;

export function openBuyPage() {
  const d = desktop();
  if (d) void d.openExternal(BUY_URL);
  else window.open(BUY_URL, '_blank', 'noopener');
}
