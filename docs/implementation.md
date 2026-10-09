# Birth verification implementation

Source inputs: `SUMMARY.txt`, `QUICK_REFERENCE.md`, `BD_Birth_Certificate_API_Research.md`, and `Implementation_Guide.md`, supplied on October 9, 2026. The user explicitly selected this repository for the implementation even though the documents reference ILM.

## Corrections to the examples

| Supplied pattern | Implemented behavior |
| --- | --- |
| Generate a random CAPTCHA ID | Read the issued ID and image URL from the portal form |
| Fetch a new CAPTCHA during verification | Submit the same displayed challenge with the user's answer |
| Independent requests without a cookie jar | Per-browser server session with a government cookie jar |
| OCR fallback | Manual answer only |
| Numeric BRN input | Text input avoids JavaScript integer precision loss |
| Date regex only | Validate the calendar date and disallow future dates |
| Check `Name` before `Father`/`Mother` | Match specific parent labels before generic name labels |
| First table or arbitrary field means success | Parse recognized fields and require matching BRN, name and birth-date field |
| Any error means record missing | Separate CAPTCHA, validation, unavailable and unknown-response errors |
| Log DOB and store results | Metadata-only audit events; no result database/cache |
| Public verification-log route | No publicly readable logs |
| PNG CAPTCHA assumed | Accept GIF, PNG and JPEG; the live portal currently returns GIF |

## API

Same-origin JSON POST requests only. No CORS access is enabled.

`POST /api/v1/captcha`, body `{}`:

```json
{
  "status": "success",
  "captcha_image": "data:image/png;base64,...",
  "csrf_token": "application-token",
  "expires_at": "ISO timestamp"
}
```

This sets an HttpOnly, SameSite=Strict session cookie (Secure on HTTPS). The government form token, cookie jar and CAPTCHA ID are not returned.

On Vercel, encrypted sessions and rate counters use shared Redis REST storage. Configure the Redis endpoint/token and `SESSION_ENCRYPTION_KEY` in project settings. Missing configuration returns `session_store_unconfigured` (503) without crashing the page. Atomic `GETDEL` consumes the challenge across all replicas. Local development retains bounded memory storage.

`POST /api/v1/verify/birth-certificate`, with that cookie and `X-CSRF-Token` header:

```json
{
  "ubrn": "17-digit string",
  "dob": "YYYY-MM-DD",
  "captcha_answer": "numeric answer",
  "consent": true
}
```

Successful HTTP 200 replies contain `status: success`, normalized `data`, labeled `fields`, `source`, and `timestamp`. Explicit absence returns HTTP 200 with `status: not_found`. Failures have `status: error`, a stable `error` code, public `message`, and `request_id`. The UI always requests a fresh challenge before another attempt.

| HTTP | Meaning |
| --- | --- |
| 400 | Invalid inputs or upstream CAPTCHA/validation rejection |
| 403 | Application origin or CSRF rejected |
| 409 | Challenge expired, consumed, or busy |
| 413 / 415 | Request too large / unsupported media type |
| 429 | Local or portal rate limit |
| 502 | Unexpected portal form, response or redirect |
| 503 / 504 | Service unavailable / portal timeout |

## Architecture

```mermaid
flowchart TD
  F[Browser form] --> C[Challenge endpoint]
  C --> P[Official portal form and CAPTCHA]
  C --> S[Private session: cookies and tokens]
  F --> V[Validate and consume challenge]
  S --> V
  V --> P
  P --> R[Parse recognized record fields]
  R --> F
```

## Verification evidence

Automated tests cover input/calendar validation, parent-name parsing, bilingual fields, fail-closed identity checks, cookie/CSRF/CAPTCHA continuity, redirect restrictions, application origin checks, one-use challenges, cookie binding, rate limits and private-data-free audit events. All record fixtures are synthetic. Government challenges are human-solved; automated tests do not solve or submit live CAPTCHAs.

Checks completed on October 9, 2026:

- JavaScript syntax checks passed.
- All 10 automated tests passed.
- Production dependency audit: zero vulnerabilities reported.
- Live official form and CAPTCHA loaded through the implemented service; CAPTCHA ID and CSRF token came from the form, and the image was GIF.
- No live personal record was submitted. Successful-result parsing still needs a human acceptance check with the actual portal result layout.
- Browser rendering/interaction checks were attempted but could not run because the browser binary download failed in this environment. Responsive CSS is implemented; visual QA is outstanding.

The live service probe used Node's environment-proxy support for this workspace's network. On hosts requiring an outbound HTTP proxy, configure the runtime's proxy support; on ordinary hosts the default HTTPS fetch is used.

Vercel deployment follow-up: added captured-server startup, a safe HTTPS origin default, explicit asset bundling, and encrypted shared sessions. Added tests for cross-instance serialization, atomic challenge consumption and missing-configuration behavior. The Vercel connector cannot access this project's settings, so Redis configuration readiness must be checked after Git deployment; no credentials were retrieved or committed.
