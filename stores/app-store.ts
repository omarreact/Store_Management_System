'use client';
import { create } from 'zustand';
import type { Product } from '@/types';

type CartRow = { product: Product; quantity: number };

export type SyncStatus = 'idle' | 'syncing' | 'ok' | 'pending' | 'error' | 'offline' | 'needs-login' | 'not-configured';
export type SyncState = { status: SyncStatus; lastSyncedAt?: string; error?: string };

type State = {
  online: boolean;
  cart: CartRow[];
  sync: SyncState;
  /** A newer version of the app was downloaded; show a "reload" banner. */
  updateReady: boolean;
  /** Browser storage could not be opened (private mode, blocked, full disk). */
  dbError?: string;
  setOnline: (online: boolean) => void;
  setSync: (sync: Partial<SyncState>) => void;
  setUpdateReady: (ready: boolean) => void;
  setDbError: (message?: string) => void;
  addToCart: (product: Product) => void;
  setQuantity: (id: number, quantity: number) => void;
  removeFromCart: (id: number) => void;
  clearCart: () => void;
};

export const useAppStore = create<State>((set) => ({
  online: true,
  cart: [],
  sync: { status: 'idle' },
  updateReady: false,
  dbError: undefined,
  setOnline: (online) => set({ online }),
  setSync: (sync) => set((s) => ({ sync: { ...s.sync, ...sync } })),
  setUpdateReady: (updateReady) => set({ updateReady }),
  setDbError: (dbError) => set({ dbError }),
  addToCart: (product) =>
    set((s) => {
      const found = s.cart.find((r) => r.product.id === product.id);
      return {
        cart: found
          ? s.cart.map((r) => (r.product.id === product.id ? { ...r, quantity: r.quantity + 1 } : r))
          : [...s.cart, { product, quantity: 1 }],
      };
    }),
  setQuantity: (id, quantity) => set((s) => ({ cart: s.cart.map((r) => (r.product.id === id ? { ...r, quantity } : r)) })),
  removeFromCart: (id) => set((s) => ({ cart: s.cart.filter((r) => r.product.id !== id) })),
  clearCart: () => set({ cart: [] }),
}));
