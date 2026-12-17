-- Private messages between members and @mentions in the project chat. Additive only.
ALTER TABLE "project_messages" ADD COLUMN "recipient_id" UUID;
ALTER TABLE "project_messages" ADD COLUMN "mention_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
ALTER TABLE "project_messages" ADD CONSTRAINT "project_messages_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "project_messages_project_id_recipient_id_idx" ON "project_messages"("project_id", "recipient_id");
