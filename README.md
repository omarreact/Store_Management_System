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

Use a persistent Node.js process with **one replica**, behind an HTTPS reverse proxy. Set `NODE_ENV=production`, `APP_ORIGIN=https://your-domain.example` (exact origin, no trailing slash), and `PORT` as required by the host. The server uses secure HttpOnly cookies on HTTPS. `/health` checks app availability, not government-portal connectivity.

The session and rate-limit stores are bounded in-memory stores; restarts invalidate challenges. This version is not suitable for multi-replica or stateless serverless deployment. Add a shared TTL store and a trusted-proxy rate-limit policy before scaling. Forwarded client IP headers are intentionally ignored; behind a proxy, the 12-request/minute limit may be shared by all users. No hosting service or deployment was created by this change.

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
