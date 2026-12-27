# Data model and architecture notes

## Core transaction rules

1. Dexie is the authoritative database; there is no remote dependency for CRUD.
2. Completing a sale validates each line against current stock inside one IndexedDB transaction, decrements quantities, records stock movements, stores the receipt and creates a customer receivable ledger entry for unpaid value.
3. Completing a purchase adds quantities and updates the current cost in one transaction, then records supplier payable for the unpaid amount.
4. Manual stock adjustment rejects any change that would make stock negative and records a movement row.
5. `syncQueue` holds ONE coalesced "something changed" row, written inside the same transaction as the change. Backups are idempotent full snapshots, so one row is enough and the queue cannot grow. An upload deletes only rows older than the moment it read the data, so a sale made during an upload is never lost.
6. Stock is only ever changed together with its FIFO batches and a stock movement (sale, purchase, return, manual adjustment, or an edit of the stock field in the product form). `reconcileStock()` repairs any drift (restored backups, legacy data).
7. Money is rounded to 2 decimals and quantities to 3 at every step; receipt numbers are `S-YYMMDD-NNNN`, sequential per local day, allocated inside the sale transaction.
8. "Today" is the local calendar day (`localDay`), never `toISOString().slice(0, 10)` (that is UTC: wrong for 6 hours a day in Bangladesh).

## Backups and restore

`lib/backup.ts` owns the file format (`schemaVersion` 2; v1 files still restore). A file is validated before anything is touched, a snapshot of the current data is saved first (`autoBackups` table), replacement is one transaction, and stock batches are reconciled afterwards. The same path is used by JSON restore, snapshot restore and Google Sheets restore.

## Service worker

Network-first for pages and data, cache-first for `/_next/static/*` (hashed), precache of all routes plus the assets they reference on install, old caches deleted on activate. Works on a domain root and on a GitHub Pages sub-path.

## IndexedDB tables

`products`, `parties`, `sales`, `purchases`, `ledger`, `stockMovements`, `stockBatches`, `messageLogs`, `settings`, `syncQueue` and `autoBackups` (v3) are defined in `db/database.ts`. Nested sale and purchase line items are immutable snapshots so later product edits do not rewrite historical receipts.
