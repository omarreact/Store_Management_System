export type Unit = 'pcs' | 'kg' | 'g' | 'liter' | 'pack';
export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'due';
export type PartyType = 'customer' | 'supplier' | 'both';

export interface Product {
  id?: number;
  name: string;
  barcode: string;
  category: string;
  unit: Unit;
  purchasePrice: number;
  sellPrice: number;
  stockQty: number;
  minStockLevel: number;
  expiryDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Party {
  id?: number;
  name: string;
  phone: string;
  type: PartyType;
  openingBalance: number;
  notes?: string;
  createdAt: string;
}

export interface SaleLine {
  productId: number;
  name: string;
  quantity: number;
  unitPrice: number;
  purchasePrice: number; // actual FIFO cost of goods sold for this line
  lineDiscount: number;
}

export interface Sale {
  id?: number;
  receiptNo: string;
  customerId?: number;
  items: SaleLine[];
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  due: number;
  paymentMethod: PaymentMethod;
  createdAt: string;
  returnedAt?: string; // set when the whole sale was returned/cancelled
  returnReason?: string;
}

export interface PurchaseLine {
  productId: number;
  name: string;
  quantity: number;
  unitCost: number;
}

export interface Purchase {
  id?: number;
  supplierId?: number;
  items: PurchaseLine[];
  total: number;
  paid: number;
  due: number;
  createdAt: string;
}

export interface StockBatch {
  id?: number;
  productId: number;
  quantity: number; // remaining quantity in this batch
  unitCost: number;
  receivedAt: string; // ISO date — used for FIFO ordering
  expiryDate?: string;
  purchaseId?: number;
  note?: string;
}

export interface LedgerEntry {
  id?: number;
  partyId: number;
  kind: 'sale_due' | 'purchase_due' | 'payment_received' | 'payment_made' | 'opening_balance' | 'adjustment' | 'sale_return';
  amount: number;
  direction: 'receivable' | 'payable';
  note: string;
  referenceId?: number;
  createdAt: string;
}

export interface StockMovement {
  id?: number;
  productId: number;
  quantity: number;
  type: 'sale' | 'purchase' | 'adjustment' | 'return';
  note: string;
  createdAt: string;
}

export interface MessageLog {
  id?: number;
  partyId: number;
  message: string;
  createdAt: string;
}

export interface ShopSettings {
  id: 'shop';
  shopName: string;
  phone: string;
  address: string;
  currency: string;
  language: 'bn' | 'en';
  darkMode: boolean;
  sheetsEndpoint?: string;
  googleClientId?: string;
  spreadsheetId?: string;
  /** Upload a cloud copy automatically after changes (needs a selected spreadsheet). */
  autoBackup?: boolean;
}

export interface SyncJob {
  id?: number;
  action: string;
  payload: unknown;
  /** Time of the latest change this job stands for (ISO). */
  createdAt: string;
  attempts: number;
}

/** Automatic on-device safety snapshot (full JSON backup text). */
export interface AutoBackup {
  id?: number;
  createdAt: string;
  reason: 'daily' | 'pre-restore' | 'manual';
  bytes: number;
  json: string;
}
