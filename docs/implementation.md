# Birth-record lookup implementation

The initial app followed the four supplied research files. On October 9, 2026 the user explicitly requested BDService24 because CAPTCHA loading was blocked by missing Redis settings. The default provider is now `bdservice24`; `BIRTH_PROVIDER=official` retains the original manual-CAPTCHA flow.

## Endpoints

- `GET /health`: app health, not upstream connectivity.
- `GET /api/v1/provider`: source and CAPTCHA requirement.
- `POST /api/v1/verify/birth-certificate`: same-origin JSON lookup.
- `POST /api/v1/captcha`: official mode only; API mode returns `captcha_not_required`.

Default request:

```json
{ "ubrn": "17-digit string", "dob": "YYYY-MM-DD", "consent": true }
```

HTTP 200 replies have `status: success` or `status: not_found`. Success includes normalized `data`, labeled `fields`, `source: bdservice24.online` and a timestamp. Failures have a stable error code and sanitized public message.

## Observed schema

The user-provided example returned HTTP 200 JSON with top-level `status: success` and flat fields:

| Provider fields | App fields |
| --- | --- |
| BRN, Dob | Registration number, ISO date of birth |
| NameBn, NameEn | Bengali/English name |
| FatherBn, FatherEn | Bengali/English father's name |
| MotherBn, MotherEn | Bengali/English mother's name |
| Sex, DobInWord | Gender, DOB in words |
| BirthPlaceBn, BirthPlaceEn | Bengali/English birthplace |
| Parent nationality fields | Separate bilingual parent nationality |
| RegisterDate, IssueDate | Registration and issue dates |
| PermanentAddEn | Permanent address |
| Registration-office name/address fields | Separate office fields |

Observed DOB format is DD/MM/YYYY. It is normalized and compared to the requested DOB. A result needs matching BRN/DOB and a name. Phone/email/developer metadata is not forwarded. Unknown JSON, HTML, redirects and mismatched records fail closed.

## Data handling

Provider origin/path are fixed. Requests use HTTPS, manual redirects, a 25-second timeout, a 1 MB response limit and no cache. Input is capped at 4 KB. Consent, calendar-date validation, origin/media-type checks and a bounded per-instance throttle precede provider calls. The throttle is not a distributed production quota.

No CAPTCHA/session/Redis is needed in API mode. The provider requires BRN/DOB as query parameters and may log them; the consent text names that destination. This app logs request ID, operation, source, status and time, without numbers, DOBs, results or upstream URLs. Records are not persisted.

## Verification

The initial probe inspected the user-supplied example's status, JSON schema and identity match. Personal record values were not committed. Tests use synthetic fixtures and cover normalization, mismatched identity/date, consent, the fixed endpoint, HTTP/HTML/redirect/JSON errors, same-origin/no-session HTTP flow and record-free audit logs. Optional official-mode/session tests remain in the suite.
