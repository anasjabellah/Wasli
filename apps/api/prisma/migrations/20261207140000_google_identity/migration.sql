CREATE TABLE "google_identities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "subject" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "google_identities_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "google_identities_user_id_key" ON "google_identities"("user_id");
CREATE UNIQUE INDEX "google_identities_subject_key" ON "google_identities"("subject");

ALTER TABLE "google_identities"
  ADD CONSTRAINT "google_identities_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "google_identities" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "google_identities" FORCE ROW LEVEL SECURITY;

CREATE POLICY "google_identities_owner_isolation" ON "google_identities"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR user_id::text = NULLIF(current_setting('app.user_id', true), '')
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR user_id::text = NULLIF(current_setting('app.user_id', true), '')
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON "google_identities" TO wasli_app;
