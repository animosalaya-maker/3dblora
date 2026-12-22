-- Two-step sign-in (TOTP). Additive only.
ALTER TABLE "users" ADD COLUMN "mfa_secret_enc" VARCHAR(255);
ALTER TABLE "users" ADD COLUMN "mfa_pending_enc" VARCHAR(255);
ALTER TABLE "users" ADD COLUMN "mfa_enabled_at" TIMESTAMPTZ(3);
ALTER TABLE "users" ADD COLUMN "mfa_last_step" INTEGER;
ALTER TABLE "users" ADD COLUMN "mfa_recovery_hashes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
