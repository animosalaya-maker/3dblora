-- Customer support messages and replies. Additive only.
CREATE TABLE "support_tickets" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "topic" VARCHAR(20) NOT NULL,
  "message" VARCHAR(4000) NOT NULL,
  "page" VARCHAR(300),
  "status" VARCHAR(12) NOT NULL DEFAULT 'NEW',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "support_tickets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "support_tickets_status_updated_at_idx" ON "support_tickets"("status", "updated_at" DESC);
CREATE INDEX "support_tickets_user_id_created_at_idx" ON "support_tickets"("user_id", "created_at" DESC);
CREATE TABLE "support_replies" (
  "id" UUID NOT NULL,
  "ticket_id" UUID NOT NULL,
  "author_id" UUID,
  "from_staff" BOOLEAN NOT NULL DEFAULT false,
  "body" VARCHAR(4000) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "support_replies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "support_replies_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "support_replies_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "support_replies_ticket_id_created_at_idx" ON "support_replies"("ticket_id", "created_at");
