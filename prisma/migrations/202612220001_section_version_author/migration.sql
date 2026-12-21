-- Who saved each section version (for live sync and activity). Additive only.
ALTER TABLE "project_section_versions" ADD COLUMN "author_id" UUID;
ALTER TABLE "project_section_versions" ADD CONSTRAINT "project_section_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
