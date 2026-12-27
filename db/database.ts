import Dexie, { type EntityTable } from 'dexie';
import type {
  AutoBackup,
  LedgerEntry,
  MessageLog,
  Party,
  Product,
  Purchase,
  Sale,
  ShopSettings,
  StockBatch,
  StockMovement,
  SyncJob,
} from '@/types';

export class StoreDatabase extends Dexie {
  products!: EntityTable<Product, 'id'>;
  parties!: EntityTable<Party, 'id'>;
  sales!: EntityTable<Sale, 'id'>;
  purchases!: EntityTable<Purchase, 'id'>;
  ledger!: EntityTable<LedgerEntry, 'id'>;
  stockMovements!: EntityTable<StockMovement, 'id'>;
  stockBatches!: EntityTable<StockBatch, 'id'>;
  messageLogs!: EntityTable<MessageLog, 'id'>;
  syncQueue!: EntityTable<SyncJob, 'id'>;
  settings!: EntityTable<ShopSettings, 'id'>;
  autoBackups!: EntityTable<AutoBackup, 'id'>;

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
      settings: 'id',
    });

    // v2: add FIFO batch tracking
    this.version(2).stores({
      products: '++id, name, barcode, category, stockQty, expiryDate, updatedAt',
      parties: '++id, name, phone, type',
      sales: '++id, receiptNo, customerId, createdAt',
      purchases: '++id, supplierId, createdAt',
      ledger: '++id, partyId, kind, direction, createdAt, referenceId',
      stockMovements: '++id, productId, type, createdAt',
      stockBatches: '++id, productId, receivedAt, [productId+receivedAt]',
      messageLogs: '++id, partyId, createdAt',
      syncQueue: '++id, createdAt, attempts',
      settings: 'id',
    });

    // v3: automatic on-device safety snapshots
    this.version(3).stores({
      autoBackups: '++id, createdAt',
    });

    // Another tab upgraded the schema: release the connection so it is not blocked.
    this.on('versionchange', () => {
      this.close();
      if (typeof window !== 'undefined') window.location.reload();
    });
  }
}

export const db = new StoreDatabase();
