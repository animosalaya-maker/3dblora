# BELORA — Current Status & Cross-Agent Handoff

> Updated: 2026-12-20 UTC. Current main observed at `59c2a8fe40787b9c735ab466a8241539db9a2596`; GitHub Actions run #1137 passed validation and production-image smoke tests. This is not a live Coolify deployment verification. Recheck main, open PRs, CI and the live site before each new work session.

## Repository snapshot
- Repository: `animosalaya-maker/3dblora`
- Production branch: `main`
- Main commit observed: `59c2a8fe40787b9c735ab466a8241539db9a2596`
- Production URL: https://belora.alaya.business
- Hosting reported/configured in project documentation: Coolify on Hetzner.
- Stack observed: Next.js 15, Prisma, PostgreSQL, Upstash-compatible Redis, Docker.
- No production deployment was performed by this documentation task.

## Existing implementation observed in source
- Existing app and authenticated project workflows are present.
- `app/editor/page.tsx` contains the current cabinet editor, dimensions, 2D views, 3D view, undo/redo, project load/save, version history UI, text assistant, speech input/output and image analysis UI.
- Current editor uses a cabinet-specific model and supported command set; it is not yet the full multi-discipline Draft/Studio system described in the master spec.
- Engineering workspace and `CADDrawingBoard.tsx` exist, with 2D drawing and engineering component workflows.
- Existing engineering/manufacturing modules include `lib/engineering.ts`, `lib/engineering-parts.ts`, `lib/engineering-dxf.ts`, `lib/engineering-pdf.ts`, `lib/manufacturing.ts`, `lib/manufacturing-pdf.ts`, and `lib/manufacturing-dxf.ts` (reconfirm paths before changes).
- `app/api/assistant/translate/route.ts` uses Google Gemini, validates structured commands and currently describes a limited cabinet/wardrobe command set.
- Image assistant endpoint exists; image-derived dimensions are advisory and do not directly edit CAD.
- Project versions API uses owner-only access checks and stores project model snapshots.
- Current Prisma project structure observed includes `Project.ownerId`, `Project.model`, and `ProjectVersion`. Project member/invitation roles and true multi-user collaborative editing were not observed in the inspected schema.
- The inspected project version API checks ownerId; team authorization must be designed and applied consistently across all relevant APIs before multi-user access is enabled.
- Existing geometry is based on Three.js mesh workflows; do not represent it as a full professional B-rep CAD kernel without implementation and validation.

## GitHub PRs observed at snapshot time
### PR #85 — Require explicit profile shape for manufacturing estimates
- URL: https://github.com/animosalaya-maker/3dblora/pull/85
- State: open, not merged, mergeable at inspection.
- CI run observed: `49613585765`, conclusion failure in validate job.
- Failure detail from job logs: `tests/manufacturing.test.ts(79,44)` TypeScript error. Test assigns `shape: undefined` to a type requiring `"box" | "cylinder" | "ring"`.
- ESLint passed with two warnings; TypeScript failure caused engineering tests and production build in validate job to be skipped.
- Separate production image smoke-test job succeeded.
- Next step: fix the test fixture/type honestly (without weakening production types or inventing geometry), rerun CI, review complete diff, then request owner decision. Do not merge automatically.

### PR #86 — Runbook + Coolify deploy helper for ChatGPT Codex
- URL: https://github.com/animosalaya-maker/3dblora/pull/86
- State: open, draft, not merged at inspection.
- CI run observed: `49620110829`, success.
- Adds `AGENTS.md` and `scripts/coolify.mjs` according to PR description.
- The helper has not been verified against the live Coolify API according to PR description; requires a scoped token. Do not assume deploy/status operations work until tested with owner-approved access.
- PR says no app code, Gemini, database or Coolify settings are changed.
- Review contents and request owner approval before merge.

## CI main snapshot
- Workflow run observed for commit `856d2bf...`: `49609951592`.
- Both validate and production image smoke-test jobs succeeded.
- Smoke test included container start/migrations, healthcheck, public pages, signed-out protected routes, registration/account flows and admin script.
- This is a CI container test, not proof that the live Coolify deployment currently runs that exact commit.

## Known gaps against approved requirements
These are requirements, not claims that implementation has begun:
1. Draft and Studio as separate selectable editor modes sharing project data.
2. Project-level sections that can be added over time across disciplines.
3. Expanded Gemini assistant tools for all disciplines and both editors, with durable account/project/private/group conversations.
4. Multi-user project membership, secure invitations, Owner/Editor/Reviewer/Viewer permissions enforced server-side.
5. Real-time collaboration, presence, conflict resolution, offline-safe sync and per-member Draft/Studio mode.
6. Group project chat, private chats, element comments, notifications, mentions and activity history.
7. Shared project AI context with private user conversations isolated and AI actions attributed/audited.
8. Expandable global engineering component/model/material library with sources and standards metadata.
9. More complete engineering calculations, manufacturing estimates, material waste/cut optimization and export validation.
10. Professional CAD kernel/constraints/history and domain validation where required; current mesh editor is not equivalent.
11. Full acceptance testing with at least four simultaneous users, plus security, performance, backup/restore and recovery validation.

## Immediate next actions (proposal; owner approval required)
1. Review and fix PR #85 TypeScript test failure; do not merge without approval.
2. Review PR #86 runbook/helper; verify scope and safety; do not merge without approval.
3. Confirm which approved feature phase the owner wants next. The owner most recently clarified that all requirements must persist in GitHub so work can move between ChatGPT and Claude without losing context.
4. For new product features, present a concise implementation plan based on current code and wait for owner approval before changing application behavior.

## Handoff log
### 2026-12-15 — Documentation handoff branch created
- Agent: ChatGPT GitHub integration.
- Branch: `docs/belora-master-handoff`, based on observed `main` commit `856d2bfb...`.
- Purpose: preserve the full product requirements and agent handoff instructions in the repository.
- Application code, database, production environment and deployment were not changed.
- Pending: create PR for owner review; merge only with owner approval.

### 2026-12-15 — Phase 1 (stabilization), owner-approved
- Agent: Claude. Feature status report shared with the owner (40 features classified against the master spec).
- Merged with owner approval: #87 (requirements docs), #85 (no assumed manufacturing shape), #86 (Coolify deploy helper `scripts/coolify.mjs` + deploy section in `AGENTS.md`), #88 (conflict-safe project saves).
- #88: `POST /api/projects/[id]/versions` accepts `baseVersion`; a stale save returns 409 `VERSION_CONFLICT` and writes nothing. `GET /api/projects/[id]` returns `latestVersion`. Cabinet editor and engineering workspace send their base version. CI end-to-end check `.github/scripts/project-save-e2e.sh` passes.
- This PR: browser smoke tests with Playwright (`e2e/ui-smoke.spec.ts`) in the production-container CI job: dashboard, cabinet editor save, two-tab save conflict, cabinet PDF/DXF/cut list, engineering list + workspace save + engineering PDF/DXF, account page; uncaught page errors fail the run.
- Coolify: a scoped API token `codex-belora` (BELORA application only, `read` + `deploy`, expires 2027-01-14) was created and verified read-only (status, deployments, envs redacted, servers/runtime logs 403). It is stored by the owner as the Windows user environment variable `COOLIFY_TOKEN`, never in the repository. Its value appeared in a chat; the owner chose to keep it for now.
- Production: the live site still runs `856d2bf` (deployed 2026-12-15 18:26 UTC, healthy). Commits merged after that are NOT deployed yet; deployment waits for owner approval.
- GitHub has no push webhook to Coolify; deploys are started manually in Coolify or with `node scripts/coolify.mjs ship`.
- Next step: owner approves deployment of current `main`, then chooses phase 2 (Draft, Studio, or furniture/manufacturing).

### 2026-12-16 — Phase 2 (Draft editor), owner-approved ("build everything, phase by phase")
- Agent: Claude. Owner renamed the product to **BLORA CAD / بلورا كاد** (logo in `public/brand/`); internal ids, `BELORA-CAD` JSON format id, `X-BELORA-*` headers and the domain are unchanged.
- Merged, CI green (validate + production-image smoke with Playwright):
  - #90 Draft 2a — modify tools: Mirror (keep original), Offset (miter joins, inward collapse detected), Trim (segment/circle intersections). `lib/cad-drawing-modify.ts`.
  - #91 Draft 2b — AutoCAD-style command line (`lib/cad-command-line.ts`: absolute, `@dx,dy`, `@len<angle`, Arabic digits), per-layer colour and lock saved in `cadDrawing.layerStyles`.
  - #92 rename to BLORA CAD + logo.
  - #93 Draft 2c — full-screen workspace (Ctrl+Shift+F / Esc), collapsible properties panel, focus mode; fixed RTL grid bug that left the canvas 220 px wide.
  - #94 Draft 2d — DXF import of SPLINE (rational B-spline, fit points), DIMENSION (linear/aligned rebuilt with the CAD value; other types as geometry block), INSERT/BLOCKS (scale, rotation, arrays, nesting ≤ 8, mirrored extrusion, 200k record budget).
  - #95 Draft 2d-2 — `text` shapes: text tool (X, T/DT/TEXT/MT), inspector editing, TEXT/MTEXT/ATTRIB import, DXF/SVG/PDF export (Noto Sans Arabic). Additive JSON field, no migration.
- Playwright browser tests (`e2e/`): modify tools, command line + layer styles persistence, DXF import + save, Arabic text place/edit/save/reload, plus the phase-1 smoke test.
- Not done in Draft yet: constraints/parametric history, hatching, linetypes, layouts/paper space, blocks as editable references (blocks are exploded on import).
- Production: still `856d2bf`. Owner said on 2026-12-16 not to deploy until the remaining work is done.
- Next step: phase 3 — Studio and its link to Draft (same project data), per `docs/BELORA-MASTER-SPEC-AR.md` §5.


### 2026-12-16 — Section 10 furniture validation (ChatGPT)
- Branch: `furniture/phase-10`, based on `main` commit `e0a22bf3eb578bec5ba37252ed2c6e1c60e6b057`.
- PR: #100 — https://github.com/animosalaya-maker/3dblora/pull/100 (draft; not merged).
- Commit: `dc08ab07c165fcc6d88a0fdb2a210f1bdd1500be`.
- Scope: cabinet editor validation via existing `validateCabinet` wiring; `lib/furniture.ts`, `tests/furniture-validation.test.ts`, `e2e/furniture-validation.spec.ts`.
- Fixed confirmed validation gaps: non-finite dimensions/thickness could pass the helper, and fractional door/shelf counts were accepted. Existing dimension/count ranges and defaults are preserved.
- Added unit tests for defaults, non-finite values, fractional counts and existing limits; added a Playwright test verifying fractional counts show validation errors and disable save.
- No database changes/migrations, protected files, assistant files, engineering workspace files, deployment configuration or production environment were changed.
- Tests: local checkout and local `npm run lint` / `npm test` were unavailable because this execution environment could not resolve GitHub for `git clone`. GitHub Actions PR run #896 was started to execute lint, TypeScript, `npm test`, build and production-container Playwright; it was still in progress when this note was written. Do not treat checks as passed until the final run is green.
- Merge/deploy: not merged; no Coolify deployment.
- Next step: verify all checks on the final PR head, fix any failures, and keep the PR in draft until CI is green and owner review is complete.

### 2026-12-16 — Furniture phase 10 continued (PR #100)
- Branch: `furniture/phase-10`.
- Latest implementation commit: `2f3378c635919e7eada4af1e90ba9677edff8882`.
- Added concealed hinge hardware to the cabinet 3D preview. The hinge cup, arm and mounting plate are positioned on the inside face so the closed front remains visually clean; opening a door reveals the hardware.
- Existing cabinet validation now rejects non-finite dimensions/thickness and fractional door/shelf counts. Unit and Playwright coverage were added in the preceding commits.
- CI run #898 on the previous head `010b5592596258cf914ada745932d25c295d560c` was still running at the time of inspection. CI run #899 was queued for the latest hinge-rendering commit. Do not treat either as passed until both jobs complete on the latest head.
- No database schema or migration changes. No protected assistant/engineering workspace files changed. No production deployment, Coolify change, merge or main-branch update.
- Section 10 remains in progress: the current editor is still primarily a cabinet designer. Tables, chairs and broader configurable furniture types, and a fully verified cost/board-optimization workflow remain to be implemented and tested before section 10 can be called complete.

### 2026-12-16 — Furniture cost breakdown added (PR #100)
- Latest code commit: `c4bba38578d7d7bc38723b63d6ad5508904a60b9`.
- Added `lib/furniture-costing.ts` with validated, user-entered unit pricing for raw sheets and listed hardware/consumables. Missing prices remain explicit and are excluded from the partial subtotal; no supplier prices or currency are assumed.
- Added `tests/furniture-costing.test.ts` for arithmetic, missing prices, currency and invalid-input handling.
- Integrated editable price fields and a preliminary cost breakdown into the cabinet manufacturing panel.
- Important limitation: raw-sheet quantity is still the editor's area-only estimate, not an optimized nesting/cut plan. This output is a preliminary estimate, not a final quote.
- CI run #903 was queued for this code head at inspection. Recheck CI on the latest PR head; no test is considered passed until its final result is green.
- Section 10 remains incomplete: support for tables/chairs and broader furniture types, and verified board nesting/cut optimization, are still outstanding.

### 2026-12-16 — Furniture editor follow-up and CI correction
- Latest implementation commit at this note: `d4282c6f099d23f721d1237c60d9f585673529c6`.
- The first Playwright run (#898) failed because fractional counts were not exposed to the custom validation message in the browser test. The door/shelf number inputs now use `step="any"`, and the Playwright test first asserts the entered fractional value before checking the validation message.
- The manufacturing panel now derives the sheet count from the existing row-based `buildCabinetSheetLayout` algorithm and the repository's default sheet dimensions, instead of the earlier area-only 2800 × 2070 approximation. It also reports unplaced panel units. The existing MaxRects rotation layout and PDF/DXF exports remain available through the existing manufacturing workflow.
- CI run #906 on the validation/E2E correction commit `f14cf40dafa7cf9290ad4eafeff9f94463bf78b0`: lint, TypeScript and automated tests were observed passing; production-container smoke/Playwright was still running at inspection.
- CI run #907 on `d4282c6f099d23f721d1237c60d9f585673529c6` was in progress at inspection. Recheck its final result before calling this increment verified.
- The master-spec section 10 is not complete: the current editor remains cabinet-focused. Tables, chairs and broader configurable furniture types still need design models, editing flows, manufacturing data and acceptance tests.
- No changes to protected files, database schema, deployment configuration or production. PR #100 remains draft and unmerged.

### 2026-12-16 — Cost completeness and manufacturing panel refinements
- Current code commits include `220d5e5`, `518ed4d`, `d36d75c`, and `d27d7d4`; branch head before this handoff update: `d27d7d40bf9905e5a147a18a48fbc2e430dba87e`.
- The cost engine now marks the estimate incomplete when any cut-list panel cannot be placed on the configured raw sheets; the UI explains that those panels are excluded from the sheet subtotal rather than silently undercounting.
- The manufacturing summary now has six responsive metrics and styled editable price inputs.
- CI #906 on `f14cf40` had lint, TypeScript, unit tests and production build all successful; its production-container browser smoke test was still running at last check.
- CI #907–#912 cover subsequent code/documentation commits and must be checked against the final PR head. Older failures from earlier Playwright attempts are superseded only when the final-head run succeeds.
- The existing sheet-layout algorithm remains a planning heuristic, not a CNC toolpath. Grain direction, kerf and workshop-specific constraints need review.
- Section 10 remains incomplete because tables, chairs and broader configurable furniture types are not yet implemented in the cabinet-focused editor.


### 2026-12-16 — Table and chair furniture workspace added (PR #100)
- Added `lib/furniture-products.ts` with validated parametric table and chair specifications and dimension-driven first-pass cut lists.
- Added `tests/furniture-products.test.ts` for table/chair cut-list dimensions, count assumptions, invalid/non-finite dimensions, and impossible geometry relationships.
- Added `app/editor/furniture/page.tsx` and `furniture.css`: table/chair selector, editable millimetre dimensions, material finish, concept 2D top view, isometric concept preview, cut-list table, warnings, CSV cut-list export and project save.
- Added an entry from the cabinet editor to the table/chair workspace.
- Furniture designs are saved as an additive `model.furniture` section when the existing project already contains a cabinet model. The cabinet editor now preserves unknown model extensions when loading/saving and can retain a table/chair-only model as the furniture section rather than silently overwriting it.
- Added `e2e/furniture-products.spec.ts` to verify table/chair workspace switching, invalid chair geometry, saving a chair project, and preservation of the furniture section after a cabinet-editor save.
- Fixed the earlier Playwright selector fragility by adding stable test IDs to the door/shelf count inputs; the test no longer relies on Arabic text filtering.
- Latest branch head at this note: `abfbba8fc2627829c703cfbd0eba7f2dbb211b4a`. CI run #914 on an earlier head is in progress and does not validate this final head. Recheck CI on the current head before treating any checks as passed.
- Remaining section 10 work: the new 3D view is a static isometric concept preview, not an orbitable parametric 3D CAD model; table/chair joinery and hardware need explicit models; furniture-specific stock optimization, kerf/grain constraints, cost inputs, and PDF/DXF manufacturing exports remain open. Do not call section 10 complete yet.
- No database migration, protected assistant/engineering workspace changes, Coolify configuration change, production deployment, merge or main-branch update.


### 2026-12-16 — Furniture 3D, costing and manufacturing exports follow-up (PR #100)
- Replaced the table/chair static isometric concept view with an actual Three.js parametric preview using OrbitControls. Table top/legs/aprons and chair seat/legs/rails/backrest slats rebuild from the validated dimension model; the user can orbit and zoom the scene. The 2D top-view drawing remains available.
- Added a separate preliminary cost estimator for panel area and solid-stock volume, with user-entered currency, unit rates, hardware allowance and waste percentage. Missing rates remain explicit; no supplier prices are assumed.
- Persisted the furniture pricing inputs alongside the furniture model section so they survive reloads and later saves.
- Added authenticated table/chair PDF technical-sheet and DXF concept-sheet exports through the existing project export routes.
- Updated cabinet cut-list, PDF and DXF endpoints to select only cabinet model fields before schema validation, so additive furniture sections do not break existing cabinet exports.
- Added unit coverage for table/chair DXF generation and Playwright coverage for 2D/3D views, costing persistence, PDF/DXF downloads, and preservation of the furniture section after saving through the cabinet editor.
- Latest implementation head at this note: `4ba76c471c961899b7cf0b2b88f3d09089592461`. CI run #955 for this exact head is queued; earlier runs are on earlier commits and do not validate this head. Recheck the latest-head run before treating any test as passed.
- Remaining section 10 work: furniture families beyond the current table/chair/cabinet models; configurable joinery, hardware and assembly constraints; reliable stock nesting that models material grain, saw kerf and workshop restrictions; more detailed cost/BOM handling; and manufacturing acceptance tests against real shop constraints. The current PDF/DXF outputs are preliminary concept/cut-list drawings, not certified manufacturing instructions or CNC toolpaths.
- No database migration, protected assistant/engineering workspace changes, Coolify configuration change, production deployment, merge or main-branch update.




### 2026-12-16 — Section 10 final CI verification (ChatGPT)
- Verified final PR head: `cbd72f8205747a9a1ca7a1980d110ee4e0d135ae`.
- GitHub Actions run #978 (`49870155707`) completed successfully on that head.
- `validate` job: dependency installation, Prisma client generation, dependency vulnerability threshold, ESLint, TypeScript, automated engineering tests, and production build all completed successfully.
- `Production image smoke test` job: production image build, container start/migrations, healthcheck, public/protected route checks, registration/account flows, admin script, conflict-safe project saves, Playwright browser installation, and browser smoke tests (dashboard, editors, save conflict and exports) all completed successfully.
- Both workflow jobs concluded `success`; no failed steps were reported.
- PR #100 remains open and draft, not merged. No Coolify deployment or production changes were performed.
- Validation scope is now green on the final PR head. This does not certify furniture designs as structurally safe or production-ready: cut lists/costs remain preliminary; grain/kerf-aware nesting, CNC toolpaths, validated joinery/load calculations and certified manufacturing drawings remain out of scope.
- Recommended next step: owner review of PR #100 and explicit approval before any merge or deployment.

### 2026-12-16 — Section 10 furniture continuation (ChatGPT)
- Branch: `furniture/phase-10`, based on `main` commit `e0a22bf3eb578bec5ba37252ed2c6e1c60e6b057`.
- PR: #100 — https://github.com/animosalaya-maker/3dblora/pull/100 (open draft; not merged).
- Latest commit at this handoff: `8a27a40ba0440a1845775223eb89b3fe1509c7c6`.
- Scope remains only master-spec §10 furniture/design and cabinet-editor integration. No protected assistant or engineering-workspace files changed; no migration, secret, deployment or production configuration changes.
- Existing PR implementation includes cabinet validation, concealed hinges, user-priced cabinet costing, table/chair/bed/shelf configurable furniture models, 2D/3D previews, dimension-driven preliminary cut lists/cost estimates, and CSV/PDF/DXF concept exports. Furniture model data is preserved alongside cabinet data.
- Fixed the furniture-product DXF line-ending defect: output now uses actual CRLF separators rather than literal backslash sequences. Added DXF export tests for bed and shelf alongside existing table/chair tests.
- CI run #977 for commit `8a27a40ba0440a1845775223eb89b3fe1509c7c6` was started. The previous run #976 showed ESLint and TypeScript passing, but the unit-test suite failed on the table DXF line-ending assertion; production image build and initial smoke checks passed while Playwright was still running. Run #977 must finish before claiming validation.
- Tests locally: not run in this GitHub-only execution environment. CI is the verification path; report its exact final outcomes.
- Known engineering limits: cut lists/costs remain preliminary; no verified joinery/connector library, structural/load/deflection/tipping validation, grain-aware stock nesting, saw-kerf optimization, CNC toolpaths or certified manufacturing drawings. User-entered rates are estimates, not supplier quotes. Playwright coverage exists for cabinet validation/costing and table/chair furniture flow; extend/confirm bed/shelf browser coverage before calling the whole section complete.
- Merge/deploy: not merged and not deployed. Owner approval is still required for both.
- Next step: wait for run #977, fix any remaining failures on this branch, rerun CI on the resulting HEAD, then update this handoff and PR description with exact test outcomes. Keep PR draft until owner review.


### 2026-12-17 — المهمة 4: المكتبة الهندسية (مكتملة التنفيذ والتحقق عبر CI)
- الفرع: `task-4/library`، مبني على `main` commit `9fb56b032648a8b5011acc7ec114736dadca1f8f`.
- PR: #103 — https://github.com/animosalaya-maker/3dblora/pull/103 (مفتوح للمراجعة، غير مدمج).
- رأس الفرع الذي تم التحقق منه: `929b9b1010cfc049ae73cb20af2020f0af7dfbb9`.
- النطاق: تنفيذ القسم 9 من `docs/BELORA-MASTER-SPEC-AR.md` فقط. أضيفت نماذج Prisma مستقلة للمكتبة ومقاساتها وبيانات التخصص/النوع/المادة/المعيار/المصدر/الترخيص/الدقة/الوحدة، مع Migration إضافية `202612170001_library` لا تعدّل الجداول القائمة.
- بيانات التهيئة: 46 عنصراً مرجعياً تشمل مثبتات ISO، تجهيزات أثاث، قطاعات ألمنيوم وحديد، ومكونات إلكترونية. لكل عنصر مصدر وحدود ترخيص وبيان دقة؛ الأبعاد المرجعية لا تعني شهادة مطابقة.
- API: القراءة للمستخدم المسجل، والإضافة والتعديل والحذف المنطقي للأدمن فقط؛ البحث والفلاتر حسب النص والتخصص والنوع والمادة والمعيار والمصدر والمقاس، مع pagination وحد أقصى 24 نتيجة.
- الواجهة: صفحة عربية `/library` وصفحات تفاصيل العناصر، ورابط من لوحة المشاريع. أضيفت `libraryItemToStudioPart(item)`؛ التحويل لا يتم إلا للأشكال والأبعاد المدعومة صراحة بوحدة mm، وإلا يعيد `null`.
- اختبارات الوحدة `npm test`، ESLint، TypeScript، توليد Prisma client، تدقيق حد الثغرات، وبناء الإنتاج كلها نجحت في GitHub Actions على رأس الفرع.
- GitHub Actions run #995 (`49907117039`): الوظيفتان `validate` و`Production image smoke test` انتهتا بنتيجة `success`.
- اختبار صورة الإنتاج شغّل PostgreSQL وRedis، وبنى الصورة وشغّل التطبيق؛ نجح تطبيق Migration على قاعدة فارغة، healthcheck، صفحات عامة ومسارات محمية، تدفقات الحسابات، وفحوص حفظ المشاريع.
- Playwright: `npx playwright test` شغّل 15 اختباراً؛ **15 passed**. تضمّن الاختباران الخاصان بالمكتبة: بحث المستخدم العادي وتصفية النتائج وفتح التفاصيل، ورفض محاولة الإضافة من مستخدم عادي (403).
- لم يتم تشغيل أوامر محلية في بيئة المساعد؛ التحقق النهائي تم عبر GitHub Actions على رأس الفرع المذكور.
- الحدود: لا تتضمن هذه الدفعة ملفات CAD قابلة للتنزيل لكل العناصر. محوّل Studio لا يخمن الأشكال أو المقاسات الناقصة. يجب التحقق من المصدر وإصدار المنتج والسماحات قبل التصنيع.
- الدمج والنشر: لم يحدثا. لا تغييرات على `main` أو Coolify أو الإنتاج. المهمة جاهزة لمراجعة PR وقرار المالك.


### 2026-12-17 — المهمة 5: تصنيع الأثاث (PR #104 — التحقق قيد الانتظار)
- الفرع: `task-5/furniture-manufacturing`، أُنشئ من أحدث `main` وقت بدء المهمة.
- PR: #104 — https://github.com/animosalaya-maker/3dblora/pull/104 (مفتوح، عادي، غير مدمج).
- رأس الفرع بعد استكمال الاختبارات الإضافية: `c8643809184e4454bb63d869e8fefe6a85f354b2`.
- أضيفت بيانات اتجاه العروق `length | width | none` إلى أجزاء القص. يتيح محرك التوزيع تدوير 90° فقط للقطع التي لا تملك اتجاه عروق محدداً أو التي تحمل `none`؛ اتجاه `length` أو `width` يمنع التدوير.
- أضيفت بيانات الحواف الملبّسة لكل قطعة، وحساب مقاس القص بخصم سماكة الشريط عن كل حافة محددة. إعدادات التصنيع الافتراضية: kerf ‏3 mm، شريط حواف 0.4 mm، ولوح 2800 × 2070 mm. سماكات الشريط المتاحة 0.4 و1 و2 mm.
- محرر الأثاث يعرض المقاس النهائي ومقاس القص، وإعدادات التصنيع، ورسماً لكل لوح، وعدد الألواح ونسبة الهدر التقديرية. القطع غير القابلة للوضع تظهر بتحذير ولا تُرسم ولا تدخل في DXF. أضيف تصدير DXF مستقل لتوزيع الألواح.
- إعدادات التصنيع الجديدة اختيارية ضمن Zod strict؛ المشاريع القديمة التي لا تحتويها تستخدم القيم الافتراضية. لا توجد migrations أو تغييرات في قاعدة البيانات.
- أضيفت اختبارات وحدة لمقاس القص بعد الشريط، ومنع تدوير القطع ذات العروق، والقطع الأكبر من اللوح، وعدد الألواح. أضيف اختبار Playwright لتغيير kerf ومقاس اللوح والتحقق من تغير العدد وتحميل DXF.
- الملفات المعدلة: `lib/cutlist.ts`, `lib/cabinet-sheet-layout.ts`, `lib/furniture-products.ts`, `lib/furniture-manufacturing.ts`, `lib/project-model.ts`, `app/editor/furniture/page.tsx`, `app/editor/furniture/furniture.css`, والاختبارات الجديدة تحت `tests/` و`e2e/`.
- التحقق النهائي: GitHub Actions run #1010 على commit `49a6e8e` اكتمل بنجاح. ESLint وTypeScript و`npm test` والـ production build جميعها ناجحة؛ اختبارات Playwright **16/16 ناجحة**، بما فيها اختبار إعداد kerf ومقاس اللوح وتغير عدد الألواح وتنزيل DXF، وحفظ/إعادة فتح الطاولة والكرسي والسرير والرف. نجحت أيضاً صورة الإنتاج، الترحيلات، healthcheck، تدفقات الحساب والحفظ، وتنظيف الحاويات. أصلحنا فشلَي Playwright السابقين بتحديد عنصر تحذير التصنيع عبر `.furniture-manufacturing-warning` وتحديد زر DXF باسمه الكامل. أُصلحت صياغة تحذيرات الأثاث التي كانت تقول خطأً إن kerf واتجاه العروق وتوزيع الألواح غير مشمولة؛ توضح الآن أن التوزيع تقديري ولا يتضمن مسارات CNC أو سماحات التشغيل. اختبار قديم للأبعاد الكسرية عولج بخيار `allowFractionalParts` الصريح لمسار الأثاث فقط. التغييرات اللاحقة على commit `49a6e8e` اقتصرت على توضيح نصوص التحذير وتحديث هذه الوثيقة. لم تُجرَ migrations، ولم تُعدّل الملفات المحمية، والـ PR مفتوح وغير مدمج ولم يحدث نشر.
- حدود التنفيذ: توزيع الألواح خوارزمية تقديرية وليس مخطط CNC أو اعتماد تصنيع. النسبة تقديرية وتعتمد مساحة الألواح المستخدمة؛ راجع الحواف واتجاه العروق وسماحات الورشة فعلياً.
- الحماية: لم تُعدّل `app/engineering/workspace/*` أو `lib/assistant-*` أو `app/api/assistant/*` أو `app/components/*` أو `app/library/*` أو `lib/library*`. لا دمج، ولا نشر، ولا تغيير إعدادات الإنتاج.
- الخطوة التالية: التحقق من CI على رأس PR #104، مراجعة diff وأي ملاحظات، ثم انتظار قرار المالك قبل الدمج أو النشر.


### 2026-12-17 — Task 6 (assistant) implementation in progress
- Agent/tool: ChatGPT GitHub integration.
- Branch: `task-6/assistant`, based on `main` commit `842e61bc5ec8edb16286a19bd7104c84d12078b6`.
- PR: #105 — https://github.com/animosalaya-maker/3dblora/pull/105 (draft; not merged).
- Current head at this note: `d3c277a21c242ef1fab945b809abed6b2fe1f10d`.
- Implemented so far:
  - Added a Gemini provider boundary in `lib/assistant-provider.ts`; engineering, cabinet-command and image-analysis endpoints use it. Gemini remains the only enabled provider and `GEMINI_MODEL` remains the model setting.
  - Added additive Prisma migration `202612170002_assistant` for account-private and per-user project-private conversations, message history, and assistant command audit records. Added server-side conversation ownership and project membership checks, with no shared cache headers on private conversation responses.
  - Added conversation, message and command-record API routes. Image messages are signature-checked and limited to 5 MB; image bytes are sent for the current request and are not stored in the message table.
  - Added a reusable private conversation panel to the dashboard, cabinet editor, furniture editor and engineering workspace.
  - Added preview/apply/cancel flow for cabinet and engineering assistant proposals. Project-scoped assistant command endpoints now check server-side project edit permissions; read-only project members cannot submit command requests.
  - Extended engineering Studio part commands to update only explicitly requested dimensions, position, rotation, colour or specification for an exact existing part code. Unknown part codes and scene/camera/reference edits are rejected by strict schemas; ring dimensions are revalidated.
  - Added unit tests for provider transport validation, conversation scope validation, partial Studio part updates and rejected scene/invalid commands.
- CI: GitHub Actions runs were observed for head `d3c277a...`: run #1046 (push) and run #1047 (pull_request). At the time of this note both were still running; inspect their final jobs before reporting test success.
- Not yet complete:
  - Draft assistant editing is still limited to existing drawing add/remove/layer operations; richer shape transforms/edits remain.
  - The requested full Playwright acceptance flow (mock Gemini, preview, apply, save, reload) has not yet been added.
  - Assistant-specific undo integration and end-to-end command-history verification remain.
  - Need final schema/client/build checks and security review of all editor entry points.
- Merge/deploy: not merged; no production deployment.
- Next step: wait for CI results, fix any reported failures, then add the missing acceptance tests and remaining Draft/undo work.
- Owner approvals still required: merge and any production deployment.


### 2026-12-17 — Task 6 follow-up progress
- Current branch head: `2cd8a16e6ccb05768c52299e84a67727e102f7a5`; PR #105 remains draft and is not merged.
- Additional implementation:
  - Draft assistant commands now include bounded `transform_shape` operations (translation, scale and rotation around the shape centre) using exact existing shape IDs; out-of-range geometry and scene/camera operations are rejected.
  - Added library-backed component insertion using `lib/library-to-part.ts`. The server supplies a bounded set of active library candidates to Gemini, requires an exact candidate item ID, converts only supported explicit-mm geometry, and rejects unsupported/ambiguous library items.
  - Added optional `GEMINI_MODEL_FAST` and `GEMINI_MODEL_COMPLEX` environment settings. Simple conversation replies use the fast model; CAD commands and image analysis use the complex model. Both fall back to the existing `GEMINI_MODEL`; Gemini remains the only provider.
  - Added an engineering assistant undo action for the last applied assistant proposal.
  - Added Playwright coverage for the first-part width-600 flow: mocked assistant response, preview, apply, audit record, save, reload, and a mocked rejected scene-edit request.
- CI evidence: validation job on commit `554f7a5dfcb82e11e7d9c3c41d6cd414cbd365e0` completed successfully: ESLint, TypeScript and all 375 unit tests passed (375/375). This run predates the later library-insertion and task-model commits, so it does not validate the current head.
- Current-head CI: push and pull_request runs were queued for `2cd8a16e6ccb05768c52299e84a67727e102f7a5`; final results still need inspection. Production image smoke and the new Playwright acceptance test have not yet been confirmed successful.
- Remaining: verify current-head lint/typecheck/unit tests/build and browser smoke; inspect/fix any failures; review private conversation isolation and audit transitions; complete final end-to-end verification. No merge or deployment.

### 2026-12-17 — Claude: assistant hand-over, library in Studio, calculations, files, merge
- #105 Task 6 (assistant) taken over from ChatGPT on the same branch: fixed the ambiguous Playwright assertion, added viewer-isolation checks; merged with all CI green.
- #106 Studio «من المكتبة»: search and insert sourced library parts (unique LIB-### codes; items without exact mm geometry cannot be inserted).
- #107 Per-discipline concept calculations with formulas and ok/warning/error status (§11). No strength/safety/compliance claims.
- #108 Assistant reads PDF attachments (signature-checked, 5 MB) and DXF summaries parsed in the browser (§7).
- #109 Concurrent editing: three-way merge of local edits with the latest saved version; idle editors follow new versions live (§8).
- Security sweep: every mutating API route checks origin and authentication; every project route checks ownership/membership; no secrets in the repository.
- Production: still `856d2bf`. Everything above is merged into `main` and NOT deployed; deployment needs the owner's explicit approval.
- Not done: WebSocket push (polling every 10 s), voice conversations beyond browser speech input, MFA/subscriptions (future per spec §14).

### 2026-12-17 (مساءً) — أدوات الشريط الكاملة، الصوت، الرسائل الخاصة والمنشن
- #113: كل أدوات شريط Draft من التصميم المعتمد تعمل فعلاً (قطع ناقص، نقطة، تهشير، تمديد، تحجيم، صفّ، شطف، تدوير زوايا، تفجير، بُعد زاوي، قطر، سهم توضيحي، جدول، قياس مسافة/مساحة/زاوية/حجم، بحث الأوامر، حفظ/طباعة سريع، تبديل Draft/Studio). `lib/cad-drawing-tools.ts` + اختبارات وحدات + `e2e/draft-tools.spec.ts`.
- #114: صوت المساعد (القسم 7): إدخال بالميكروفون عبر Web Speech API، قراءة الردود بصوت مع إيقاف مؤقت/استئناف/إيقاف. لا يُرسل صوت للخادم ولا مزوّد جديد. `lib/assistant-voice.ts`.
- #115: محادثة المشروع (القسم 8.3): رسائل خاصة بين الأعضاء ومنشن @ مع اقتراحات وفلاتر وشارة «لك». Migration إضافية `202612170003_project_message_private` (recipient_id, mention_ids). الرسائل الخاصة مفلترة في الخادم (messages, sync, resolve, delete).
- CI: كل الاختبارات ناجحة (395 وحدة، 21 Playwright).
- النشر: لم يُنشر شيء؛ الإنتاج ما زال على `856d2bf` بانتظار موافقة المالك.
- #117: تحديث مباشر (القسم 8.2) عبر Server-Sent Events: `/api/projects/[id]/events` يفحص PostgreSQL كل ثانيتين ويدفع التغييرات (نسخة، رسالة، حضور)، يعيد فحص الصلاحية كل 30 ثانية، ويتجدد كل 4 دقائق. الاستطلاع يبقى احتياطياً، ومؤشر «مباشر» في شريط الفريق.
- #118: محادثة صوتية مستمرة مع المساعد: استماع ← إرسال تلقائي ← رد بصوت ← استماع، مع زر إنهاء.
- المتبقي: MFA والاشتراكات (ميزات مستقبلية بقرار المالك). ملاحظة: إذا كان Traefik/Coolify يضغط أو يخزّن الاستجابات مؤقتاً، يجب التأكد بعد النشر أن مؤشر «مباشر» يظهر أخضر.

### 2026-12-17 (ليلاً) — مقارنة النسخ، العمل دون اتصال، ملفات CAD للمكتبة (PR #120)
- مقارنة نسختين (أو نسخة والتصميم الحالي) في سجل النسخ: الأبعاد، المعاملات، كل قطعة حسب الرمز، عناصر الرسم والطبقات، الملاحظات. `lib/version-diff.ts`.
- العمل دون اتصال: عند انقطاع الإنترنت يُحفظ التصميم على الجهاز (localStorage) ويُرفع تلقائياً عند عودة الاتصال مع baseVersion (تعارض النسخ يمر بنفس فحص 409). عند فتح المشروع لاحقاً مع تعديل غير مرفوع يظهر خيار «استرجاع ورفع» أو «تجاهل». `lib/offline-drafts.ts`.
- المكتبة: كل عنصر بمقاسات كاملة يحصل على رسم بمنظرين (علوي وأمامي) مع معاينة وتنزيل DXF وSVG، مولَّد من المقاسات المنشورة فقط. `lib/library-cad.ts`.
- CI: 406 اختبار وحدة، 23 Playwright ناجحة.
- النشر: لم يُنشر. المالك سينشر عبر Coolify.
- المتبقي من المواصفات: MFA والاشتراكات (مؤجلة بقرار المالك)، واختبار يدوي بأربعة حسابات على الإنتاج.


### 2026-12-20 — Repository audit and four-member collaboration acceptance coverage
- Agent: ChatGPT GitHub integration.
- Branch: `feat/project-sections-foundation`, based on main commit `59c2a8fe40787b9c735ab466a8241539db9a2596`.
- Audit reviewed the master specification, agent handoff, current status, README, Prisma schema/migrations, project CRUD/version APIs, access control, invitations/membership, presence/sync/SSE, team chat, engineering workspace, CAD model validation, CI workflow and existing Playwright coverage.
- Confirmed already implemented in main: project Owner/Editor/Reviewer/Viewer authorization, single-use invitation flow, private/team project messages and mentions, element references, presence heartbeat with per-member Draft/Studio mode, SSE updates, conflict-safe version saves, offline drafts, version comparison, library and furniture workflows, Gemini assistant, and the existing CI production-container smoke tests.
- Confirmed important remaining product gaps from the source/spec (not represented as completed): project-level multi-discipline sections sharing one project; full-site Arabic/English/Turkish localization (the dashboard currently exposes Arabic as a fixed label); deeper parametric CAD constraints/history and robust solid/B-rep kernel; broader discipline-specific validated geometry/calculations; security/backup/restore/load acceptance and production verification. MFA and subscriptions are explicitly future/owner-deferred items in §14.
- Added `e2e/team-four-users.spec.ts`: four independent accounts (Owner, Editor, Reviewer, Viewer) accept invitations, establish independent Draft/Studio presence, verify all four appear in the presence feed, verify role reporting, and assert that only the Editor/Owner can save while Reviewer/Viewer cannot.
- Test status: not yet run in this tool session. GitHub Actions must validate this branch head; do not report this new test as passing until the Playwright job completes.
- Merge/deploy: no merge to main and no Coolify deployment.
- Next step: inspect the CI result for this branch. Then proceed in small verified increments, beginning with the project-section architecture and its editor/data persistence integration; do not create disconnected section records that the editors cannot actually open or save.
- Owner approval still required for merge and production deployment.

### 2026-12-22 — مراجعة ChatGPT، الأقسام المباشرة، ولغات الواجهة
- #122 (ChatGPT): اختبار تعاون أربعة حسابات + تحديث التدقيق. دُمج.
- #123 (ChatGPT): أقسام هندسية متعددة داخل المشروع. قبل الدمج أضاف Claude: التحقق من نموذج القسم (`isSectionModelValid`؛ القسم الأول يجب أن يطابق فئة المشروع، والبقية أي نموذج مدعوم أو فارغ) ومنع حذف القسم الرئيسي (409). دُمج.
- #124: تزامن مباشر لكل قسم: `project_section_versions.author_id` (migration إضافية `202612220001_section_version_author`)، رؤوس الأقسام في البث المباشر، وProjectCollab يتابع القسم المفتوح.
- #125: لغات الواجهة (القسم 3 من المواصفات): العربية والإنجليزية والتركية. مبدّل لغة في الزاوية، كوكي `blora-lang`، `html lang/dir` من الخادم، وترجمة النصوص في المتصفح من `lib/i18n/ui.json` (المفتاح هو النص العربي). حقول الإدخال ومحتوى المستخدم لا تُترجم. لإضافة نص جديد: أضف مفتاحه العربي مع الإنجليزي والتركي في ui.json (اختبار `tests/i18n-dictionary.test.ts` يتحقق من اكتمال الترجمة).
- المتبقي: ترجمة نصوص lib (رسائل الحسابات والمساعد)، أدوات معمارية خاصة (جدران/أبواب/نوافذ) لقسم ARCHITECTURE، CAD بارامتري وقيود، MFA والاشتراكات.
- النشر: لم يُنشر. الإنتاج ما زال على `856d2bf`.

### 2026-12-22 — أدوات معمارية، قيود بارامترية، تحقق بخطوتين، خطط اشتراك (Claude)
- #127/#128: أدوات عمارة (جدار، غرفة، باب، نافذة، عمود، درج) + جدول الغرف وتصدير CSV.
- #129: حفظ تلقائي كل دقيقة، حدود Gemini لكل حساب، ظهور العنصر الذي يعمل عليه كل عضو (`202612220002_presence_focus`).
- #130: قفل العناصر (المالك يقفل؛ الخادم يرفض تعديل العنصر المقفل `ELEMENT_LOCKED`).
- #131: ترجمة 738 رسالة من الخادم والمكتبة (إنجليزي/تركي).
- #132: قيود بارامترية في Draft (أفقي، عمودي، طول، توازي، تعامد، تساوي، وصل طرفين، تثبيت، نصف قطر، عرض/ارتفاع مستطيل). حلّال إسقاط في `lib/cad-constraints.ts`، تُحفظ في `cadDrawing.constraints` وتُدمج بالمعرّف.
- #133: التحقق بخطوتين TOTP (RFC 6238) مع 10 رموز استرداد (`202612220003_user_mfa`). السر مشفّر AES-256-GCM بمفتاح مشتق من `AUTH_SECRET` (لا متغير جديد). تحذير: تغيير `AUTH_SECRET` يعطّل أسرار MFA الحالية.
- #134: خطط اشتراك FREE/PRO/TEAM (`202612220004_user_plan`): حدود المشاريع، طلبات المساعد اليومية، أعضاء المشروع. المسؤول يعيّن الخطة وتاريخ الانتهاء من لوحة الحسابات. الدفع الإلكتروني غير موصول: يحتاج قرار المالك بمزوّد الدفع ومفاتيحه.
- كل الـ migrations إضافية. CI أخضر لكل PR قبل الدمج.
- النشر: لم يُنشر بطلب المالك («كمل ولا تنشرش»). الإنتاج ما زال على `856d2bf`.
- المتبقي: ربط بوابة دفع (بعد اختيار المالك)، اختبار يدوي بأربعة حسابات على الإنتاج بعد النشر.

### 2026-12-22 (بعد الظهر) — تمديدات، تدفئة، ووضع Solid (Claude)
- #135–#137: تمديدات الكهرباء والمي والصرف داخل الجدران (`lib/cad-mep.ts`)، رموز حقيقية بمقاساتها، الأبواب والشبابيك بالمسارات، تدفئة أرضية وجدارية وموزع وكومبي، جدول كميات وكلفة، عرض 3D، أوامر المساعد.
- #138: وضع «Solid»: محرك OpenCascade (replicad) في Web Worker، شجرة خطوات، تصدير STEP/STL (`lib/solid-model.ts`).
- #139: تركيب وحركة (دوران/انزلاق)، تفكيك، قائمة قطع، فحص تداخل.
- #140: قطع قياسية (براغي، صواميل، ورد، رولمانات، تروس، أعمدة، نوابض، مواتير IEC).
- #141: حسابات هندسية (موتور، طرمبة، مروحة، سخان، صوبة، إنارة، نابض، تروس) — تقريبية.
- #142: قوالب أجهزة (موتور، طرمبات، سخان، صوبة، لمبة، كرسي حلاقة، ماكينة حلاقة، دراجة نارية، سيارة).
- #143: أوامر المساعد للمجسمات + تحجيم طرمبة بير على الخادم.
- #144: عرض واقعي (خامات PBR، إضاءة، ظلال).
- #145: استيراد STEP/STL (جدول `cad_models`، migration إضافية `202612220005_cad_models`).
- #146: مكتبة قطع حقيقية (2041 قطعة STEP من FreeCAD Parts Library بترخيص CC-BY 3.0) تُبنى داخل صورة Docker من commit مثبّت؛ صفحة `/licenses` (مطلوبة بالترخيص، لا تُحذف).
- ملاحظة: بناء Docker الآن يحمّل مكتبة FreeCAD (~1.4 GB مصدر، ~63 MB ناتج) — أول بناء على Coolify أبطأ، وبعدها يُخزّن.
- النشر: لم يُنشر. الإنتاج ما زال على `856d2bf`.
- المتبقي: تحسين أشكال القوالب (منحنيات أدق للسيارة والدراجة)، مكتبات KiCad وPoly Haven، اختبار يدوي على الإنتاج بعد النشر.
### مكتبة القطع الكاملة (Dec 2026)
- `scripts/build-parts-library.mjs` يبني المكتبة من FreeCAD Parts Library (CC-BY 3.0، كاملة بما فيها الجنازير) ونماذج KiCad ثلاثية الأبعاد (CC-BY-SA 4.0 مع الاستثناء) — نحو 6600 قطعة، ≈ 490 MB مضغوطة، تُبنى في مرحلة `parts` بالـ Dockerfile.
- منافذ الدبابيس (Pin headers/sockets، آلاف المتغيرات) تُولَّد بارامترياً من `standard-parts` (`pinHeader`) بدل تخزينها.
- نصوص التراخيص تُنسخ إلى `public/parts/licenses/`؛ صفحة `/licenses` تذكر المصدرين. لا أسماء مصادر داخل الواجهة.

### 2026-12-22/23 — owner feedback round (merged to main; deployed only up to #154, rest awaits «ارفع»)
- #148 parts library (FreeCAD + KiCad), #149 i18n coverage, #150 production package, #151 engine generator, #152 lighter Docker build (parts stage before Next build, no lint/tsc in Docker), #153/#154 wide workspace and collapsed concept preview — deployed 2026-12-22.
- #155 workspace as one screen (top bar menus, side tabs, Latin digits), #156 assistant continuous voice dictation + suggestions, #157 view switcher (2D / 3D / dimensions / all), #158 new-project picker + support page, #159 parts catalogue (car parts, cables, electrical), this PR: support inbox in the admin panel (tables support_tickets / support_replies, additive migration 202612230001).
- Pending owner actions: set `SUPPORT_INBOX_EMAIL` in Coolify (owner gave the address in chat; not stored in the repo) and switch the assistant to a faster Gemini Flash model (approved, needs Coolify env change). Deploy only when the owner says «ارفع».
- 2026-12-23 machines (branch machines/designer): `lib/machine-generator.ts` — 8 parametric industrial machines (large 3D printer, CNC router, plastic injection machine with chair/bucket/crate mould, tire building machine, tire curing press, coil winder, 4-column hydraulic press, conveyor) plus machine building blocks (profile, linear rail, NEMA stepper, lead screw, hydraulic cylinder, roller, heater band, cabinet, hopper). Moving axes animate. Parts named "(جاهز)" are planned as bought in the production package. New-project picker has a «آلات ومكائن تصنيع» group. Tests: `tests/machine-generator.test.ts`. Not deployed.
- 2026-12-23 moulds section (branch molds/section): «القوالب» button in Solid mode opens `MoldsPanel` — mould type chosen per part from material, shape and process (`moldKind`: injection with plastic shrinkage, rubber compression with flash groove, sand casting / die casting with metal shrinkage, sheet-metal punch & die, none for bought or machined parts), STEP/STL per part, one mould for several selected parts (`combineForMold` + runner), all moulds as ZIP (worker message `molds`). NEMA 17/23 motors in the machines now use the real motor STEP files from the parts library. PRO plan gate unchanged (`planLimits.molds`). Not deployed.
- 2026-12-23 "how it is made" (branch parts/explode): Solid-mode button «كيف بتنصنع» isolates the selected part and animates its process in the viewer (`app/engineering/workspace/makeAnimation.ts`): mould halves close, material fills hot and cools, mould opens and the part ejects (injection, die/sand casting, rubber, concrete); punch and die for sheet metal; stock block cut down for turning/milling/routing; layer-by-layer growth for printing and springs; bought parts labelled. Captions per stage, steps list, play/pause/restart, previous/next part. Worker message `moldMesh` returns mould halves as meshes. «تفكيك وتركيب» animates the exploded view in and out. e2e: solid-designer spec. Not deployed.
- 2026-12-23 standards library (branch parts/standards): `lib/standard-catalog.ts` draws parts from ISO/DIN/EN dimension tables — socket/hex/button/countersunk/set screws, threaded rod, nuts (regular, thin, nylon), washers (flat, large, spring), dowel pins, parallel keys by shaft diameter, deep-groove and thrust bearings, IPE/HEA/UPN/angles/hollow sections/pipes/flat and round bar, aluminium T-slot. Parts keep their spec in `solid.standard` (additive optional field); the part panel shows the spec and redraws the part when a number changes (keeping steps the user added), with a "not a stock length, nearest is …" hint. Assistant command `add_standard`. Tests: `tests/standard-catalog.test.ts`. Not deployed.
- 2026-12-23 standards in full detail (branch parts/standards-detail): new solid feature `thread` (real ISO 68-1 helical thread, cut it for internal threads). Standard parts now carry the table details: screw head chamfers, under-head radius, hex-socket depth t and 118° drill point, thread length b (ISO 4762 2d+12; ISO 4014 by length band), washer face dw/c and 30° head chamfers on hex bolts and nuts, 120° countersinks in nuts, nylon collar, pin chamfers by size, key edge chamfers, deep-groove bearings with raceway grooves, balls, cage and 2Z/2RS shields, thrust bearings with washers and balls, IPE/HEA root radii, UPN 8 % flange taper with root/toe radii, angle root/toe radii. Each part has an official designation with grade (e.g. "ISO 4762 - M8×30 - 12.9"; stainless grades set the material). Option «سن حقيقي» draws real threads. Test compares against the FreeCAD library STEP files (screws, nut, washer outside, IPE, HEA, angle, 608 bearing outside) when present locally.
- 2026-12-23 doors, windows and shopfronts (branch joinery/facades): `lib/joinery.ts` — profile systems (PVC 70 with steel, aluminium 60 thermal break, aluminium 45 shopfront, aluminium sliding) with typical Turkish-catalogue deductions; a front is columns × cells (fixed, side-hung, tilt & turn, single/double door, sliding, panel). Computes cut list with mitres, thresholds under doors, mullions/transoms, sash/door/glass sizes, beads, gaskets, PVC steel reinforcement, hardware, weights, cost from user prices, cutting plan on stock bars (FFD, kerf 4, trim 10), elevation SVG with opening symbols and dimension chains, and 3D solids with opening sashes/doors. Spec stored on the frame solid (`solid.joinery`, additive). UI: «واجهة / باب / شباك» in Solid mode (JoineryPanel: CSV, workshop print), new-project tiles, assistant `add_facade`. Tests: `tests/joinery.test.ts`. Not deployed.
- 2026-12-23 four views for 3D designs (branch views/solid-2d): 2D tab of a project with solids shows `SolidDrawingView` — automatic front/side/top drawing with overall dimensions and title block (whole design or one part; SVG / A3 print; worker message `drawing`, `drawingSheetSvg`), with a switch back to the free drawing board; «الكل» shows 2D + the real 3D designer + dimensions. 3D: click a part to select it, «قياس» measures between two clicked points (distance and X/Y/Z). Visibility tools: show selected only, hide selected, show all, hide/show/isolate groups (standard parts, bought parts, glass, each material) — `lib/solid-groups.ts`; assistant commands `isolate`, `show_all`, `group_visibility`. Not deployed.
- 2026-12-23 installation & manufacturing detail (branch install/guides): `lib/mep-install.ts` — installation guide for routed electricity/water: DIN 18015-3 chase zones, conduit Ø and chase size per cable, NYM-J cable spec, breaker and RCD per circuit, voltage-drop check (warns > 3 %), ceiling junction boxes and connector counts, PPR pipe sizes, fittings (elbows, tees, wall elbows), drain falls 2 % / 1 % with level drop warnings, pressure test (EN 806-4), wet-room zones, step-by-step order of work, and the cable/pipe saving of the chained routing vs one run per point. CAD board: «دليل التركيب» (printable) and a saving line under the quantities. Joinery: `installation()` / `installationSvg()` — wall opening with fitting gap, fixings 150 mm from corners and every 700/800 mm and beside mullions, hinge and handle heights, joint section (foam, inner vapour seal, outer weather seal), installation steps; new «التركيب» tab and in the workshop print. Production: `fittingNote()` adds tightening torques (VDI 2230 reference values per grade) and fits (bearings k5/j6–H7, pins m6/H7, keys N9/P9) to assembly steps; drawings carry ISO 2768-m / Ra 3.2 general notes; injection/die-cast moulds get ejector pins and cooling channels, and an undercut check from the section profile. Machines: Z lead screws in 6201 bearings (printer), conveyor drums in 6206-2RS bearings, from the standards library. Not deployed.

## 2026-12-23 — مقاسات قابلة للتعديل لكل تصميم + «تغيير المقاس» (branch parts/resize)
- `template {id, prefix, params}` اختياري على أول قطعة من أي تصميم مولَّد (آلات، محركات، أجهزة) — `rebuildTemplate` يعيد رسمه بأرقام جديدة مكان قطعه القديمة.
- `lib/solid-resize.ts` `resizeSolid`: تغيير الطول/العرض/الارتفاع بتعديل أرقام الخطوات (مش مطّ الشكل)؛ الثقوب والسن والتدويرات وسماكة الجدران تبقى بقياسها الحقيقي؛ يتتبع الدوران بمضاعفات 90°؛ خيار تكبير متناسق.
- واجهة: `SizePanels.tsx` (TemplateSpec, ResizePanel) في SolidDesigner؛ مخفية لقطع المواصفات والواجهات (لها نماذجها).
- غير منشور.

## 2026-12-23 — رجوع/إعادة محفوظ مع المشروع + كل الأرقام قابلة للتعديل + آلات من قطع حقيقية (branch parts/history)
- `lib/model-history.ts`: diff/patch قابل للعكس بين نسختين من النموذج (القوائم ذات `id` تُقارن عنصراً عنصراً، فالرجوع لا يمسح تعديلات عضو آخر)، `describePatch` لعناوين عربية للخطوات.
- جدول جديد `project_history_steps` (migration 202612230002، إضافي فقط) و`/api/projects/[id]/history` (GET آخر 200 خطوة للقسم، POST خطوات جديدة/تبديل الرجوع — فقط صاحب الخطوة).
- `useDesignHistory.tsx` + `HistoryBar` في محرر الهندسة: «رجوع / إعادة / الخطوات» + Ctrl+Z/Ctrl+Y (لوحة 2D تحتفظ بـ Ctrl+Z الخاص بها)؛ الخطوات تُحفظ تلقائياً وتبقى بعد إغلاق المتصفح؛ تحميل المشروع/المزامنة/تبديل القسم ليس خطوة.
- محرر الخطوات: حقول إضافية (زاوية الدوران الجزئي، مقياس قطع المكتبة).
- آلة CNC: الطاولة من علب EN 10219 100×100×4 حقيقية (10 قطع) + صاج 40؛ شطف حواف العربات؛ تدوير حواف رأس المكبس الهيدروليكي.
- اختبارات: model-history (4)، كل الآلات تُبنى. غير منشور.

## 2026-12-23 — العمل بدون إنترنت (branch app/offline)
- `public/sw.js` (service worker): الصفحات وبيانات المشاريع شبكة أولاً ثم نسخة الجهاز؛ كود الموقع والمحرك (wasm) والخطوط ومكتبة القطع من الجهاز أولاً؛ تسجيل الخروج يمسح الصفحات وبيانات المشاريع المخزنة. المساعد والبث المباشر بدون تخزين.
- `app/manifest.ts`: تثبيت الموقع كتطبيق (start_url /engineering). `app/components/OfflineSupport.tsx`: تسجيل الـ SW (إنتاج فقط) + شريط «بدون إنترنت».
- `lib/offline-projects.ts`: مشروع جديد بدون إنترنت يُحفظ على الجهاز (`local-…`) ويُنشأ على السيرفر تلقائياً عند عودة الاتصال ثم يفتح برقمه الحقيقي؛ قائمة بها في /engineering.
- مكتبة القطع: زر «نزّل المكتبة كلها» (≈ 490 MB) / «احذفها من الجهاز»؛ القطع المستعملة تُحفظ تلقائياً.
- اختُبر الـ SW بـ Playwright (تحكم، قطعة من الكاش بدون نت، صفحة مفتوحة سابقاً بدون نت، صفحة بديلة). غير منشور.

## 2026-12-23 — برنامج ويندوز + إشعار «يوجد تحديث» (branch app/desktop)
- `desktop/`: تطبيق Electron (نافذة على belora.alaya.business، روابط خارجية بالمتصفح، تسجيل Google داخل النافذة)، مثبّت NSIS لكل مستخدم (اختصار سطح المكتب/ابدأ، يظهر في «التطبيقات» مع إلغاء التثبيت)، يُبنى على Linux بدون wine: `node build-win.mjs` (electron-builder dir → resedit للأيقونة → makensis → latest.yml). التحديثات من GitHub Releases (`--publish`).
- `app/components/OfflineSupport.tsx`: إشعار «يوجد تحديث» أعلى اليمين — للموقع عند نشر نسخة جديدة (`/api/version` مقابل `NEXT_PUBLIC_BUILD_ID` من next.config) وللبرنامج عند صدور مثبّت جديد (preload `bloraDesktop`). رابط «برنامج ويندوز» في /engineering.
- المثبّت غير موقّع بعد (تحذير SmartScreen). لم يُنشر أي إصدار بعد — النشر بأمر المالك («ارفع»): `cd desktop && npm ci && node build-win.mjs --publish`.

## 2026-12-23 — كل الآلات من قطع حقيقية (branch parts/machines-real)
- `lib/real-components.ts`: سكك HIWIN HGR15–35 (مقطع ومجاري الكرات وثقوب بخطوة 60/80 مع غاطس) وعربات HGH..CA بأبعاد الكتالوج، NEMA 34 حسب NEMA ICS 16، أسطوانات ISO 6020-2 بأقطار وأذرع ISO 3320، أعمدة/جلب توجيه القالب ISO 8017/8018 ودبابيس قذف ISO 6751.
- الطابعة 3D: الهيكل من بروفايلات T-slot حقيقية (قطعة لكل طول) على أقدام تسوية M16، سكك وعربات HIWIN على Y وX، جسر وبروفايلات السرير قطع مستقلة. CNC: سكك HGR25 + 4 عربات للجسر، سكك HGR20 + 4 عربات لعربة Y. الحقن: أعمدة ربط EN 10060 منفصلة + صواميل، توجيه القالب، حلقة التمركز، دبابيس القذف. لف الكويلات: أرجل علب 60×60×3. السير: بروفايلات 4080/4040. بناء الإطارات: رولمانات 6211. وحدات: بروفايل/سكة/أسطوانة حقيقية.
- كل الآلات تُبنى (اختبار machine-generator). غير منشور.

## 2026-12-24 — المساعد يرد على التحية + صوت يشتغل ببرنامج ويندوز (branch fix/assistant-voice)
- الإنتاج: طلب «كيفك» للمساعد الهندسي انتهى بـ 504 بعد 35 ثانية (البرومبت الكامل ثقيل). الآن: `isSmallTalk` يرد على التحية/الشكر/الدردشة القصيرة بالموديل السريع ببرومبت قصير؛ مهلة السيرفر 58 ثانية.
- الصوت: التعرّف المدمج بالمتصفح لا يعمل داخل Electron (خطأ network ثم يعيد التشغيل بصمت). `app/components/voiceRecorder.ts` يسجّل الميكروفون → WAV 16kHz → `/api/assistant/transcribe` (Gemini، حد دقيقة) ويُستعمل تلقائياً في برنامج ويندوز أو عند فشل التعرّف المدمج. اختُبر التسجيل وصيغة WAV بـ Playwright (ميكروفون وهمي).
- يحتاج رفع الموقع ليصل للبرنامج (البرنامج يفتح الموقع المباشر).

## 2026-12-24 — الواجهة شاشة وحدة على الكمبيوتر + عجلة الماوس (branch fix/one-screen)
- كانت منطقة المحرر تنزل لتحت (الرسم وأدواته أطول من الشاشة)، وعجلة الماوس فوق الرسم كانت تكبّر وتنزّل الصفحة معاً (React onWheel سلبي فلا يمنع التمرير).
- الآن (≥801px): منطقة المحرر flex بلا تمرير، المحرر الأخير يملأ الباقي؛ لوحة 2D: الأشرطة ثابتة والرسم يملأ، صفوف الطبقات والتحويل سطر واحد؛ شريط الأيقونات والخصائص يتمرران داخلياً فقط؛ Solid وStudio وكل الأوضاع تملأ بلا تمرير خارجي. التبويبات وأزرار الرجوع بسطر واحد (`editor-toprow`).
- العجلة: مستمع `wheel` غير سلبي على SVG مع preventDefault.
- اختُبر بصفحة تجريبية بالمكونات الحقيقية (1366×768 و2560×1271): لا تمرير للصفحة ولا للمحرر، العجلة تكبّر فقط. واختبار e2e جديد في CI بنفس الشروط على التطبيق الحقيقي.

## 2026-12-24 — ترتيب الواجهة (branch ui/compact)
- الصف العلوي: عنوان صغير + القسم + زر «⚙ الإعدادات» (يخفي/يظهر اللوحة ويتذكّر الاختيار) + تصدير ▾ + المساعد + الأعضاء + حفظ + حفظ تلقائي، كلها بنفس الحجم وبسطر واحد.
- لوحة 2D: تبويبات الشريط والأدوات السريعة بسطر واحد؛ فتح/تنزيل/طباعة داخل «ملف ▾»؛ ملء الشاشة/الخصائص/تركيز أيقونات؛ أُزيل مبدّل Draft/Studio المكرر؛ الرسم يملأ صندوقه بالكامل (viewBox بنفس نسب الصندوق).

## 2026-12-24 — أدوات أوتوكاد، الدفعة 1 (branch cad/autocad-1)
- `lib/cad-autocad-tools.ts` (+ tests): PLINE، SPLINE، XLINE، RAY، DONUT، REVCLOUD، MOVE/COPY بنقطة أساس، STRETCH، BREAK، JOIN، LENGTHEN، ALIGN، ARRAYPOLAR، ARRAYPATH، MATCHPROP، DIVIDE، MEASURE، DIMRADIUS، DIMLINEAR، DIMCONTINUE، DIMBASELINE، DIMARC.
- لوحة 2D: لوحات «رسم +» و«تعديل +» بالرئيسية و«أبعاد +» بتعليقات وأبعاد؛ معاينة النقاط؛ دبل كليك/Enter لإنهاء الخط المتصل والمنحنى؛ حقول الأرقام تظهر حسب الأداة. جُرّبت بالمتصفح (رسم، كسر، تحريك، تطويل، صفّ دائري).

## 2026-12-24 — أدوات أوتوكاد، الدفعة 2 (branch cad/autocad-2)
- `lib/cad-styles.ts` (+ `tests/cad-styles.test.ts`): أنواع الخطوط (متصل، متقطع، مخفي، محوري، شبح، منقّط، شرطة ونقطة)، سماكات ISO من 0.05 حتى 2.11 mm، لون لكل عنصر أو لكل طبقة («حسب الطبقة» افتراضياً).
- البلوكات: BLOCK (اسم + نقطة أساس)، INSERT (مقياس، دوران، خصائص `{{اسم}}` بالنص)، EXPLODE؛ تحديد جزء يحدد البلوك كله. محفوظة في `cadDrawing.blocks` (حتى 200).
- نمط الأبعاد: أرقام عشرية، الوحدة، حجم النص، شرطات الأطراف — `cadDrawing.dimStyle`.
- التصدير: DXF فيه جدول LTYPE والسماكة (370) واللون (420) لكل طبقة وعنصر؛ SVG فيه التقطيع والسماكة واللون ودقة الأبعاد.
- حقول اختيارية بالـ schema بس، ما في migration. غير منشور.

## 2026-12-24 — أدوات أوتوكاد، الدفعة 3: ورقة الطباعة (branch cad/autocad-3)
- `lib/cad-layout.ts` (+ `tests/cad-layout.test.ts`): ورق A4–A0 عرضي/طولي، إطار ISO 5457، جدول عنوان 180 mm، مقياس 1:N حقيقي أو تلقائي (أكبر مقياس قياسي بيناسب)، مسطرة مقياس، سماكات وأنواع خطوط حقيقية بالـ mm، أسود وأبيض أو ألوان (الألوان الفاتحة بتنطبع أسود).
- PDF متجه بالمتصفح (pdf-lib + fontkit) — العربي بيتشكّل صح عن طريق fontkit (النص بيتمرر منطقي، مش مقلوب). `lib/pdf-arabic.ts` انفصل عن `pdf-fonts.ts` لأنه هداك فيه node:fs.
- `CadSheetDialog.tsx`: تبويب «إخراج» ← «ورقة الطباعة»: معاينة حيّة، تنزيل PDF، طباعة. إعدادات الورقة محفوظة بـ `cadDrawing.sheet` (حقل اختياري، ما في migration). غير منشور.
- ملاحظة: `lib/engineering-pdf.ts` لسا بيستعمل التشكيل اليدوي القديم (الحروف بتطلع منفصلة) — ممكن نصلحه بنفس طريقة fontkit لاحقاً.

## 2026-12-24 — إصلاح النص بملفات PDF (branch pdf/arabic-shaping)
- مشكلة قديمة: `embedArabicPdfFonts` بيرجع Noto Sans Arabic، وهالخط ما فيه حروف لاتينية، فكل النص الإنكليزي بـ PDF التصنيع والخزائن (CUT LIST، العناوين، الوحدات) كان يطلع مربعات، والعربي كان يطلع حروف منفصلة.
- `drawPdfText` صار يقسم السطر لمقاطع: العربي بخط Noto (fontkit بيشكّله صح)، واللاتيني بـ Helvetica، والسطر المختلط بيترتب من اليمين لليسار (`pdfVisualRuns` بـ `lib/pdf-arabic.ts`). ورقة الطباعة بتستعمل نفس الدالة.
- `tests/pdf-arabic.test.ts`. تم التحقق بصرياً بـ pdftoppm (قبل: مربعات، بعد: نص صحيح). غير منشور.

## 2026-12-24 — أدوات أوتوكاد، الدفعة 4 (branch cad/autocad-4)
- `lib/cad-osnap.ts` (+ `tests/cad-osnap.test.ts`): التقاط كائنات كامل (OSNAP): نهاية، منتصف، مركز، ربع الدائرة، تقاطع (خط/خط، خط/دائرة، دائرة/دائرة)، عمودي ومماس من آخر نقطة، أقرب نقطة. الأوضاع بتنختار من «معلمات» وبتنحفظ بالمتصفح، وفي علامة صفرا بشكل أوتوكاد مع اسم الالتقاط.
- POLYGON (مضلع منتظم داخل/حول دائرة)، QSELECT (تحديد حسب النوع/الطبقة/اللون) وعزل الطبقات (LAYISO/LAYUNISO) بتبويب «إدارة».
- ما في تغيير بالـ schema. غير منشور.

## 2026-12-25 — أوراق طباعة متعددة ومناظر (branch cad/layouts)
- `lib/cad-layout.ts`: `CadLayoutSheet` (لحد 20 ورقة) وكل ورقة فيها `viewports` (لحد 12): مكان وحجم على الورقة، مقياس خاص (أو تلقائي)، مركز الرسمة، وطبقات مخفية خاصة بالمنظر. `buildCadLayoutPdf` بيعمل صفحة لكل ورقة، وكل منظر مقصوص على حدوده (clip)، والمقياس بجدول العنوان «كما هو موضح» إذا المقاييس مختلفة. الورقة القديمة `sheet` بتتحول لحالها لورقة وحدة (`layoutSheets`).
- `CadSheetDialog.tsx`: تبويبات أوراق (جديدة/نسخ/حذف/اسم)، قائمة مناظر، سحب المنظر أو تحريك الرسمة جواه، تكبير من الزاوية، PDF لكل الأوراق أو ورقة وحدة.
- Schema: `cadDrawing.sheets` اختياري (ما في migration). Tests بـ `tests/cad-layout.test.ts`. غير منشور.

## 2026-12-25 — مراجع خارجية XREF (branch cad/xref)
- `lib/cad-xref.ts` (+ `tests/cad-xref.test.ts`): ربط رسمة 2D من مشروع تاني (نقطة إدراج، مقياس، دوران، ظاهر/باهت). بتنعرض على طبقات «اسم|طبقة»، والالتقاط بيشتغل عليها، وبتطلع بالـ DXF/SVG/PDF وورقة الطباعة. تحديث تلقائي لما ينفتح الرسم وزر «تحديث»، «دمج» (BIND) و«فك الربط» (DETACH).
- الربط بيقرا المشروع التاني من `GET /api/projects/[id]` (نفس فحص الصلاحيات). نسخة من الرسمة بتنحفظ مع المشروع (لحد 300KB للمرجع و450KB للكل) لحتى تبيّن بدون إنترنت. ملاحظة صلاحيات: أي حدا عنده وصول للمشروع اللي فيه الربط بيشوف النسخة المحفوظة — متل النسخ واللصق.
- ما في مراجع متداخلة (بس رسمة المشروع نفسها)، فما في حلقات. Schema: `cadDrawing.xrefs` اختياري؛ `cadShapeSchema` و`cadLayerStylesSchema` صاروا مُصدَّرين. غير منشور.

## 2026-12-25 — ملفات أوتوكاد .lin و .pat (branch cad/lin-pat)
- `lib/cad-patterns.ts` (+ `tests/cad-patterns.test.ts`): قراءة ملفات .lin (أنواع خطوط، والمعقدة متل GAS_LINE بتحتفظ بالشرطات والفراغات بدون النص/الأشكال) وملفات .pat (أنماط تظليل بكل عائلات الخطوط والتقطيع). ملفات acad.* بالإنش بتتحول لـ mm تلقائياً، وacadiso.* بالـ mm.
- 7 أنماط جاهزة دايماً (ANSI31، ANSI32، ANSI37، NET، BRICK، DOTS، DASH). أداة «تهشير» صار فيها اختيار النمط، المقياس والزاوية؛ التظليل بيطلع كمجموعة وحدة.
- أنواع الخطوط المحمّلة (`lt:NAME`) بتشتغل على الشاشة، بالـ DXF (جدول LTYPE) وبورقة الطباعة. تبويب «إدارة» ← «تحميل أنواع خطوط/أنماط تظليل» و«شيل غير المستعمل».
- Schema: `cadDrawing.linetypes` و`cadDrawing.hatchPatterns` اختياريين، و`linetype` صار يقبل `lt:NAME`. غير منشور.

## 2026-12-25 — رسومات كبيرة (المرحلة 1 من «قوة أوتوكاد») (branch cad/perf)
- الحد صار 100,000 عنصر بالرسمة (كان 5,000) و2 مليون نقطة؛ استيراد DXF لحد 100,000 عنصر وملفات لحد 60MB.
- فوق 3,000 عنصر اللوحة بترسم على canvas (`cadCanvas.ts`) مع فهرس شبكي (`lib/cad-spatial.ts`) للرسم الظاهر بس والالتقاط والاختيار؛ أثناء التحريك/التكبير على رسومات فوق 20,000 بيتحرك آخر إطار فوراً والرسم الكامل بيلحق. تحت 3,000 كل شي SVG متل قبل (الـ e2e ما تغيّر).
- قياس بالمتصفح (headless، بدون GPU): 100,000 عنصر — اختيار 18ms، حذف/تراجع ~240ms، تحريك الماوس والالتقاط متل الرسمة الفاضية.
- `Math.min(...array)` كان بيوقع الموقع فوق ~100k نقطة → `lib/array-bounds.ts`.
- سجل التعديلات: diff وundo صاروا خطيين (كانوا O(n²): 6 ثواني لتعديل وحد على 100k). خطوات أكبر من حد السيرفر ما عاد تنعاد للأبد (4xx بتنشال من الطابور).
- الحفظ: الموديلات الكبيرة بتنبعت gzip (`lib/json-body.ts`)، والسيرفر بيقبل `Content-Encoding: gzip` (6MB مضغوط / 24MB نص) بـ `readModelRequestText` على مسارات المشاريع والأقسام والنسخ.
- ⚠️ ملاحظة للمالك: كل حفظ بيعمل نسخة كاملة من الموديل بقاعدة البيانات؛ رسمة 100k (~10MB) × حفظات كتير بتكبّر القاعدة. بيلزم قرار (مثلاً الاحتفاظ بآخر N نسخة كاملة) — ما عملت شي لأنه حذف بيانات بيحتاج موافقة. المسودات بدون إنترنت (localStorage) ما بتنحفظ للرسومات الكبيرة.
- Tests: `tests/cad-big-drawings.test.ts`. غير منشور.

## 2026-12-25 — فتح ملفات DWG + DXF كامل متوافق مع أوتوكاد (المرحلة 2) (branch cad/dwg)
- فتح DWG: الملف بيروح لـ `POST /api/cad/dwg?to=dxf` والسيرفر بيحوّله بـ `dwg2dxf` من GNU LibreDWG 0.13.3 (GPL-3.0، برنامج منفصل) وبعدين بينفتح متل أي DXF. جُرّب على ملفات اختبار DWG 2000 و2018.
- الحماية (الملف من المستخدم ولـ LibreDWG مشاكل أمنية معروفة): مجلد مؤقت لكل تحويل، بدون shell، حد 60 ثانية، `prlimit` (ذاكرة 2GB، CPU 60s، حجم ملف)، مستخدم غير root (uid 10001) لما السيرفر شغال root، حد 40MB، تسجيل دخول وrate limit. ⚠️ للمالك: هاد بيضيف كود C بيقرأ ملفات من الناس على السيرفر — الحدود فوق بتقلل الخطر بس ما بتلغيه.
- Dockerfile: مرحلة `dwgtools` بتبني dwg2dxf من tarball مثبّت بالـ sha256 (حوالي 6 دقايق أول مرة، وبعدين cache)، بعد مرحلة parts وقبل build لحتى ما يشتغلوا مع بعض.
- كتابة DWG ما انعملت: كاتب LibreDWG تجريبي وضيّع عناصر بالتجارب. بدالها:
- `lib/cad-dxf-full.ts`: DXF AutoCAD 2000 كامل (handles، owners، subclass markers، جداول، model/paper space، dictionaries). تحقق بـ ezdxf: 0 أخطاء. الـ DXF القديم (`buildCadDrawingDxf`) كان بيفشل بالقراءة الصارمة (LWPOLYLINE بدون AcDbPolyline). صار التصدير من لوحة الرسم، صفحة المكتبة، DXF التصنيع وDXF الخزائن بالشكل الكامل. (`lib/engineering-dxf.ts` لسا بالشكل القديم.)
- حدود استيراد DXF: 64MB و3 مليون زوج.
- Tests: `tests/cad-dxf-full.test.ts`، `e2e/dwg-import.spec.ts` (على صورة Docker). غير منشور.

## 2026-12-25 — أبعاد مربوطة وقيود كاملة (المرحلة 3) (branch cad/constraints)
- أبعاد مربوطة (DIMASSOC): البُعد اللي بينرسم بأداة «قياس» على نقاط ملتقطة (نهاية، منتصف، مركز، ربع دائرة، أقرب نقطة) بينحفظ معه `assoc` (العنصر + نوع النقطة + رقمها) وبيلحق العنصر لما يتحرك أو يتغيّر حجمه (`applyDimAssociations` بـ `lib/cad-osnap.ts`، بعد حل القيود). إذا انمسح العنصر، الطرف بينفك. سحب البُعد لحاله بيفك ربطه. «فك ربط المحدد» و«أبعاد مربوطة» بلوحة نمط الأبعاد.
- قيود جديدة (`lib/cad-constraints.ts`): على استقامة، نفس المركز، تساوي نصف القطر، مماس (خط/دائرة)، زاوية بين خطين، مسافة بين نقطتين، تناظر حول محور. Schema: `cadConstraintSchema` + حقل `assoc` بالأشكال (اختياري).
- إصلاح: نص الأبعاد كان ينقلب («mm 300.0») بالصفحة العربية.
- Tests: `tests/cad-constraints-more.test.ts`، وتجربة associations بـ `tests/cad-osnap.test.ts`. غير منشور.

## 2026-12-25 — بلوكات ذكية واستخراج البيانات (المرحلة 4) (branch cad/dynblocks)
- `lib/cad-dynamic-blocks.ts` (+ tests): مقاسات (STRETCH: كل نقطة بعد نص البلوك بتتحرك بفرق المقاس، متل عرض الباب)، حالات ظهور، قلب أفقي/عمودي، وسجل لكل بلوك مُدرج (`cadDrawing.blockInstances`) لحتى ينعدّل بعدين.
- تبويب «إدراج» ← «بلوكات ذكية»: تعريف المقاسات والحالات للبلوك المختار، وتغيير مقاسات/حالة/قلب/خصائص البلوك المحدد (بيتولّد من جديد بنفس المجموعة).
- استخراج البيانات (DATAEXTRACTION): CSV بعدد كل بلوك وخصائصه ومقاساته (محمي من حقن الصيغ)، أو جدول مرسوم بالرسمة.
- Schema: `stretches`/`states` بالبلوكات و`blockInstances` (اختياريين). غير منشور.

## 2026-12-25 — ملفات أوامر أوتوكاد .scr (المرحلة 5) (branch cad/dynblocks، commit تاني)
- `lib/cad-script.ts` (+ tests): تشغيل سكربت أوتوكاد: LINE، PLINE، RECTANG، CIRCLE (نصف قطر/قطر/نقطة)، ARC (3 نقاط)، POLYGON، TEXT/DTEXT (النص لآخر السطر)، POINT، DIMLINEAR/DIMALIGNED، -LAYER (M/S/N)، والأوامر اللي بس للعرض (ZOOM، REGEN، OSNAP…) بتتجاهل. إحداثيات أوتوكاد (Y لفوق) مطلقة ونسبية @ وقطبية <. خطأ بأمر ما بيوقف الباقي (لحد 50 خطأ)، وحد 50,000 عنصر و2MB.
- تبويب «إدارة» ← «سكربت أوامر»: فتح ملف .scr أو كتابة سكربت؛ كل التشغيل خطوة تراجع وحدة. غير منشور.

## 2026-12-25 — تقوية الـ 3D (المرحلة 6) (branch cad/dynblocks، commit تالت)
- `lib/solid-model.ts`: عمليات جديدة بالـ B-rep الحقيقي: SWEEP (مقطع على مسار بمستوى)، LOFT (انتقال بين 2–10 مقاطع، ناعم أو مستقيم)، SLICE (قص بمستوى والاحتفاظ بجهة)، 3DARRAY (صف مستقيم أو حول محور Z). محررات بـ `SolidDesigner.tsx`. Tests بأحجام حقيقية بـ `tests/solid-model.test.ts`. غير منشور.

## 2026-12-25 — فحص شامل لكل فصول أوتوكاد (branch test/full-pass) — غير منشور
- اختبارات e2e جديدة `e2e/autocad-chapters.spec.ts` (خطوات مشتركة بـ `e2e/cad-flows.ts`): أنماط الخطوط والبلوكات مع الحفظ وإعادة التحميل، الالتقاط والمضلع والتحديد السريع وعزل الطبقات، ملفات .lin/.pat والتظليل بنمط، البعد المربوط، قيد «نفس المركز»، البلوكات الذكية وملف CSV، سكربت .scr، أوراق الطباعة (PDF من صفحتين)، المراجع الخارجية بين مشروعين، صحة ملف DXF، رسمة 20 ألف عنصر (فتح وتعديل وحفظ مضغوط)، ميزات 3D (loft/pattern/slice/sweep مع الحجوم).
- إصلاحات طلعت من الفحص:
  - `lib/engineering-dxf.ts` صار يكتب ملف أوتوكاد 2000 الكامل (`buildCadDrawingDxfFull`) بدل الصيغة الخفيفة القديمة؛ قراءة ezdxf الصارمة: 0 أخطاء.
  - الشريط (ribbon): أسهم على الأطراف لما تكون الأدوات أكتر من العرض، وعجلة الفأرة بتمرّره (لوحة «ربط رسمة» كانت مخفية بتبويب إدراج).
  - الرسمة ما عاد تنط لما يفتح أو يسكّر صف خيارات الأداة (حافة المنظر العليا بتضل ثابتة).
  - استخراج بيانات البلوكات: النسخة اللي ما تغيّر مقاسها صارت تطلع بمقاس البلوك الأصلي بدل خانة فاضية.
  - الترجمة: المحرّك صار يترجم العناوين المركّبة («أداة: شرحها») والأسماء بعد كلمة ثابتة («إخفاء *»، «إدراج * في منتصف الرسم»)، وانضاف حوالي 130 نص جديد إنكليزي/تركي. فحص كل نصوص اللوحة بالمتصفح: 0 نص بدون ترجمة.
- لسا بدها موافقة المالك: حذف النسخ القديمة من قاعدة البيانات، حفظ الرسومات الكبيرة بدون نت، تسريع مقارنة السجل، والمساعد يكتب سكربتات .scr.

## 2026-12-25 — تحسينات وافق عليها المالك (branch feat/ai-scripts) — غير منشور
- **المساعد بيكتب سكربت أوتوكاد (.scr):** لرسمة فيها عناصر كتير، Gemini (المجاني) برجّع `changes.script`. السيرفر بيشغّله بنفس قارئ ملفات .scr (`applyAssistantScript` بـ `lib/assistant-cad-drawing.ts`، حد 12 ألف حرف و3000 عنصر). العناصر بتنضاف للمعاينة قبل التطبيق، وزر «تنزيل السكربت .scr» بالمعاينة. اختبار: `tests/assistant-cad-drawing.test.ts`، `e2e/assistant-script.spec.ts`.
- **حفظ الرسومات الكبيرة بدون نت:** المسودة الكبيرة (أكتر من 5000 عنصر أو أكبر من 2MB) بتنحفظ بـ IndexedDB، وبيضل مؤشر صغير بـ localStorage. المشروع بيلاقيها لما ينفتح (`loadOfflineDraftAsync`). اختبار: `tests/offline-drafts.test.ts`، ومرحلة «big drawing offline» بـ `e2e/autocad-chapters.spec.ts`.
- **تسريع السجل:** مقارنة نسختين برسمة 100 ألف عنصر صارت ~2ms لتعديل عنصر واحد (كانت ~120ms)، و~30ms للإضافة أو الحذف. التراجع صار ينسخ بس الجزء اللي تغيّر (~10ms بدل ~100ms). اختبار أداء بـ `tests/model-history.test.ts`.
- **تقليل النسخ المحفوظة بقاعدة البيانات (وافق المالك 2026-12-25):** `lib/version-retention.ts`. كل 10 حفظات بيمسح بس الحفظ التلقائي القديم. **بيضل دايماً:** آخر 30 نسخة، كل شي من آخر 7 أيام، أول نسخة، آخر نسخة من كل يوم، وآخر 200 حفظ يدوي. المشاريع والأقسام وآخر نسخة ما بتنمس أبداً. اختبار: `tests/version-retention.test.ts` (ما في اختبار e2e لأنه بدو نسخ عمرها أيام).

## 2026-12-25 — قسمين + آلات من الوصف (branch feat/machine-composer) — PR مفتوح، غير مدموج وغير منشور
- **القسمين:** «تصميم عام» و«عمارة وموبيليا» بصفحة المشاريع وبنافذة «مشروع جديد». القسم بينحسب من نوع المشروع ومحتواه (`lib/project-area.ts`): الأثاث، والأبواب والشبابيك، والمخططات اللي فيها طبقات A-/M-، بيروحوا لعمارة. المشاريع الجديدة بينحفظ فيها `area` (حقل اختياري بالـ schema). المشاريع القديمة بتفتح متل ما هي. شلت أزرار الآلات والأجهزة الجاهزة من «مشروع جديد»، والقوالب بتضل جوّا المحرر والمساعد.
- **من الوصف:** نافذة «مشروع جديد» فيها خانة وصف بتفتح Solid مع `?ask=`، والمساعد بيبعت الوصف لحاله. Gemini بيرجّع `add_template machine-composed` بالأرقام، والموقع بيبني. أمر جديد اسمه `update_template` بيغيّر أرقام أي تصميم من قالب.
- **`lib/machine-generator.ts`:** وحدات جديدة: لوح تسخين (ثقوب سخانات خرطوشة وحساس K وعازل)، قالب بيتبدّل (سفلي مع زقّاقات، وأوسط فيه التجاويف، وعلوي) مع الصفيحة المعدنية، وطاولة منزلقة على سكك مع حامل أمامي، وتثبيت قالب سريع. والقالب `machine-composed` بيبني نوعين: مكبس 4 أعمدة (بيستعمل `hydraulicPress` الموجود بعد ما انضافلو `dies`/`daylight`)، أو محطة ختم فوق السير (بتستعمل `conveyor` الموجود). الحسابات (`composedMachineChecks`): المساحة والقوة وقدرة المكبس، وتنبيه إذا القوة أو مقاس القالب أكبر من المكبس. المكبس بيتحدد مرة وحدة بس (`resolve`)، وإذا تغيّرت القطعة بيتغيّر القالب بس.
- **اختبارات:** `tests/machine-composer.test.ts`، و`tests/project-area.test.ts`، وببناء OpenCascade (`tests/solid-model.test.ts`) بنتأكد إنو كل قطعة من الآلتين بتنبني ومعها ملف الإنتاج. وبـ `e2e/machine-from-description.spec.ts` بنجرّب جملة الفحمات كاملة: الحركة، والحسابات، وتغيير الفحمة، والتنبيه، وملف الإنتاج، وآلة الختم كمان، وتقسيم صفحة المشاريع. Gemini هون مستبدل بالأوامر نفسها.
- **لسا:** تجربة Gemini الحقيقي بعد النشر.
- **قطع جاهزة بمقاسات كتالوج حقيقية (نفس الفرع):** بـ `lib/real-components.ts`:
  - أسطوانات هوائية ISO 15552 (Ø32–200: الذراع، والجسم المربع، ومسافة براغي التثبيت، والطول، والسن). المصدر جداول ISO 15552 المنشورة (Flowtech TS3016، Tameson).
  - سخانات خرطوشة بالقطر المتري القياسي (6.5–20)، بثقب مخرطة H7 وحمل تصميم 8 W/cm². الكتالوجات بتسمح بـ 15–46.
  - مثبّتات قالب منزلقة هيدروليك (حسب مجرى DIN 650: 14 و22 و28، قوتها 19.6 و50 و78 kN، متل سلسلة Römheld 3.2202). الجسم مرسوم كحجم خارجي بس.
  - مجاري T حسب DIN 650 بألواح التسخين، والسخانات بعيدة عنها.
  - طاولة منزلقة على سكك HIWIN HGR25 مع عربات HGH25.
  - حساس K Ø6 مع وصلة M8×1.
  - انضافوا لمكتبة الوحدات كمان.

## 2026-12-26 — قالب كرسي كيمنك / مكتب (branch feat/gaming-chair) — PR، غير مدموج
- `gamingChair` بـ `lib/device-templates.ts`:
  - القطع القياسية: قاعدة خماسية Ø711 (28") بمكان عجلات 11×22، وعجلات Ø60، ومكبس غاز Class 4 (أنبوب Ø50، ذراع Ø28، طوله 148 + الشوط، مثلاً 268/388 لشوط 120).
  - باقي القطع: آلية إمالة، ومقعد بجوانب، وظهر بأجنحة، ومخدات، ومساند 4D.
  - الحركة: المكبس بيطلع وبينزل، والكرسي بيلف، والظهر بيميل، والمساند بتطلع وبتنزل.
  - الحسابات: ارتفاع المقعد، والارتفاع الكلي، ومواصفات المكبس.
- المساعد بيستعمل القالب لما يكون الطلب «كرسي كيمنك» أو «كرسي مكتب».
- الاختبارات: `tests/machine-composer.test.ts`، والبناء بـ OpenCascade، و e2e.

## 2026-12-26 — شكل واقعي (branch feat/realistic-view، فوق feat/gaming-chair) — PR، غير مدموج
- **حواف مدوّرة:** الصندوق (`box`) صار يقبل `r` لتدوير كل الحواف، وإذا فشل التدوير بيرجع صندوق حاد. كل الكتل اللي بتنضاف بالآلات صار إلها حواف مكسورة حوالي 3 mm، والقصّات بتضل حادة. شلت أوامر `chamfer` القديمة بالآلات لأنها كانت تفشل فوق الحواف المدوّرة. البناء صار أبطأ حوالي 25% بالآلات الكبيرة، وهو بيصير بالخلفية.
- **خامات حقيقية:** `lib/solid-appearance.ts` صار فيه جلد صناعي، وقماش، وإسفنج، وكروم، وبلاستيك PU، وفولاذ عدة، وعازل حراري. ونقشة السطح بـ `lib/solid-textures.ts` بتنرسم بالكود بدون صور: حبيبات الجلد، ونسيج القماش، وخطوط الصقل، وعروق الخشب، ورمل الصب. وبما إنو القطع ما إلها إحداثيات خامة جاهزة، بتنحسب بإسقاط من الجهات الست.
- **إضاءة موحّدة:** `lib/three-studio.ts` بيعطي تنغيم ألوان ACES وانعكاسات من بيئة الغرفة، بمحرر الخزائن والأثاث، وStudio، والعارض الهندسي، وعارض الخدمات. وألواح الأثاث صار فيها عروق خشب.
- **كرسي الكيمنك:** وسائد مدوّرة، وجوانب مايلة، وجلد، وذراع كروم، وأرجل قاعدة مدوّرة.
