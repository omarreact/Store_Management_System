# PIN Store — commercial launch runbook

How selling works:

```
Customer → store.pincodeit.com/pricing → Paddle checkout (overlay)
        → Paddle webhook → /api/paddle/webhook → license key created (private Vercel Blob)
        → /checkout/success shows the key (+ email if SMTP is set)
Windows app → 14-day trial → Settings → License → /api/license/activate (once, online)
        → signed token bound to the PC → works offline; weekly quiet re-check catches refunds
```

## 1. Paddle (sandbox first)

1. Create a Paddle account and open **sandbox** (sandbox-vendors.paddle.com).
2. Catalog → Products → new product “PIN Store lifetime license” → one-time price (e.g. USD). Copy the **price id** (`pri_…`).
3. Developer tools → Authentication → create a **client-side token** (`test_…`) and an **API key** (read customers).
4. Developer tools → Notifications → new destination
   - URL `https://store.pincodeit.com/api/paddle/webhook`
   - Events: `transaction.completed`, `adjustment.created`, `adjustment.updated`
   - Copy the **secret key** (`pdl_ntfset_…`).
5. Checkout settings → default payment link: `https://store.pincodeit.com/pricing` and approve the domain `store.pincodeit.com`.
6. Vercel → project **pinstore** → Settings → Environment Variables:

| Name | Value | Type |
|---|---|---|
| `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN` | client-side token | plain |
| `NEXT_PUBLIC_PADDLE_PRICE_ID` | `pri_…` | plain |
| `PADDLE_WEBHOOK_SECRET` | `pdl_ntfset_…` | sensitive |
| `PADDLE_API_KEY` | API key | sensitive |
| `NEXT_PUBLIC_PADDLE_ENV` | `sandbox` → `production` at launch | plain (already set) |
| `NEXT_PUBLIC_PRICE_DISPLAY` | optional, e.g. `$29` (shown before Paddle's live price loads) | plain |

Redeploy. Buy with a Paddle sandbox test card; the success page must show a `PIN-…` key; activate it in the app.

**Go live:** repeat steps 2–5 in the live dashboard (Paddle reviews the site first: pricing, terms, privacy and refund pages are already up), swap the four values, set `NEXT_PUBLIC_PADDLE_ENV=production`, redeploy.

Already set by Claude: `BLOB_READ_WRITE_TOKEN` (private store *pinstore-licenses*), `LICENSE_PRIVATE_KEY`, `ADMIN_TOKEN`.

## 2. Email the key to buyers (optional, recommended)

Use a cPanel mailbox, e.g. `license@pincodeit.com`:
`SMTP_HOST` (mail.pincodeit.com), `SMTP_PORT` (465), `SMTP_USER`, `SMTP_PASS` (sensitive), `SMTP_FROM` (`PIN Store <license@pincodeit.com>`).
Without these, buyers still see the key on the success page and Paddle sends the receipt.

## 3. Google backup (drive.file only)

Google Cloud console → APIs: enable **Google Drive API** and **Google Sheets API**.
OAuth consent screen: app name PIN Store, home page `https://store.pincodeit.com`, privacy `…/privacy`, terms `…/terms`, scope `…/auth/drive.file` only (non-sensitive), then **Publish app** and request brand verification.

- Web client (exists): `NEXT_PUBLIC_GOOGLE_CLIENT_ID` on Vercel; add `https://store.pincodeit.com` as authorized JavaScript origin.
- **Desktop app** client (new, type "Desktop app"): GitHub repo → Settings → Secrets and variables → Actions:
  variable `GOOGLE_DESKTOP_CLIENT_ID`, secret `GOOGLE_DESKTOP_CLIENT_SECRET`. The Windows build bakes them in (Google treats installed-app secrets as non-confidential; PKCE protects the flow).

## 4. Windows releases

- Every push to `main` builds the installer and smoke-tests the packaged app (Actions → *Windows app* → artifact).
- Publish a release: `git tag v1.0.0 && git push origin v1.0.0`. The website's download button points at
  `releases/latest/download/PIN-Store-Setup.exe`; installed apps update themselves from the latest release.
- **Code signing** (removes the "Windows protected your PC" warning): buy an OV/EV code-signing certificate
  (cloud signing such as SSL.com eSigner or Certum works in CI), then add `CSC_LINK`/`CSC_KEY_PASSWORD`
  (or the provider's signing step) to the workflow and remove `CSC_IDENTITY_AUTO_DISCOVERY: "false"`.
- The repo is public, so release files can be downloaded by anyone. Before charging money, make the
  source repo private and publish releases to a separate public repo (change `publish.repo` in
  `electron-builder.yml` and `NEXT_PUBLIC_DOWNLOAD_URL`).

## 5. Support tasks (admin API)

```bash
ADMIN=…   # ADMIN_TOKEN
curl -s https://store.pincodeit.com/api/admin/licenses -H "Authorization: Bearer $ADMIN" -H 'Content-Type: application/json' \
  -d '{"action":"create","email":"shop@example.com","note":"bKash TrxID 9XY…"}'      # sell outside Paddle
  -d '{"action":"get","key":"PIN-…"}'                                                 # look up
  -d '{"action":"reset","key":"PIN-…"}'                                               # old PC died: free the seat
  -d '{"action":"revoke","key":"PIN-…","reason":"shared online"}'                     # block a key
```
Refunds and chargebacks approved in Paddle revoke the key automatically.
