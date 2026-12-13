# BELORA (بلورا)

A custom furniture and cabinetry design platform for parametric modeling, 3D visualization, dimensioned 2D drawings, and production outputs.

## Current application features

- Arabic-first responsive workspace dashboard with authenticated project listing.
- Registration, sign-in, sign-out, and server-side session validation.
- Private project creation, loading, editing, and owner-scoped project APIs.
- Parametric cabinet editor with millimeter dimensions, doors, shelves, thickness, and finish controls.
- Interactive Three.js viewport with orbit and zoom controls.
- Schematic front and side 2D elevations with dimension labels.
- Project version snapshots with in-editor history and restore-to-editor controls.
- Preliminary CSV panel cut-list export, basic DXF R12 front/side elevation export, and A4 landscape PDF technical sheet.
- Export actions save the current editor model first so downloads include the latest unsaved edits.
- Rate limits on project export and cut-list endpoints; owner checks protect each project.
- Role-protected administration overview for users, projects, and audit events.
- Controlled first-admin provisioning through a server-side operator script; there is no public admin bootstrap endpoint.
- Separate mechanical engineering and electronics engineering workspaces; wheelchair design is a dedicated mechanical project type.
- Discipline-specific editable parameters: wheelchair wheel diameter/seat width, PCB thickness/layers, and mechanical shaft/flange dimensions.
- Interactive Three.js concept viewport for wheelchair, PCB, and mechanical-part previews; parameter changes update the concept geometry.
- Engineering project version snapshots, restore-to-editor, JSON specification export, conceptual parts-list CSV, and preliminary discipline-specific DXF concept export with basic PCB and mechanical side profiles. Editable wheelchair caster diameter, PCB connector count, and mechanical bolt-hole count now feed the 3D preview, parts list, and DXF output; the DXF generator draws PCB connector footprints, a wheelchair front caster, and the mechanical flange bolt-hole pattern.
- Separate conceptual parts lists for wheelchair, electronics, and mechanical projects, with CSV export and tests against cross-discipline mixing.
- Server-side validation rejects parameters belonging to a different engineering discipline.
- Separate conceptual parts lists for wheelchair, electronics PCB, and mechanical projects, displayed in the editor and exportable as UTF-8 CSV.
- Engineering parts are explicitly labeled concept-only until detailed engineering, component selection, calculations, and verification are implemented.
- Validated structured CAD command contract for dimensions, doors, shelves, thickness, finish, and reset.

## Engineering workspace scope and limitations

The engineering area currently provides separate discipline workspaces and interactive concept previews. These previews are Three.js meshes, not a full parametric CAD/B-rep kernel. The wheelchair model is not a medically or structurally certified design; the PCB area is not yet a schematic-capture or routed-board system; and the mechanical area does not yet provide full feature-history modeling, tolerances, or simulation. A preliminary discipline-specific DXF concept export is available for wheelchair, PCB, and mechanical projects; it is not a manufacturing drawing. A preliminary engineering concept PDF export is available with a parts list and continuation pages for longer lists; it is not a manufacturing drawing. Do not use concept geometry as manufacturing or safety approval.

## Product direction / remaining engineering

- Connect and test the Gemini-based Arabic instruction assistant; configure GEMINI_API_KEY and GEMINI_MODEL in the server environment. The current assistant supports a limited set of validated parametric cabinet edits only.
- Add image/voice understanding and workflows that transform requests into validated CAD operations.
- Add full manufacturing constraints, joinery, hardware, assemblies, and material optimization.
- Add production-grade dimensioning, sections, manufacturing annotations, and PDF export; DWG only after format/licensing validation. Current DXF output is a basic elevation drawing, not a manufacturing-ready drawing.
- Complete user administration, subscriptions, team permissions, notifications, and account recovery.
- Complete Arabic, English, and Turkish translations.
- Complete automated tests, security review, deployment, backups, monitoring, and performance tuning.

## Google sign-in configuration

BELORA supports its own email/password accounts and optional Google sign-in. Google sign-in creates a BELORA user account; projects, roles, and sessions remain stored in BELORA. Google identity tokens are verified against Google signing keys, with state, nonce, and PKCE checks. A Google email that already belongs to a password account is not silently linked; the user must use the existing sign-in method until explicit account linking is added.

1. In Google Cloud Console, create an OAuth client ID of type **Web application**.
2. Add the authorized redirect URI `https://YOUR-BELORA-DOMAIN/api/auth/google/callback` (and the matching local callback for development).
3. In the BELORA application environment in Coolify, set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and the canonical `APP_ORIGIN`. Keep the client secret server-side only.
4. Restart only BELORA, then test both a new Google account and an existing email/password account.

## Accounts and authentication

- Email + password registration (Argon2id, 12+ characters, weak/personal passwords rejected), login, logout, and Google sign-in.
- Email verification and password reset use single-use, SHA-256-hashed tokens (24 h / 30 min). Reset signs the account out everywhere; changing the password signs out other devices.
- `/account`: profile, email verification status and resend, password change, active sessions with per-device sign-out and "sign out other devices".
- `/admin`: searchable, paginated account list with enable / disable (disabling revokes all sessions; the last active admin cannot be disabled).
- `middleware.ts` redirects signed-out visitors away from `/editor`, `/engineering`, `/account` and `/admin`; every API still validates the session server-side.

### Email delivery (required for verification and password reset)

Set `RESEND_API_KEY` and `EMAIL_FROM` (a sender on a domain verified in Resend) as runtime secrets in Coolify. Without them the app keeps working, but verification and reset emails are reported as "not configured". `EMAIL_DELIVERY=log` prints emails to the server log and only works when `APP_ORIGIN` is a localhost origin (development / CI).

## Gemini assistant configuration

The Arabic design assistant calls the Google Gemini API (`generateContent`, JSON response mode) from the server only, using a Google AI Studio key on the free tier.

### Coolify production setup

1. Create an API key in Google AI Studio (aistudio.google.com → Get API key). The free tier needs no billing, but it has rate limits and Google may use free-tier prompts to improve its products.
2. Open the **BELORA application** in Coolify and edit that application's environment variables (not the shared server or other projects).
3. Add `GEMINI_API_KEY` as a runtime-only secret (not available during build). Never paste the key into GitHub, source files, browser settings, chat messages, or deployment logs.
4. Optionally set `GEMINI_MODEL` (default `gemini-3.7-flash`). Only plain model ids are accepted; anything else falls back to the default.
5. Save the environment variables and restart or redeploy only the BELORA application so the running server process receives them.
6. Test in an authenticated cabinet editor with requests such as "خلّي العرض 3 متر وحط 6 أبواب وخامة جوز". Confirm the 3D model changes, the assistant lists the applied changes, and the project saves.
7. Test a request outside the supported CAD command set and confirm that no model change is applied.

The key is read only by the server route `/api/assistant/translate` and sent in the `x-goog-api-key` header (never in a URL); it is never exposed to client-side code or logged. Every command returned by the model is validated against the server-side CAD schema; the assistant supports dimensions, door count, shelf count, board thickness, finish (oak/walnut/black), reset, and up to 6 such edits per request. It does not create unsupported geometry or manufacturing details.

If the key is missing or rejected, the configured model is unavailable, or the free-tier limit is reached, the assistant returns a safe Arabic message and the rest of the editor keeps working.

## Local setup

1. Install Node.js 20 or later.
2. Copy .env.example to .env.local and configure PostgreSQL and Upstash Redis.
3. Install dependencies with npm install.
4. Generate Prisma client with npm run db:generate.
5. Apply migrations with npm run db:migrate.
6. Create the first admin safely: register the intended account, then run `BELORA_ADMIN_EMAIL=admin@example.com npm run admin:promote` in a trusted server environment. Inside the production container (Coolify terminal) use `BELORA_ADMIN_EMAIL=admin@example.com node dist-scripts/promote-admin.cjs`.
7. Start the app with npm run dev.

## Capacity and production status

The 1,000-concurrent-user goal is a target, not a measured guarantee. A managed database, Redis, object storage, deployment environment, and realistic load/security tests are still required. See docs/SECURITY-AND-SCALING.md.
