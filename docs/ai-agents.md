# Working with several AI agents

Coding work is handed to the cheapest agent that can do it. Each one starts from a GitHub comment
and answers with a commit or a pull request. All of them follow `AGENTS.md`.

| Agent | How to start it | Best for | Needs |
|---|---|---|---|
| Codex | `@codex <task>` in a PR or issue comment | Fixing review findings on a PR, small features, bug fixes | Codex connected to the repo (it is: it reviews PRs already) |
| Cursor | `@cursor <task>` at the start of a PR or issue comment | Larger changes across many files; opens its own PR | Cursor GitHub integration (Bugbot is installed) and cloud agents turned on in Cursor |
| Gemini | A PR or issue comment that starts with `@gemini-cli <task>` (owner only) | Tests, docs, small refactors (free Google AI Studio quota) | `GEMINI_API_KEY` repo secret, workflow `.github/workflows/gemini.yml` |
| Claude | chat | Splitting work into tasks, choosing the agent, checking the result, decisions | — |

## The loop
1. Claude writes one small, clear task as an issue (what, where, how to check it).
2. Claude mentions one agent in a comment on that issue (or on the PR, for review fixes).
3. The agent pushes a branch / PR. CI (`ci.yml`) runs typecheck, tests and the static build.
4. Claude reads only the diff and the CI result, asks for a fix in a comment if needed, and reports.
5. The owner merges. Merging to `main` deploys to cPanel, so no agent merges.

## Writing a good task
- One change per task. Name the files if you know them.
- Say how to check it: "add a test in tests/…", "npx tsc --noEmit and vitest must pass".
- Say what not to touch.
