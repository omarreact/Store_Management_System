# Store_Management_System

For now, this repository contains a Bangladesh birth-record verification app, as requested. It implements the supplied research using a Node.js server and a responsive Bengali/English browser interface. There are no inventory or store-management features yet.

## Run

Requires Node.js 22.12 or newer.

```sh
npm ci
cp .env.example .env
npm start
```

Open http://localhost:3000. `npm run dev` enables server reload. `npm test` runs isolated tests without querying real citizens' records. `npm run check` checks JavaScript syntax.

## Verification flow

1. Enter the 17-digit registration number as text and the date of birth.
2. Load a CAPTCHA from the official portal. The server reads the issued CAPTCHA ID and anti-CSRF token from the same form and preserves its cookies.
3. Enter the CAPTCHA answer manually and confirm permission to verify the record.
4. Submit once. The app returns normalized fields or a distinct validation, not-found, session-expiry, portal-unavailable or unexpected-response error.

All challenges expire after five minutes. Refresh replaces the current challenge. Submission consumes it, including when the upstream request fails. No automated CAPTCHA solving or third-party record API is included.

## Deployment

Vercel invokes the explicit `api/index.js` Node function without opening a listening socket. `vercel.json` routes requests there and includes the browser assets in its bundle. `src/server.js` remains the local/persistent-server launcher. The default Vercel production origin is `https://pinstore-chi.vercel.app`; override with `APP_ORIGIN` for a custom domain. Trusted Vercel-generated deployment origins are also accepted. `/health` checks app availability, not portal or Redis connectivity.

On Vercel, configure a shared Redis REST integration using `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`), plus `SESSION_ENCRYPTION_KEY` containing 64 hex characters. Generate the key privately with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and set it directly in Vercel environment settings. Keep the same key across replicas and redeploy after configuring it. Never commit the key or Redis credentials.

Sessions are AES-256-GCM encrypted in Redis with a five-minute TTL. Atomic `GETDEL` prevents concurrent submission/replay across instances; rate counters are shared. Missing storage settings return a clear 503 verification error while the homepage stays available. Verification cannot be enabled until those settings exist.

Outside Vercel, the default store is bounded process memory for a single persistent Node.js process. Set `SESSION_STORE=redis` for multiple replicas. Forwarded client IP headers are intentionally ignored; behind a proxy the 12-request/minute limit can be shared by users. Redis is used only for short-lived portal sessions and counters, not birth records or results.

## Privacy and security

- Government cookies and anti-CSRF tokens stay on the server; the browser receives an application CSRF token bound to its HttpOnly cookie.
- Only the fixed `https://everify.bdris.gov.bd` origin is contacted. External redirects and unexpected form actions are rejected.
- Consent and input validation are enforced server-side. Responses have `no-store`, CSP, framing restrictions and sanitized public errors.
- Audit events contain request ID, operation, status, error code and time. They omit registration numbers, dates of birth, names, cookies and responses. There is no public log endpoint.
- Results are not cached or stored in a database. They are displayed for the current visit and can be cleared. Browser rendering uses text nodes rather than upstream HTML.

## Limitations

This is an independent interface, not a government-issued certificate or documented official API. Portal uptime, access restrictions and HTML changes can interrupt it; use the official portal link when that happens. Unknown responses never count as a successful verification or a missing record.

The live form/CAPTCHA path can be checked without submitting personal records. Success parsing is tested with **synthetic fixtures** because no successful-result HTML/HAR was attached to this request. A real, user-entered CAPTCHA verification remains the acceptance test; additional portal layouts may need parser updates. Existing source-document claims about legal compliance, timings and authorization are not guarantees made by this app.

See [docs/implementation.md](docs/implementation.md) for the API and differences from the uploaded guide.
