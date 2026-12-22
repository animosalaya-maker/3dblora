-- Imported 3D CAD files (STEP / STL) used by solids. Additive only.
CREATE TABLE "cad_models" (
  "id" UUID NOT NULL,
  "owner_id" UUID NOT NULL,
  "project_id" UUID,
  "name" VARCHAR(200) NOT NULL,
  "format" VARCHAR(10) NOT NULL,
  "size" INTEGER NOT NULL,
  "sha256" VARCHAR(64) NOT NULL,
  "data" BYTEA NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cad_models_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cad_models_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "cad_models_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "cad_models_owner_id_created_at_idx" ON "cad_models"("owner_id", "created_at");
CREATE INDEX "cad_models_project_id_idx" ON "cad_models"("project_id");
