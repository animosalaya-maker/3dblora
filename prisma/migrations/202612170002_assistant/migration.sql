-- Assistant private conversation storage and command audit trail. Additive only.
CREATE TYPE "AssistantConversationScope" AS ENUM ('ACCOUNT', 'PROJECT_PRIVATE');
CREATE TYPE "AssistantMessageRole" AS ENUM ('USER', 'ASSISTANT', 'SYSTEM');
CREATE TYPE "AssistantCommandStatus" AS ENUM ('PROPOSED', 'APPLIED', 'REJECTED', 'CANCELLED');

CREATE TABLE "assistant_conversations" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "project_id" UUID,
    "scope" "AssistantConversationScope" NOT NULL,
    "title" VARCHAR(120) NOT NULL DEFAULT 'محادثة جديدة',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "assistant_conversations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "assistant_conversations_scope_project_check"
      CHECK (("scope" = 'ACCOUNT' AND "project_id" IS NULL) OR ("scope" = 'PROJECT_PRIVATE' AND "project_id" IS NOT NULL))
);
CREATE INDEX "assistant_conversations_owner_id_scope_updated_at_idx"
  ON "assistant_conversations"("owner_id", "scope", "updated_at" DESC);
CREATE INDEX "assistant_conversations_project_id_owner_id_updated_at_idx"
  ON "assistant_conversations"("project_id", "owner_id", "updated_at" DESC);
CREATE UNIQUE INDEX "assistant_conversations_account_owner_key"
  ON "assistant_conversations"("owner_id") WHERE "scope" = 'ACCOUNT';
CREATE UNIQUE INDEX "assistant_conversations_project_owner_key"
  ON "assistant_conversations"("owner_id", "project_id") WHERE "scope" = 'PROJECT_PRIVATE';
ALTER TABLE "assistant_conversations" ADD CONSTRAINT "assistant_conversations_owner_id_fkey"
  FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assistant_conversations" ADD CONSTRAINT "assistant_conversations_project_id_fkey"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "assistant_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "author_id" UUID,
    "role" "AssistantMessageRole" NOT NULL,
    "body" VARCHAR(8000) NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "assistant_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "assistant_messages_conversation_id_created_at_idx"
  ON "assistant_messages"("conversation_id", "created_at");
CREATE INDEX "assistant_messages_author_id_created_at_idx"
  ON "assistant_messages"("author_id", "created_at" DESC);
ALTER TABLE "assistant_messages" ADD CONSTRAINT "assistant_messages_conversation_id_fkey"
  FOREIGN KEY ("conversation_id") REFERENCES "assistant_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assistant_messages" ADD CONSTRAINT "assistant_messages_author_id_fkey"
  FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "assistant_command_logs" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "requester_id" UUID NOT NULL,
    "project_id" UUID,
    "message_id" UUID,
    "request_text" VARCHAR(2000) NOT NULL,
    "commands" JSONB NOT NULL,
    "result" JSONB,
    "status" "AssistantCommandStatus" NOT NULL DEFAULT 'PROPOSED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "assistant_command_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "assistant_command_logs_requester_id_created_at_idx"
  ON "assistant_command_logs"("requester_id", "created_at" DESC);
CREATE INDEX "assistant_command_logs_project_id_created_at_idx"
  ON "assistant_command_logs"("project_id", "created_at" DESC);
CREATE INDEX "assistant_command_logs_conversation_id_created_at_idx"
  ON "assistant_command_logs"("conversation_id", "created_at");
ALTER TABLE "assistant_command_logs" ADD CONSTRAINT "assistant_command_logs_conversation_id_fkey"
  FOREIGN KEY ("conversation_id") REFERENCES "assistant_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assistant_command_logs" ADD CONSTRAINT "assistant_command_logs_requester_id_fkey"
  FOREIGN KEY ("requester_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assistant_command_logs" ADD CONSTRAINT "assistant_command_logs_project_id_fkey"
  FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assistant_command_logs" ADD CONSTRAINT "assistant_command_logs_message_id_fkey"
  FOREIGN KEY ("message_id") REFERENCES "assistant_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;
