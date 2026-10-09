# Store_Management_System

For now this repository contains a Bangladesh birth-record lookup app, as requested. It includes a responsive Bengali/English interface and a Vercel-compatible Node backend. Store-management features are not included.

## Default provider: BDService24

The user-selected endpoint is called from the server:

```text
https://bdservice24.online/free_api/birth_main.php?brn={17-digit-number}&dob={YYYY-MM-DD}
```

This mode requires **no CAPTCHA, Redis, cookies or API key**. Enter a registration number/date of birth and confirm permission and consent to sharing those details with BDService24.

BDService24 is a third party. Its results are labeled accordingly and are not official certificates. This app does not claim government authorization or control the provider's retention. Numbers/dates are sent through its GET endpoint and may appear in its logs. This app's audit events omit them and omit returned names/addresses.

## Run and deploy

Requires Node.js 22.12+.

```sh
npm ci
cp .env.example .env
npm start
```

Open http://localhost:3000. `npm run check` and `npm test` run validation with synthetic records.

Vercel invokes `api/index.js`; `vercel.json` bundles browser assets and routes requests there. The default Vercel origin is `https://pinstore-chi.vercel.app`. Set `APP_ORIGIN` for another custom domain. `src/server.js` is the local server launcher.

## Lookup behavior

- Registration numbers remain strings; valid calendar dates and permission are required.
- Successful results must contain a matching BRN/DOB and a name.
- Nonempty Bengali/English fields are displayed, including separate parent names.
- Unknown/mismatched responses, redirects, timeouts and provider errors never count as verified records.
- Raw upstream HTML is never executed. Provider phone/email/developer metadata is excluded.
- Birth records are not cached or stored in a database. Results can be cleared.

The API-mode limiter permits 12 requests/minute per socket address **per function instance**. It is best-effort on Vercel, not a global distributed quota. Forwarded IP headers are not trusted. Shared rate storage or Vercel Firewall rules can enforce a global quota.

## Optional official-portal mode

Set `BIRTH_PROVIDER=official` to restore manual CAPTCHA verification against `everify.bdris.gov.bd`. On Vercel, this optional mode needs Redis REST credentials (`KV_REST_API_URL` / `KV_REST_API_TOKEN` or the corresponding `UPSTASH_REDIS_REST_*` variables) and `SESSION_ENCRYPTION_KEY`, a privately generated 64-character hex key.

Official-mode sessions are encrypted, expire in five minutes and are consumed atomically. Local official mode uses bounded process memory. Missing official-mode settings produce a clear 503 without crashing the page. These settings are not needed for the default BDService24 mode.

See [docs/implementation.md](docs/implementation.md).

Successful lookups display an A4 bilingual information copy based on the supplied certificate layout. Use **Print / Save PDF** to print it or select your browser’s PDF destination. Missing fields show a dash; provider text is escaped. The output is explicitly an information copy, with no official signatures, seals or record verification codes. Decorative emblem and watermark assets came from the supplied template; the Bengali font is Noto Serif Bengali, licensed under the included SIL OFL.
