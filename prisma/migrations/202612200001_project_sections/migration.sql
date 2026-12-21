CREATE TYPE "ProjectDiscipline" AS ENUM (
  'ARCHITECTURE',
  'STRUCTURAL',
  'FURNITURE',
  'MECHANICAL',
  'ELECTRICAL',
  'PLUMBING',
  'HVAC',
  'SOLAR',
  'ELECTRONICS',
  'CUSTOM'
);

CREATE TABLE "project_sections" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "project_id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "discipline" "ProjectDiscipline" NOT NULL,
  "model" JSONB NOT NULL DEFAULT '{}',
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "project_sections_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "project_section_versions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "section_id" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "model" JSONB NOT NULL,
  "note" VARCHAR(240),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_section_versions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "project_sections_project_id_name_key" ON "project_sections"("project_id", "name");
CREATE INDEX "project_sections_project_id_sort_order_created_at_idx" ON "project_sections"("project_id", "sort_order", "created_at");
CREATE UNIQUE INDEX "project_section_versions_section_id_version_key" ON "project_section_versions"("section_id", "version");
CREATE INDEX "project_section_versions_section_id_created_at_idx" ON "project_section_versions"("section_id", "created_at" DESC);

ALTER TABLE "project_sections" ADD CONSTRAINT "project_sections_project_id_fkey"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_section_versions" ADD CONSTRAINT "project_section_versions_section_id_fkey"
  FOREIGN KEY ("section_id") REFERENCES "project_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Preserve every existing project model and its version history in a default section.
INSERT INTO "project_sections" ("id", "project_id", "name", "discipline", "model", "sort_order", "updated_at")
SELECT
  gen_random_uuid(),
  p."id",
  CASE
    WHEN p."category" IN ('table', 'chair', 'bed', 'shelf', 'wardrobe', 'kitchen', 'bedroom', 'desk', 'cabinet') THEN 'Furniture'
    WHEN p."category" = 'electronics' THEN 'Electronics'
    WHEN p."category" IN ('mechanical', 'hydraulic-seat', 'bicycle', 'scooter', 'wheelchair') THEN 'Mechanical'
    ELSE 'General'
  END,
  CASE
    WHEN p."category" IN ('table', 'chair', 'bed', 'shelf', 'wardrobe', 'kitchen', 'bedroom', 'desk', 'cabinet') THEN 'FURNITURE'::"ProjectDiscipline"
    WHEN p."category" = 'electronics' THEN 'ELECTRONICS'::"ProjectDiscipline"
    WHEN p."category" IN ('mechanical', 'hydraulic-seat', 'bicycle', 'scooter', 'wheelchair') THEN 'MECHANICAL'::"ProjectDiscipline"
    ELSE 'CUSTOM'::"ProjectDiscipline"
  END,
  p."model",
  0,
  p."updated_at"
FROM "projects" p;

INSERT INTO "project_section_versions" ("id", "section_id", "version", "model", "note", "created_at")
SELECT gen_random_uuid(), s."id", v."version", v."model", v."note", v."created_at"
FROM "project_versions" v
JOIN "project_sections" s ON s."project_id" = v."project_id";
