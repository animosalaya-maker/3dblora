# BELORA (بلورا)

A custom furniture and cabinetry design platform for parametric modeling, 3D visualization, dimensioned 2D drawings, and production outputs.

## Product direction

- Arabic, English, and Turkish interface (ar-en-tr)
- Parametric furniture editor with dimensions in millimeters
- 3D model plus 2D elevations, sections, and annotations
- Private user projects with save and reopen workflows
- AI-assisted edits applied to the structured CAD model
- PDF and DXF drawing exports, with production lists
- Administrative dashboard for users, projects, access, and subscriptions

## Engineering principles

- The validated parametric CAD model is the source of truth.
- AI requests must resolve to structured, validated model operations.
- Secrets and credentials must remain outside the repository in server-side environment variables.
- Never commit customer data or personal information.

## Repository status

Project bootstrap only. Application implementation and technical decisions will be added incrementally.
