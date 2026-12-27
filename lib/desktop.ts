/**
 * Bridge to the Windows app (Electron preload exposes window.pinstore). Undefined in a normal browser.
 * Keep this surface small: every method is a deliberate capability of the desktop shell.
 */
export type DesktopBackupFile = { name: string; size: number; modifiedAt: string };

export interface PinstoreDesktop {
  isDesktop: true;
  version: string;
  /** stable per-PC id (hash of the Windows machine GUID), never the raw GUID */
  deviceId(): Promise<string>;
  deviceName(): Promise<string>;
  openExternal(url: string): Promise<void>;
  license: { get(): Promise<unknown>; set(state: unknown): Promise<void> };
  backup: {
    folder(): Promise<string>;
    chooseFolder(): Promise<string | null>;
    openFolder(): Promise<void>;
    write(name: string, json: string, keep: number): Promise<{ path: string }>;
    list(): Promise<DesktopBackupFile[]>;
    read(name: string): Promise<string>;
  };
  /**
   * Google sign-in in the system browser (loopback + PKCE; Google blocks sign-in inside embedded apps).
   * interactive=false renews silently from the stored (OS-encrypted) refresh token, or returns null.
   */
  google: { getToken(interactive: boolean): Promise<{ access_token: string; expires_in: number } | null>; signOut(): Promise<void> };
}

declare global {
  interface Window {
    pinstore?: PinstoreDesktop;
  }
}

export const desktop = (): PinstoreDesktop | undefined => (typeof window !== 'undefined' ? window.pinstore : undefined);
export const isDesktop = () => Boolean(desktop()?.isDesktop);
