CREATE TABLE "center_registration_intents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "token_hash" TEXT NOT NULL,
    "admin_email" TEXT NOT NULL,
    "center_email" TEXT NOT NULL,
    "center_phone" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "admin_phone" TEXT,
    "center_name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "address_line" TEXT,
    "policy_version" TEXT NOT NULL,
    "accepted_at" TIMESTAMP(3) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "center_registration_intents_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "center_registration_intents_token_hash_key" ON "center_registration_intents"("token_hash");
CREATE INDEX "center_registration_intents_admin_email_idx" ON "center_registration_intents"("admin_email");
CREATE INDEX "center_registration_intents_center_email_idx" ON "center_registration_intents"("center_email");
CREATE UNIQUE INDEX "center_registration_intents_open_admin_email"
  ON "center_registration_intents"("admin_email") WHERE "used_at" IS NULL;
CREATE UNIQUE INDEX "center_registration_intents_open_center_email"
  ON "center_registration_intents"("center_email") WHERE "used_at" IS NULL;
CREATE UNIQUE INDEX "center_registration_intents_open_center_phone"
  ON "center_registration_intents"("center_phone") WHERE "used_at" IS NULL;

ALTER TABLE "center_registration_intents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "center_registration_intents" FORCE ROW LEVEL SECURITY;

CREATE POLICY "center_registration_intents_platform_only" ON "center_registration_intents"
  USING (current_setting('app.bypass_rls', true) = 'on')
  WITH CHECK (current_setting('app.bypass_rls', true) = 'on');

GRANT SELECT, INSERT, UPDATE, DELETE ON "center_registration_intents" TO wasli_app;
