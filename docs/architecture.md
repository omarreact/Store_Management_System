# Data model and architecture notes

## Core transaction rules

1. Dexie is the authoritative database; there is no remote dependency for CRUD.
2. Completing a sale validates each line against current stock inside one IndexedDB transaction, decrements quantities, records stock movements, stores the receipt and creates a customer receivable ledger entry for unpaid value.
3. Completing a purchase adds quantities and updates the current cost in one transaction, then records supplier payable for the unpaid amount.
4. Manual stock adjustment rejects any change that would make stock negative and records a movement row.
5. `syncQueue` contains backup work metadata. Current Sheets implementation sends an idempotent full snapshot, which naturally coalesces queued changes into the latest view.

## IndexedDB tables

`products`, `parties`, `sales`, `purchases`, `ledger`, `stockMovements`, `messageLogs`, `settings`, and `syncQueue` are defined in `db/database.ts`. Nested sale and purchase line items are immutable snapshots so later product edits do not rewrite historical receipts.
