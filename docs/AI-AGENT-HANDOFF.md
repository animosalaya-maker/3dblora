# BELORA — AI Developer Handoff (ChatGPT / Codex / Claude)

Read first:
1. `AGENTS.md`
2. `docs/BELORA-MASTER-SPEC-AR.md`
3. `docs/STATUS-AND-HANDOFF.md`

## Non-negotiable owner decisions
- Existing BELORA website and codebase only. Extend it; do not start over.
- Preserve all existing users, projects, database records, files, services and features.
- Google Gemini remains the current in-product AI provider. Reuse the existing integration. Do not add OpenAI or another paid provider unless the owner explicitly approves.
- No destructive database changes, DNS changes, Coolify configuration changes, secret changes, or production deployment without explicit owner approval.
- No merging into `main` without explicit owner approval.
- Agree new feature design with the owner before implementation.
- Implement only the agreed phase; do not silently expand scope.
- AI must operate through validated structured BELORA commands and engine validation, never free-form direct geometry mutation.
- Project collaboration means true concurrent editing, not screen sharing.
- Draft and Studio are separate selectable modes using the same project data; different project members may choose different modes at the same time.

## Current repository workflow
- Work from a new feature/fix branch based on current `main`.
- Inspect current files, tests, migrations, open PRs and commit history before editing.
- Avoid duplicate features. Extend the existing implementation.
- Use safe additive Prisma migrations only.
- Run the checks in `AGENTS.md` and relevant focused tests.
- Open a PR with a concise summary, tests, known limitations and data migration notes.
- Stop before merge and production deployment; ask owner.
- Update `docs/STATUS-AND-HANDOFF.md` at the end of every meaningful work session.

## Handoff note format
Append/update the status file with:
- Date (UTC)
- Agent/tool name
- Branch and base commit
- PR URL and number
- Work completed (with file paths)
- Tests run and exact outcomes
- Failures/blockers and evidence
- Whether anything was merged or deployed (never imply if not verified)
- Next smallest actionable step
- Explicit approvals still needed

## If conversation history is unavailable
Do not ask the owner to repeat all requirements. Read these repository documents first. Ask only about a genuinely unresolved decision not covered by the documents. Treat the owner’s latest explicit instruction as controlling, but do not discard earlier requirements unless the owner explicitly changes them.

## Security
Never put secrets, tokens, passwords, API keys, private user data, or production environment values into GitHub. Do not print secrets. Keep all credentials in approved secret stores/environment variables.
