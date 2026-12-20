# BELORA — Project Sections Foundation

## Purpose

A project can contain multiple independent engineering disciplines without requiring a separate project for each discipline. The project remains the collaboration, ownership and sharing boundary; each section owns its discipline, model and version history.

## Implemented in this foundation

- Added the `ProjectDiscipline` enum: architecture, structural, furniture, mechanical, electrical, plumbing, HVAC, solar, electronics and custom.
- Added `ProjectSection` and `ProjectSectionVersion` Prisma models.
- Added migration `202612200001_project_sections`.
- The migration creates one default section for every existing project, copies the current project model into that section, and copies the project's existing version history into the section version history. Existing project rows and legacy APIs are retained.
- New projects created through `POST /api/projects` receive a default section with their initial model.
- Added authenticated section list/create APIs, owner-only rename/delete APIs, and isolated section version list/save APIs.
- Section saves use a section-local version sequence and reject stale base versions with HTTP 409.
- A project must retain at least one section; the API rejects deletion of its final section.
- Added Playwright coverage for migration-created default section behavior, section creation, isolated version history, stale-save conflicts, and Viewer permission denial.

## Compatibility and rollout

The legacy project model and project-level version endpoints remain intact so existing editors and integrations continue to function while section-aware editor integration is delivered. The new section endpoints are additive.

## Not yet complete

This foundation is not the complete multi-discipline user experience. The next integration work must:
1. Add a section selector and section management UI to the project workspace.
2. Route each section to its appropriate editor.
3. Make the cabinet, furniture and engineering editors load/save the selected section model and use its independent version endpoint.
4. Scope exports, assistant context, offline drafts, collaboration presence and version comparison to the selected section where appropriate.
5. Add end-to-end tests proving that editing one section cannot overwrite another section or the legacy project model.
6. Add supported model validation per discipline, rather than treating all discipline payloads as arbitrary JSON.

Do not merge or deploy this branch until CI passes and the section-aware editor integration has been reviewed.
