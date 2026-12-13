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

- Connect and test the OpenAI Responses-based Arabic instruction assistant; configure OPENAI_API_KEY and OPENAI_MODEL in the server environment. The current assistant supports a limited set of validated parametric cabinet edits only.
- Add image/voice understanding and workflows that transform requests into validated CAD operations.
- Add full manufacturing constraints, joinery, hardware, assemblies, and material optimization.
- Add production-grade dimensioning, sections, manufacturing annotations, and PDF export; DWG only after format/licensing validation. Current DXF output is a basic elevation drawing, not a manufacturing-ready drawing.
- Complete user administration, subscriptions, team permissions, notifications, and account recovery.
- Complete Arabic, English, and Turkish translations.
- Complete automated tests, security review, deployment, backups, monitoring, and performance tuning.

## OpenAI assistant configuration

The Arabic design assistant uses the OpenAI Responses API from the server only.

### Coolify production setup

1. Open the **BALORA application** in Coolify and edit that application's environment variables (not the shared server or other projects).
2. Add `OPENAI_API_KEY` as a secret using a key created in the OpenAI API platform. Never paste the key into GitHub, source files, browser settings, chat messages, or deployment logs.
3. Set `OPENAI_MODEL=gpt-6.2-sol` unless a different model has been verified for the API project.
4. Save the environment variables and redeploy only the BALORA application so the running server process receives them.
5. Test the assistant in an authenticated cabinet editor with a simple request such as: "اجعل العرض 2400 مم". Confirm the model changes, the assistant lists the applied changes, and the user can save the project.
6. Test a request outside the supported CAD command set and confirm that no model change is applied.

The API key is read only by the server route `/api/assistant/translate`; it must never be exposed to client-side code. The assistant validates every returned command against the server-side CAD schema and currently supports dimensions, door count, shelf count, board thickness, finish (oak/walnut/black), and reset. It does not create unsupported geometry or manufacturing details.

If the key is missing or rejected, or the configured model is unavailable, the assistant returns a safe Arabic configuration message. The rest of the editor remains available. API credentials and billing are managed separately from ChatGPT subscriptions.

## Local setup

1. Install Node.js 20 or later.
2. Copy .env.example to .env.local and configure PostgreSQL and Upstash Redis.
3. Install dependencies with npm install.
4. Generate Prisma client with npm run db:generate.
5. Apply migrations with npm run db:migrate.
6. Create the first admin safely: register the intended account, then run `BELORA_ADMIN_EMAIL=admin@example.com npm run admin:promote` in a trusted server environment.
7. Start the app with npm run dev.

## Capacity and production status

The 1,000-concurrent-user goal is a target, not a measured guarantee. A managed database, Redis, object storage, deployment environment, and realistic load/security tests are still required. See docs/SECURITY-AND-SCALING.md.
