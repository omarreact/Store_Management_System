# দোকান হিসাব — Grocery Store Management

An offline-first Bangla grocery / mudi dokan manager built with Next.js App Router, TypeScript, Tailwind CSS, Dexie (IndexedDB), Zustand, React Hook Form + Zod, and jsPDF. Your browser database is the live source of truth. No login or server database is required.

## Architecture proposal

- **Local-first data:** `db/database.ts` defines Dexie tables and indexes. All product, sale, purchase, party, ledger and stock operations write to IndexedDB first.
- **Business rules:** `lib/store-service.ts` wraps sales and purchases in IndexedDB transactions so stock movements, records, dues, and queued backup jobs stay consistent.
- **UI:** Next.js routes are thin wrappers around reusable sections in `components/store-app.tsx`; navigation, layout, form controls and state are reusable.
- **State:** Zustand stores POS cart and online/offline status; Dexie live queries keep rendered lists current.
- **Backup:** JSON export/import is local. Google Sheets is optional backup/reporting; it is not used for live CRUD. When offline, writes queue in `syncQueue` and retry on reconnect.
- **PWA:** Web app manifest + service worker cache the app shell. Install from Chrome/Edge's install control after the first online visit. IndexedDB data stays on the installed browser profile.

## Folder structure

```text
app/                  App Router pages, global styles, metadata
components/            Shared UI, providers, store modules
  store-app.tsx         Dashboard, products, POS, parties, purchases, reports, settings
  ui.tsx                Reusable buttons, cards, fields, titles
  providers.tsx         Online/offline listener and service worker registration
db/database.ts          Dexie schema and IndexedDB instance
lib/store-service.ts    Atomic stock, sale, purchase, due and adjustment operations
lib/sheets.ts           JSON backup and retry queue
lib/google-sheets.ts    Google OAuth, spreadsheet create/selection, snapshot/restore
lib/validation.ts       Zod product and party schemas
stores/app-store.ts     Zustand cart and connection state
types/index.ts          Shared domain types
public/                 PWA manifest, service worker, icons
```

## Run locally

Requirements: Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Production build: `npm run build && npm start`.

## Google Sheets OAuth setup

1. In Google Cloud Console, create/select a project and enable **Google Sheets API**.
2. Configure the OAuth consent screen for the shop account.
3. Create an OAuth **Web application** client ID. Add `http://localhost:3000` and your deployed app origin (for example `https://your-domain.example`) under **Authorized JavaScript origins**. No client secret belongs in this browser-only application.
4. In **সেটিংস**, paste the client ID and save. Choose **Google অ্যাকাউন্ট সংযোগ** and authorize spreadsheet access.
5. Choose **নতুন Spreadsheet তৈরি** or paste an existing spreadsheet ID into settings. Use **Google Sheets-এ ব্যাকআপ** for a snapshot, or **Spreadsheet থেকে পুনরুদ্ধার** to replace local store tables from the selected spreadsheet.

OAuth access tokens remain in memory for the current browser session; reconnect after reload or token expiry. The Google Sheets data is a backup/reporting copy, not the live database. Restoring replaces the local products, sales, purchases, parties, ledger, stock movements, message logs, and settings, so keep a JSON backup first.

### Apps Script alternative (optional)

If you prefer an Apps Script Web App instead of OAuth, you can use the fallback endpoint. Create a spreadsheet and open **Extensions → Apps Script**.
2. Add the following script. It replaces each named tab with the latest backup snapshot.
3. Deploy as a **Web app**, execute as your account, and choose an access setting appropriate for your private shop. Copy the deployment URL.
4. In **সেটিংস**, paste the Web App URL into the Apps Script fallback field and save. The OAuth method above is preferred when you want spreadsheet creation/selection and restore.

```js
function doPost(e) {
  const body = JSON.parse(e.postData.contents || '{}');
  if (body.action !== 'backup' || !body.data) {
    return ContentService.createTextOutput(JSON.stringify({ok:false,error:'invalid payload'}))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.entries(body.data).forEach(([name, rows]) => {
    let sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    sheet.clearContents();
    if (!Array.isArray(rows) || rows.length === 0) return;
    const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
    sheet.getRange(1, 1, 1, columns.length).setValues([columns]);
    const values = rows.map(row => columns.map(key => {
      const value = row[key];
      return value && typeof value === 'object' ? JSON.stringify(value) : (value ?? '');
    }));
    sheet.getRange(2, 1, values.length, columns.length).setValues(values);
  });
  return ContentService.createTextOutput(JSON.stringify({ok:true, backedUpAt:new Date().toISOString()}))
    .setMimeType(ContentService.MimeType.JSON);
}
```

The Apps Script fallback provides one-way snapshots. OAuth mode supports creating a new spreadsheet, selecting an existing spreadsheet by ID, snapshot backup, and replacing local data from the spreadsheet. The Apps Script endpoint may be public depending on its deployment settings; protect sensitive customer financial data by choosing the most restrictive supported access configuration.

## Offline behavior and backup warning

After the first app load, core routes are cached for offline navigation. Product, sale, purchase and party records use IndexedDB, and the online indicator shows connection state. Google Sheets jobs remain queued if the connection drops. Browser/site data deletion, a lost device, or browser profile removal can erase the local database, so export regular JSON backups or configure the Sheets backup.

## Data model

| Table | Purpose |
| --- | --- |
| `products` | Names, barcode, category, unit, prices, quantity, low-stock level and expiry |
| `parties` | Customer/supplier identity and opening balance |
| `sales` / `purchases` | Immutable transaction snapshot and line items |
| `ledger` | Due, payment and opening balance records per party |
| `stockMovements` | Auditable sale, purchase, and manual stock changes |
| `messageLogs` | Customer reminder messages copied/launched from the ledger |
| `settings` | Shop profile, Google OAuth client ID/spreadsheet ID, optional Apps Script endpoint |
| `syncQueue` | Offline backup work to retry when online |
