<p align="center"><img src="public/icons/pin-store.svg" width="96" alt="PIN Store logo"></p>

# PIN Store — দোকান হিসাব

**by [PINCODE IT](https://pincodeit.com)** · live at [store.pincodeit.com](https://store.pincodeit.com)

An offline-first Bangla grocery / mudi dokan manager built with Next.js App Router, TypeScript, Tailwind CSS, Dexie (IndexedDB), Zustand, React Hook Form + Zod, and jsPDF. The browser database is the live source of truth. No shop login or server database is required.

## Brand

| | |
|---|---|
| Name | **PIN Store** (Bangla: দোকান হিসাব), by PINCODE IT |
| Brand gradient | `#00E894` → `#00D5A3` → `#00B6B9` (PINCODE IT colours) |
| UI primary | `#0A7C74` (teal, readable white text on buttons); hover `#08635D` |
| Dark background | `#0B1716` |
| Fonts | Hind Siliguri (Bangla), Inter (Latin) |
| Logo | `public/icons/pin-store.svg` (hexagon + shopfront); inline in `components/brand-logo.tsx` |
| App icons | `public/icons/icon-*.png`, `maskable-*.png`, `apple-touch-icon.png`, `public/favicon.ico` |
| Share image | `public/og-image.png` (1200×630) |

## Architecture

- Local-first data: db/database.ts defines Dexie tables and indexes. Product, sale, purchase, party, ledger, and stock operations write to IndexedDB first.
- Business rules: lib/store-service.ts keeps stock, transaction, due, and queued backup work consistent in IndexedDB transactions.
- UI: Next.js routes are thin wrappers around reusable sections in components/store-app.tsx and components/modules/.
- State: Zustand holds the POS cart and online/offline state. Dexie live queries keep rendered lists current.
- Backup: JSON export/import is local. Google Sheets is optional backup/reporting; it is not the live database. Offline backup work queues and retries on reconnect.
- PWA: public/manifest.webmanifest and public/sw.js provide an installable app shell. Install from Chrome/Edge after the first online visit. IndexedDB data belongs to that browser profile. Pages are fetched network-first (a deploy reaches users on their next online visit; a banner offers a reload), hashed JS/CSS are cached forever, and every route is pre-cached so the first offline start works.

## What runs automatically

| What | When | Where |
| --- | --- | --- |
| Persistent-storage request (browser will not evict the data) | app start | lib/auto.ts |
| FIFO batch repair (`reconcileStock`) | app start, after every restore/import | lib/store-service.ts |
| On-device snapshot (last 7 daily kept) | once a day, on first start | lib/backup.ts |
| Safety snapshot of current data | before every restore (JSON, snapshot or Sheets) | lib/backup.ts |
| Cloud backup to Google Sheets | ~1 min after a change, when the network returns, when the tab is hidden; backs off 30s to 15 min on failure | lib/auto.ts |
| Silent Google token renewal (no pop-up) | before a cloud backup when the 1-hour token expired | lib/google-sheets.ts |
| Restock list + expiry alerts | dashboard, always current | lib/insights.ts |

Bulk product entry: Products > CSV import (Excel-friendly: Bangla/English headers, Bangla digits, comma/semicolon/tab). Existing products are matched by barcode or name and get prices updated but never their stock.

## Folder structure

    app/                   App Router routes and global styles
    components/            Shared UI, providers, and store modules
    db/database.ts         Dexie schema and IndexedDB instance
    lib/store-service.ts   Atomic stock, sale, purchase, due, and adjustment operations
    lib/backup.ts          Backup file format, validation, restore, automatic snapshots
    lib/sheets.ts          Cloud upload (one at a time, race-free queue)
    lib/auto.ts            Background automation: storage, repair, snapshots, cloud backup
    lib/csv.ts, product-import.ts   CSV parsing and bulk product import
    lib/insights.ts        Restock suggestions and expiry alerts
    lib/google-sheets.ts   Google OAuth, Drive spreadsheet discovery, backup, and restore
    lib/validation.ts      Zod product and party schemas
    stores/app-store.ts    Zustand cart and connection state
    types/index.ts         Shared domain types
    public/                PWA manifest, service worker, and icons

## Run locally

Requires Node.js 20 or newer.

    npm install
    npm run dev

Open http://localhost:3000. For a production build, run npm run build then npm start.

## Google Sheets setup (one-time app setup)

Shop users only need to connect their Google account. The app then lists that account's spreadsheets so they can choose an existing backup or create a new one. They do not need to find a Spreadsheet ID, paste an Apps Script URL, or configure OAuth themselves.

An app administrator configures Google once:

1. In Google Cloud Console, select a project and enable both the Google Sheets API and Google Drive API.
2. Configure the OAuth consent screen. Add these scopes: spreadsheets read/write, Drive metadata read-only, and OpenID/email for showing the connected account.
3. Create an OAuth client ID for a Web application. Add http://localhost:3000 and the deployed app origin under Authorized JavaScript origins. Do not create or expose a client secret for this browser-only app.
4. Set NEXT_PUBLIC_GOOGLE_CLIENT_ID in the local .env.local file and in the Vercel project's Environment Variables for Preview and Production. Redeploy after changing it.
5. In the app's Settings, the shop owner chooses Google account connection. Their existing spreadsheets load automatically; they can select one, refresh the list, or create a new backup spreadsheet.

The Drive metadata permission is needed to find and display existing spreadsheets. Google Sheets data remains a backup/reporting copy, not the primary database. Access tokens stay in memory and expire; reconnect to Google after reloading the app or when Google reports an expired token.

Google restore replaces local product, sales, purchase, party, ledger, stock movement, message log, and settings data with the selected spreadsheet contents. Download a JSON backup before restoring.

### Optional legacy Apps Script backup

The advanced Settings section retains the old one-way Apps Script backup URL as a fallback for shops that already use it. New users should use Google account connection and the spreadsheet picker.

## Offline behavior and backup warning

After the first app load, core routes are cached for offline navigation. Product, sale, purchase, and party records use IndexedDB, and the online indicator shows connection state. Google Sheets operations need internet and remain queued when offline. Browser/site data deletion, a lost device, or browser profile removal can erase the local database, so export regular JSON backups or configure Sheets backup.

## Data model

| Table | Purpose |
| --- | --- |
| products | Names, barcode, category, unit, prices, quantity, low-stock level, and expiry |
| parties | Customer/supplier identity and opening balance |
| sales / purchases | Immutable transaction snapshot and line items |
| ledger | Due, payment, and opening balance records per party |
| stockMovements | Auditable sale, purchase, and manual stock changes |
| messageLogs | Customer reminder messages copied/launched from the ledger |
| settings | Shop profile and selected backup spreadsheet |
| syncQueue | Offline backup work to retry when online |

## Deploying (cPanel)

Pushing to `main` runs typecheck + tests, builds the static export and uploads it over FTPS (`.github/workflows/deploy-cpanel.yml`). Add a repository **variable** `SITE_URL` (e.g. `https://store.pincodeit.com`) to make every deploy end with a smoke test of the live site. `public/.htaccess` adds caching, compression and security headers and is safe on hosts missing those modules. If the domain is on Cloudflare, enable "Always Use HTTPS" there (the `.htaccess` deliberately does not force it, to avoid a redirect loop under Flexible SSL).

## Tests

    npm run check          # typecheck + tests
    TZ=Asia/Dhaka npm test # the suite is also run in UTC in CI; "today" must be right in both
