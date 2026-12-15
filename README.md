# BELORA (بلورا)

A custom furniture and cabinetry design platform for parametric modeling, 3D visualization, dimensioned 2D drawings, and production outputs.

## Current application features

- Arabic-first responsive workspace dashboard with authenticated, owner-scoped projects.
- Email/password registration and sign-in, optional Google sign-in, email verification, password reset, profile and session management.
- Project version snapshots, history, and restore-to-editor controls.
- Parametric cabinet editor with millimeter dimensions, doors, shelves, board thickness, finishes, interactive Three.js preview, and dimensioned 2D elevations.
- Cabinet cut lists, preliminary material and cost estimates, CSV exports, PDF manufacturing reports with repeated column headers on continuation pages, and DXF cut profiles.
- Cabinet sheet-layout DXF export with a traditional no-rotation layout and an optional rotated MaxRects heuristic. Rotation is opt-in to avoid silently changing grain direction; the layout is not a CNC toolpath.
- Separate engineering workspaces for electronics, wheelchair, mechanical parts, hydraulic seats, bicycles, scooters, cups/containers, bus concepts, caravans, electric heaters, microwaves, and custom products.
- Engineering concept previews, editable custom box/cylinder/ring components, a 2D CAD drawing board, dimension and parameter editing, parts lists, assembly summaries, and conservative placement-overlap warnings.
- Engineering manufacturing estimates and PDF/DXF manufacturing exports currently require models in millimetres (mm); inch-based engineering models are rejected rather than silently exported with incorrect mm labels.
- Engineering JSON/CSV/PDF/DXF exports where supported. Manufacturing estimates and exports explicitly block components whose geometry or quantity is not known rather than inventing dimensions.
- Engineering assistant endpoints for validated dimension/parameter changes, custom-part commands, and 2D drawing operations; Arabic, English, and Turkish assistant language handling.
- Image analysis for JPG/PNG/WebP inputs up to 5 MiB in the cabinet editor and engineering workspace, with an optional known reference dimension (1–10,000 mm) to guide proportional visual estimates. Estimates remain perspective-sensitive and advisory; image analysis does not edit the CAD model or certify manufacturing dimensions.
- Voice input and assistant speech features in the editor/workspace interface where browser speech capabilities are available.
- Role-protected administration with searchable/paginated users and audit-event history, plus controlled first-admin provisioning.
- Rate limits, same-origin checks, owner checks, request validation, and no-store responses on sensitive endpoints.

## Engineering workspace scope and limitations

The engineering workspace is a collection of discipline-specific concept tools, not an unrestricted professional CAD system. The 3D previews are Three.js meshes, not a full parametric CAD/B-rep kernel. The 2D board supports a bounded set of drawing primitives and dimension annotations; it is not a complete DWG/DXF drafting environment.

The assistant can apply only changes accepted by the current model schema and command validators. It can update supported numeric parameters, add or remove simple custom components, and issue supported 2D drawing commands. It cannot reliably invent internal mechanisms, complete automotive part designs, machine assemblies, structural calculations, tolerances, or certified production geometry. A photo analysis is not a dimensional scan: estimates require a known reference scale and must be confirmed.

Wheelchair, hydraulic-seat, bicycle, scooter, bus, caravan, heater, microwave, and other engineering previews are conceptual. They are not medically, structurally, electrically, hydraulically, gas, water, roadworthiness, or safety certified. Do not use concept geometry, preliminary material estimates, or DXF/PDF exports as manufacturing or safety approval without detailed engineering, component selection, calculations, workshop review, and testing.

Cabinet sheet nesting is a geometric layout heuristic. The optional 90-degree rotation mode must be used only when material grain and finish direction permit it. The output is a planning DXF, not a verified CNC toolpath or machine-specific postprocessor.

## Product direction / remaining engineering

- Build a fuller parametric CAD kernel with robust solids, constraints, feature history, assemblies, mates, and precise interference analysis.
- Add validated domain templates and geometry for automotive parts, machine components, and other product families rather than treating generic shapes as complete designs.
- Improve manufacturing workflows with joinery and hardware libraries, material-specific stock definitions, kerf-aware optimization, shop-specific operations, and machine-verified CNC output.
- Expand dimensioning, sections, GD&T, tolerances, drawing standards, and production-ready export formats.
- Complete full-site Arabic, English, and Turkish localization; assistant language support does not mean every page is translated.
- Add MFA and security notifications, subscription/billing workflows, team permissions, and collaboration after requirements and providers are selected.
- Complete independent security review, backup restore drills, load testing, monitoring, and production acceptance testing.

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

BELORA's engineering assistant and image-analysis endpoints call Google Gemini from the server. The engineering endpoint validates structured responses before applying supported changes; the image endpoint is analysis-only.

### Coolify production setup

1. Create an API key in Google AI Studio.
2. Open the **BELORA application** in Coolify and edit that application's environment variables.
3. Add `GEMINI_API_KEY` as a runtime-only secret. Never place it in GitHub, client-side code, browser settings, or logs.
4. Optionally set `GEMINI_MODEL` to a supported plain model id; the server falls back to its configured default if the value is invalid.
5. Save the environment variables and restart or redeploy only the BELORA application.
6. Test an authenticated engineering project with a request that changes a supported dimension or parameter. Confirm that only the requested fields change, review the assistant's change summary, and save the project.
7. Test adding/removing a simple custom component and adding a supported 2D drawing shape.
8. Test an unsupported engineering request and confirm the assistant explains the limitation without applying an invalid change.
9. Test image analysis separately and confirm it returns observations without changing the project.

The engineering endpoint is `/api/assistant/engineering`; the image-analysis endpoint is `/api/assistant/image`. Both require authentication, trusted-origin checks, rate limiting, bounded request sizes, and server-side validation. Image uploads are limited to JPG, PNG, and WebP and must match their actual file signatures.

Assistant language handling supports Arabic, English, and Turkish. This is not full-site localization. Voice features depend on browser speech support and permissions. Gemini availability, rate limits, quotas, model access, and data handling are governed by the configured Google AI Studio account and current Google terms.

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


## CAD coordinate safety

The engineering CAD workspace persists drawing coordinates in millimetres and validates them within ±10,000,000 mm. Direct property edits (position, size, diameter, and line length) reject changes that would exceed this range, rather than returning geometry that cannot be saved. DXF import also applies the same persisted coordinate ceiling after unit conversion.
