import Dexie, { type EntityTable } from 'dexie';
import type { LedgerEntry, MessageLog, Party, Product, Purchase, Sale, ShopSettings, StockMovement, SyncJob } from '@/types';

export interface BackupTarget {
  id: 'local-folder';
  handle: FileSystemDirectoryHandle;
}

export class StoreDatabase extends Dexie {
  products!: EntityTable<Product, 'id'>;
  parties!: EntityTable<Party, 'id'>;
  sales!: EntityTable<Sale, 'id'>;
  purchases!: EntityTable<Purchase, 'id'>;
  ledger!: EntityTable<LedgerEntry, 'id'>;
  stockMovements!: EntityTable<StockMovement, 'id'>;
  messageLogs!: EntityTable<MessageLog, 'id'>;
  syncQueue!: EntityTable<SyncJob, 'id'>;
  settings!: EntityTable<ShopSettings, 'id'>;
  backupTargets!: EntityTable<BackupTarget, 'id'>;

  constructor() {
    super('MudiDokanDB');
    this.version(1).stores({
      products: '++id, name, barcode, category, stockQty, expiryDate, updatedAt',
      parties: '++id, name, phone, type',
      sales: '++id, receiptNo, customerId, createdAt',
      purchases: '++id, supplierId, createdAt',
      ledger: '++id, partyId, kind, direction, createdAt, referenceId',
      stockMovements: '++id, productId, type, createdAt',
      messageLogs: '++id, partyId, createdAt',
      syncQueue: '++id, createdAt, attempts',
      settings: 'id'
    });
    this.version(2).stores({ backupTargets: 'id' });
  }
}

export const db = new StoreDatabase();
