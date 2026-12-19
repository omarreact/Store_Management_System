# Instructions for AI coding agents (Codex, Cursor, Gemini, Claude)

This file is read automatically by Codex and Cursor, and by Gemini CLI through `GEMINI.md`.

## The app
"দোকান হিসাব": an offline-first grocery shop manager in Bangla.
Next.js App Router + TypeScript + Tailwind, data in the browser (Dexie / IndexedDB), Zustand, React Hook Form + Zod.
Deployed as a static export to cPanel by GitHub Actions when `main` changes.

## Hard rules
- Never push to `main` and never merge. Work on a branch and open a pull request.
- Keep every change small and on the task asked. No drive-by refactors or dependency upgrades.
- User-facing text stays in Bangla, matching the existing tone.
- The app must keep working offline and as a static export: no server routes, no API keys in code.
- All writes that change shop data go through `lib/store-service.ts` inside a Dexie transaction,
  so stock, FIFO batches (`stockBatches`) and stock movements stay consistent.
- (These two rules apply once PR #22 is merged; `localDay` and `lib/backup.ts` come with it.)
- "Today" is the local day: use `localDay()` from `lib/money.ts`, never `toISOString().slice(0, 10)`.
- Backups: tables are listed in `lib/backup.ts` (`BACKUP_TABLES`). A new table must be added there.
- Do not commit secrets, `.env` files or build output (`out/`, `.next/`).

## Before you finish
Run and make sure both pass:
```
npx tsc --noEmit
TZ=Asia/Dhaka npx vitest run
```
Add or update a test in `tests/` for any bug fix or new logic.
In the pull request, list what changed and how you checked it.
