# BELORA (بلورا)

A custom furniture and cabinetry design platform for parametric modeling, 3D visualization, dimensioned 2D drawings, and production outputs.

## Current application features

- Arabic-first responsive workspace dashboard with authenticated project listing.
- Registration, sign-in, sign-out, and server-side session validation.
- Private project creation, loading, editing, and owner-scoped project APIs.
- Parametric cabinet editor with millimeter dimensions, doors, shelves, thickness, and finish controls.
- Interactive Three.js viewport with orbit and zoom controls.
- Schematic front and side 2D elevations with dimension labels.
- Project version snapshots and a preliminary CSV panel cut-list endpoint.
- Role-protected administration overview for users, projects, and audit events.
- Validated structured CAD command contract for dimensions, doors, shelves, thickness, finish, and reset.

## Product direction / remaining engineering

- Complete AI natural-language and image/voice workflows that transform requests into validated CAD operations.
- Add full manufacturing constraints, joinery, hardware, assemblies, and material optimization.
- Add production-grade PDF and DXF export; DWG only after format/licensing validation.
- Complete user administration, subscriptions, team permissions, notifications, and account recovery.
- Complete Arabic, English, and Turkish translations.
- Complete automated tests, security review, deployment, backups, monitoring, and performance tuning.

## Local setup

1. Install Node.js 20 or later.
2. Copy .env.example to .env.local and configure PostgreSQL and Upstash Redis.
3. Install dependencies with npm install.
4. Generate Prisma client with npm run db:generate.
5. Apply migrations with npm run db:migrate.
6. Start the app with npm run dev.

## Capacity and production status

The 1,000-concurrent-user goal is a target, not a measured guarantee. A managed database, Redis, object storage, deployment environment, and realistic load/security tests are still required. See docs/SECURITY-AND-SCALING.md.
