-- Persistent undo/redo steps for the design editor. Additive only.
CREATE TABLE "project_history_steps" (
  "id" UUID NOT NULL,
  "project_id" UUID NOT NULL,
  "section_key" VARCHAR(80) NOT NULL,
  "author_id" UUID,
  "label" VARCHAR(160) NOT NULL,
  "patch" JSONB NOT NULL,
  "undone" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_history_steps_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "project_history_steps_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "project_history_steps_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "project_history_steps_project_id_section_key_created_at_idx" ON "project_history_steps"("project_id", "section_key", "created_at" DESC);
