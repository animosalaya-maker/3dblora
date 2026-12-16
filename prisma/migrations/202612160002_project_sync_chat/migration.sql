-- Collaboration: version authors, project chat/comments and presence. Additive only.
ALTER TABLE "project_versions" ADD COLUMN "author_id" UUID;
ALTER TABLE "project_versions" ADD CONSTRAINT "project_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "project_messages" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "author_id" UUID,
    "body" VARCHAR(2000) NOT NULL,
    "element_ref" VARCHAR(80),
    "resolved_at" TIMESTAMPTZ(3),
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "project_messages_project_id_created_at_idx" ON "project_messages"("project_id", "created_at" DESC);
ALTER TABLE "project_messages" ADD CONSTRAINT "project_messages_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_messages" ADD CONSTRAINT "project_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "project_presence" (
    "project_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "mode" VARCHAR(20) NOT NULL,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_presence_pkey" PRIMARY KEY ("project_id", "user_id")
);
CREATE INDEX "project_presence_project_id_last_seen_at_idx" ON "project_presence"("project_id", "last_seen_at" DESC);
ALTER TABLE "project_presence" ADD CONSTRAINT "project_presence_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_presence" ADD CONSTRAINT "project_presence_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
