-- Subscription plan per user (assigned by an admin). Additive only; everyone starts on FREE.
ALTER TABLE "users" ADD COLUMN "plan" VARCHAR(20) NOT NULL DEFAULT 'FREE';
ALTER TABLE "users" ADD COLUMN "plan_expires_at" TIMESTAMPTZ(3);
