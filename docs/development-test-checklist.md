# PIN Store — development test checklist

**Target:** `feat/public-install-and-offline-hardening` PR #3. This is a **development preview**, not a public multi-tenant release. Keep production `main` unchanged until QA and security review.

## Starting the test

1. Open the successful **pin-store** Vercel Preview deployment associated with the PR. Deployment Protection may require authorized Vercel access.
2. Visit `/dev-test` and click **Run development tests**. Record the status of IndexedDB, crypto round-trip, bad-password rejection and transaction rollback.
3. Visit `/install`. Follow the correct Android / iPhone / Windows / Mac PWA instructions.
4. Use a **fresh browser profile**, test shop, or spare device. Do not import an actual business ledger into an unreviewed preview.

## Cross-device manual matrix

| Test | Android Chrome | iPhone Safari | Windows Chrome/Edge | macOS Safari/Chrome |
| --- | --- | --- | --- | --- |
| Open responsive dashboard, POS, products | Required | Required | Required | Required |
| PWA Add to Home Screen / Install | Required | Required | Required | Required |
| Create product with barcode | Required | Required | Required | Required |
| Scan barcode using camera and add product | Required | Required | If camera exists | If camera exists |
| USB / Bluetooth keyboard-wedge scanner | With compatible pairing / OTG | If OS HID pairing works | Required with test hardware | If OS HID pairing works |
| Offline: load cached POS, sell saved product, reload | Required | Required | Required | Required |
| Encrypted backup download and restore | Required | Required | Required | Required |
| Wrong recovery password rejected without data loss | Required | Required | Required | Required |
| Automatic folder backup | Browser dependent | Not supported by Safari | Required for Chromium | Chrome when supported |
| Print browser receipt | Required where printer available | Required where printer available | Required | Required |
| Restore after simulated device/profile replacement | Required | Required | Required | Required |

### Offline sale scenario

1. While online, create a test product (barcode e.g. `8900000000012`), stock quantity 10, price ৳50.
2. Open POS while online once, then disconnect network or use DevTools offline.
3. Scan or enter barcode, sell quantity 2 and check local stock is 8.
4. Reload the offline POS; verify the sale and stock stay consistent.
5. Reconnect. Confirm the app reports online; this does **not** mean any cloud backup succeeded.

### Backup and restore scenario

1. In Settings > Encrypted backup, enter a **test-only** 12+ character password and confirm it.
2. Download the encrypted JSON file. Never upload real customer data to issue trackers.
3. Reopen the backup with the wrong password; verify rejection.
4. Use the correct password and review table counts.
5. Confirm restore only on a *test* profile; verify stock, transactions and balances.
6. On Chrome/Edge, choose a test backup folder, grant permission, click Backup now, and enable automatic backups for the current tab. Confirm saved filenames and seven-version retention.
7. Optional: choose a locally synchronized OneDrive/Dropbox folder and confirm the **third-party desktop client** uploads files. PIN Store cannot verify or guarantee that upload.

### Build and code checks

- `npm ci`
- `npm run typecheck`
- `npm run build`
- Confirm Vercel preview READY and PR CI success.
- Inspect service worker CacheStorage: no authenticated APIs, login responses, ledger JSON or credentials.
- Verify that older IndexedDB schema V1 upgrades to V2 without losing records.

## NOT included in this test release

- Public shop registration / Auth.js production identity
- Multi-shop isolation on a backend
- Automatic R2 cloud backups and recovery across iOS/Android while closed
- Real-time collaborative sales/stock reconciliation across devices
- Telegram / WhatsApp as cloud backup targets
- Signed Android APK, iOS IPA, Windows installer or macOS DMG
- Direct serial/ESC-POS transport and printer/cash-drawer drivers

Before a public multi-tenant rollout, implement the account backend, encrypted cloud sync transport, cross-device conflict resolution, device enrollment, quotas, audit logs, deletion/export paths, compliance pages and signed native packages. Do not represent a PWA preview as a native-store release.
