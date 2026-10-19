# PIN Store public release and data safety roadmap

Status: Architecture proposal and web-install foundation. NOT a completed native or cloud-sync release.

## Distribution

- **Web:** Continue using the existing Next.js PWA at the official HTTPS domain. /install provides device-specific installation instructions. Do not claim a signed installer is available before one has been built and signed.
- **Android:** PWA immediately; package a signed APK/AAB with Capacitor or Tauri after peripheral QA. Download signed APKs via the official site, with SHA-256 checksums and safe update delivery.
- **iPhone/iPad:** Safari Add to Home Screen for no-app-store distribution. A true IPA/App Store release requires Apple signing, program enrollment and review where applicable.
- **Windows:** PWA in Chrome/Edge; later a signed MSI/MSIX or Tauri installer for broader peripheral access.
- **macOS:** Browser-installed PWA now; later signed/notarized DMG or native app.
- **Shared business logic:** Keep one store domain model and UI modules; introduce platform adapters for camera, scanners, printing, storage and background work.

## Storage decision

WhatsApp and Telegram are NOT durable primary cloud databases for a public multi-tenant retail service. Telegram Bot Platform terms restrict external cloud-storage services; WhatsApp is a messaging API.

Use:
1. Local IndexedDB (Dexie) on web, with a migration path to encrypted SQLite for native releases.
2. Auth.js for secure identity and sessions (not as storage). Prefer passkeys or suitable OAuth; account recovery requires secure identity verification.
3. R2 for encrypted, immutable backup objects; D1 or other transactional DB for shop membership, backup metadata, device registration and authorization.
4. Telegram/WhatsApp as strictly opt-in customer notifications or user-initiated exports; no bot tokens in client code.

R2 free usage is account-wide, shared by every shop. Set per-shop quotas, upload rate limits, observability, retention and billing alarms before public launch.

## Backup protocol

1. Generate a unique random shop ID and immutable device ID. Do not use device-side incrementing record IDs as global IDs.
2. Package a versioned and validated snapshot with shopId, revision, deviceId, schemaVersion, timestamp, record counts, checksum and export format.
3. Encrypt client-side with authenticated encryption (AES-256-GCM), a random per-snapshot nonce, and a user-recoverable encryption key. Never log keys or embed server master secrets in mobile builds.
4. After internet becomes available, obtain a short-lived authorized upload URL. Upload ciphertext to a private R2 bucket. Confirm upload and hash server-side.
5. Only after successful durable acknowledgment, advance the device's last-backed-up revision and remove safely acknowledged queue entries.
6. Retain several immutable, recoverable versions. Verify backup restore in a separate temporary store before allowing an overwrite.
7. Show last successful backup, pending changes, errors and recovery-key status to the user.
8. Use foreground and online events to retry. PWA background sync is best effort and cannot promise continuous work while the app is closed.
9. Provide a user-controlled portable local backup, account deletion and data export. Prevent cross-shop access using authorization at every API.
10. Never cache authenticated API responses, tokens or business snapshots in the service-worker CacheStorage.

**Existing blockers:** `lib/sheets.ts` uses `mode: 'no-cors'` for a legacy Apps Script endpoint, cannot reliably verify acceptance, and clears the queue. Replace with a verifiable authenticated protocol before enabling automatic cloud backup. Existing Google Sheets logic is a temporary optional legacy path; do not delete users' backups during migration.

## Sync is not backup

Multiple live devices require a conflict-aware protocol separate from archival backups:
- Stable globally unique record IDs and per-shop authorization.
- Atomic transactions and idempotent operation IDs for sales, purchase, payment and stock movement.
- Server-side revision/sequence assignment and append-only event log; never use last-writer-wins for cash or inventory.
- Offline outbox + retry, conflict detection, device acknowledgment, and reconciliation tests.
- Define whether one device owns checkout or several devices sell concurrently. Reject overselling or account for provisional offline stock.
- Do not silently overwrite another device's work when restoring a backup.
- Offline guest/demo mode should not impersonate an authenticated shop.

## Peripherals and connectivity

| Peripheral | Web/PWA first | Native enhancement |
| --- | --- | --- |
| Camera barcode scan | Existing html5-qrcode | Camera plugin, autofocus/torch where supported |
| Wired USB scanner | USB HID keyboard-wedge scanner in focused POS input | Raw USB/serial adapter if required |
| Bluetooth scanner | HID keyboard-wedge pairing when supported by OS | BLE/Classic Bluetooth plugin with permissions |
| Receipt printing | Browser print and PDF | USB/serial/Bluetooth/network ESC/POS bridges |
| Cash drawer | Via compatible receipt printer, where supported | Device-specific ESC/POS commands |
| Label printer | Web print with suitable labels | Printer-specific driver integration |
| LAN/Wi-Fi printer | Browser print through installed OS printer | Native TCP/IPP integrations as appropriate |

Web Bluetooth/WebUSB are not consistently supported on iOS/Safari. For universal wired/wireless access, native wrappers and real-device testing are necessary.

## Public release checklist

- [x] Public web install page with platform-specific instructions (proposal branch)
- [x] PWA manifest identifies PIN Store and POS shortcuts (proposal branch)
- [x] Service worker excludes API/auth requests and updates navigations online-first (proposal branch)
- [ ] Build + end-to-end cross-browser offline route tests
- [ ] Cross-shop authentication, user onboarding and data isolation
- [ ] R2/D1 backup infrastructure and working restore test (including damaged/lost device scenarios)
- [ ] Rebuild syncQueue as durable, idempotent, verifiable cloud outbox
- [ ] Device enrollment, conflict-free multi-device operation
- [ ] Permissioned employee roles and audit log
- [ ] Android/iOS native builds with signing, device tests and release artifacts
- [ ] Windows/macOS native builds and peripheral compatibility matrix
- [ ] User-visible backup health and encryption key recovery
- [ ] Public security review, rate limits, monitoring, legal/privacy documents and support
- [ ] Production deployment and official domain mapping

## Additional suggested features

- Expiry alerts, low-stock reorder points, supplier purchase history and profit reports.
- Configurable quick checkout, offline returns/refunds and voids with manager approval.
- Staff PIN quick-unlock with role-based cashier permissions (not a substitute for real authentication).
- Multi-store ownership, shift close, cash reconciliation and audit exports.
- Bangla/English UI, BDT-first receipt formats, optional WhatsApp share and accessibility.
- Automatic local backup-download reminders when cloud sync is not configured.
