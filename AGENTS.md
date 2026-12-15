# BELORA — instructions for AI coding agents

Before any work, read:
- `docs/BELORA-MASTER-SPEC-AR.md` — complete owner-approved product requirements (Arabic).
- `docs/AI-AGENT-HANDOFF.md` — cross-agent continuity and workflow.
- `docs/STATUS-AND-HANDOFF.md` — current implementation snapshot and open issues.

## Project and deployment
- Existing application: https://belora.alaya.business
- Repository: animosalaya-maker/3dblora
- Production branch: `main`
- Stack: Next.js 15, Prisma/PostgreSQL, Upstash-compatible Redis, Docker.
- Hosting: Coolify on the owner's Hetzner server.
- The in-site AI currently uses Google Gemini. Reuse it. Do not add OpenAI or another paid AI provider unless the owner explicitly approves.
- GitHub Actions are for CI/testing only. Production deployment is through Coolify only, and only after explicit owner approval.

## Hard safety rules
- Do not rebuild or replace the existing website. Extend the current codebase.
- Never delete/reset user accounts, projects, database data, uploads, services, or existing features.
- Never change DNS, domains, Coolify settings, production environment variables, PostgreSQL, or Redis configuration without explicit owner approval.
- Never commit secrets, tokens, passwords, API keys, `.env` files, or private user data.
- Database changes must use additive, data-preserving Prisma migrations. Destructive migrations require explicit owner approval.
- Do not merge into `main` or deploy production without explicit owner approval.
- Agree feature design with the owner before implementing new product features. Work one approved phase at a time.
- Do not claim a feature is complete based only on UI presence; include tests and evidence.
- AI-generated instructions must be converted to validated structured commands and checked by BELORA's engine, permissions, units and constraints before execution.
- Modify only the properties/elements the user asked to change.
- Multi-user collaboration means true concurrent editing, not screen sharing. Enforce membership and permissions on the server and database, not only in the UI.
- Draft and Studio are separate selectable modes sharing the same project data; different project members can choose different modes simultaneously.

## Checks before proposing a merge
Run the checks applicable to the change:
```bash
npm ci
npm run db:generate
npm run lint
npx tsc --noEmit
npm test
npm run build
```
Also run relevant integration, authorization, import/export, concurrency and production-container smoke tests. Report exact failures and limitations; never hide skipped tests.

## Required workflow
1. Read the three docs listed above and inspect current `main`, open PRs, tests and migrations.
2. Verify whether the feature already exists before adding anything.
3. Create a focused branch from current `main`; preserve existing data and behavior.
4. Implement only the approved scope.
5. Run checks and document results.
6. Open a PR with summary, changed files, tests, risks, migration notes and remaining work.
7. Stop for owner approval before merge or production deployment.
8. Update `docs/STATUS-AND-HANDOFF.md` with date, branch, commit, PR, work, tests, failures, deployment status and next step.

If chat history or an agent subscription is unavailable, these repository documents are the persistent source of truth. Do not ask the owner to repeat requirements already recorded there.