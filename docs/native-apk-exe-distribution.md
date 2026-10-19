# PIN Store native distribution (Android APK + Windows EXE)

## What is standalone?

Both native targets use the **same exported Next.js 16/React/Dexie code** as the web POS. No Google Sheets, Vercel server, remote domain, Node server, or localhost TCP listener is required to open the app or record an offline sale.

- **Android:** Capacitor v8 bundles `out/` in the Android APK.
- **Windows:** Electron v40 opens bundled `out/` through the fixed private `pinstore://app/` origin; data is stored in Electron's persistent browser profile.
- **Web:** Next.js remains hosted normally. `PINSTORE_NATIVE_EXPORT=1` changes only the native build to `output: 'export'`.

**Critical:** Each installation is a separate IndexedDB store. A user's browser, APK and EXE do not share a database. Use Settings > Encrypted backup + Restore to transfer data manually. Full hosted accounts and conflict-safe live synchronization are NOT implemented.

## CI artifacts for developer testing

GitHub Actions workflow: [PIN Store native installers](../.github/workflows/native-installers.yml).

After its Android / Windows jobs pass, find Actions > PIN Store native installers > chosen run > Artifacts:

- `PINStore-Android-DEV-APK`: Android debug APK, **not for public distribution**. Android may warn about sideloading. This is signed by Android's automatically generated per-run debug key, which is NOT consistent for upgrades.
- `PINStore-Windows-DEV-EXE`: Windows desktop setup and portable binaries. Unsigned EXEs may trigger SmartScreen; **development testing only**.

These artifacts are attached to a **private repository workflow**, so GitHub authentication is required and they are not public downloadable URLs.

## Build locally

Node.js 22+, JDK 21, Android SDK + license acceptance, and the relevant Windows build toolchain are needed.

```sh
npm ci
npm run native:build
npm run native:verify
```

Android:

```sh
npm install --no-save --package-lock=false @capacitor/core@8.0.0 @capacitor/cli@8.4.2 @capacitor/android@8.0.0
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
# android/app/build/outputs/apk/debug/app-debug.apk
```

Windows PowerShell:

```powershell
npm install --no-save --package-lock=false electron@40.10.4 electron-builder@26.15.3
npx electron-builder --win nsis portable --x64 --publish never
# dist/desktop/PINStore-Setup-1.0.0-x64.exe
# dist/desktop/PINStore-Portable-1.0.0-x64.exe
```

Do not delete local browser data during testing. See [development-test-checklist.md](development-test-checklist.md).

## Publishing public downloads

The **private source repository must stay private**. GitHub Actions artifacts and releases from a private repo are not anonymously accessible. Publish only signed binary outputs to a separate public object store such as a dedicated Cloudflare R2 installer bucket.

1. Create a dedicated R2 bucket for distribution (NOT for customer backups). Attach a Cloudflare-managed **custom HTTPS domain**; `r2.dev` is intended for development, not production downloads.
2. Create scope-limited R2 S3 API credentials with write permission to that bucket. Store them only as GitHub Actions secrets, never in `NEXT_PUBLIC_*` environment variables or app source.
3. Add repository **Actions variables**:
   - `PINSTORE_R2_ACCOUNT_ID` — Cloudflare account identifier.
   - `PINSTORE_R2_PUBLIC_BUCKET` — download bucket name.
   - `PINSTORE_DOWNLOAD_PUBLIC_BASE` — verified public HTTPS origin, e.g. `https://downloads.example.com`.
4. Add repository **Actions secrets**:
   - `PINSTORE_R2_ACCESS_KEY_ID`
   - `PINSTORE_R2_SECRET_ACCESS_KEY`
   - `PINSTORE_ANDROID_KEYSTORE_BASE64` — stable release keystore, base64 encoded.
   - `PINSTORE_ANDROID_KEYSTORE_PASSWORD`
   - `PINSTORE_ANDROID_KEY_ALIAS`
   - `PINSTORE_ANDROID_KEY_PASSWORD`
   - `PINSTORE_WINDOWS_CSC_LINK` — encrypted signing certificate file or trusted signing URL accepted by electron-builder.
   - `PINSTORE_WINDOWS_CSC_KEY_PASSWORD`
5. **Never lose or rotate Android signing material casually**: users cannot update a signed APK with a different signer. Backup the release keystore securely.
6. In the native installers workflow, select **Run workflow** with `publish: true`. Both platforms must pass signing checks. Once successful, the publication job uploads files to R2 and checks their public URLs:
   - `PINStore-Android.apk`
   - `PINStore-Windows-Setup.exe`
   - `PINStore-Windows-Portable.exe`
   - `SHA256SUMS.txt`
7. Set Vercel public environment variable `NEXT_PUBLIC_PINSTORE_DOWNLOAD_BASE` to the **same verified** `https://downloads.example.com` and deploy the web site. The `/download` page then displays direct download buttons. Until then it displays an honest PWA fallback.

**Signing/security:** The Android release must be signed with the stable owner-controlled key and the Windows installer code-signed by the software publisher. Do not republish debug APKs or unsigned EXEs as official binaries. Use checksum verification, versioning, malware scanning, device QA and a rollback/revocation plan.

## Important limitations and release blockers

- `/download` does not turn private GitHub CI artifacts into public installer links automatically.
- Cloudflare R2 usage is subject to account-wide quotas and possible charges beyond the free tier.
- No iOS IPA/macOS DMG is built by this workflow; those require separate macOS tooling and Apple signing. iPhone/Mac can currently use an installable PWA.
- Camera, USB and Bluetooth HID scanners, thermal printing and in-app downloads need real-device compatibility verification on Android and Windows.
- Third-party integrations (Google OAuth or Google Sheets) still require their own configuration if used. Local POS works independently.
- Auth.js accounts, cloud recovery, secure shop isolation, multi-device real-time sync, background mobile file backups, payment settlement, audit logging and other public SaaS controls remain separate production work.
- Desktop custom-protocol security relies on a fixed `pinstore://app` origin, no Node integration, sandboxing, denied external navigation, and path-checked bundled files. Review Electron security when adding plugins.

## Release acceptance

Do not declare the project generally available before:
- GitHub web and native export builds pass.
- Android release APK and Windows installer generated and signed.
- Physical Android + Windows device smoke tests pass, including offline checkout, camera/HID, receipt print, backup and recovery.
- R2 direct public links return the actual APK/EXE and are checksum-verified.
- The public HTTPS website is accessible anonymously and meets its hosting plan's commercial terms.
