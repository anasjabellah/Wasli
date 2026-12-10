CREATE TABLE "center_invitations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "center_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "MembershipRole" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "center_invitations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "center_invitations_role_check" CHECK ("role" IN ('PARENT', 'TEACHER', 'RECEPTION'))
);

CREATE UNIQUE INDEX "center_invitations_token_hash_key" ON "center_invitations"("token_hash");
CREATE INDEX "center_invitations_user_id_idx" ON "center_invitations"("user_id");
CREATE INDEX "center_invitations_center_id_idx" ON "center_invitations"("center_id");

ALTER TABLE "center_invitations"
  ADD CONSTRAINT "center_invitations_center_id_fkey"
  FOREIGN KEY ("center_id") REFERENCES "centers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "center_invitations"
  ADD CONSTRAINT "center_invitations_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "center_invitations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "center_invitations" FORCE ROW LEVEL SECURITY;

CREATE POLICY "center_invitations_owner_isolation" ON "center_invitations"
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR user_id::text = NULLIF(current_setting('app.user_id', true), '')
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR user_id::text = NULLIF(current_setting('app.user_id', true), '')
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON "center_invitations" TO wasli_app;
