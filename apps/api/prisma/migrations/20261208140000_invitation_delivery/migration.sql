-- Invitation rows that already exist were committed by the synchronous sender.
-- Mark them delivered so a later reissue can tell them from a job that has not been sent.
CREATE TYPE "InvitationDeliveryState" AS ENUM ('PENDING', 'DELIVERED', 'FAILED');
CREATE TYPE "InvitationJobStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

ALTER TABLE "center_invitations"
  ADD COLUMN "delivery_state" "InvitationDeliveryState" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "delivered_at" TIMESTAMP(3);

UPDATE "center_invitations"
SET "delivery_state" = 'DELIVERED',
    "delivered_at" = "created_at";

CREATE TABLE "invitation_deliveries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "invitation_id" UUID NOT NULL,
    "center_id" UUID NOT NULL,
    "status" "InvitationJobStatus" NOT NULL DEFAULT 'PENDING',
    "recipient_email" TEXT NOT NULL,
    "center_name" TEXT NOT NULL,
    "role" "MembershipRole" NOT NULL,
    "locale" TEXT NOT NULL,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_error" TEXT,
    "message_id" TEXT NOT NULL,
    "ciphertext" BYTEA,
    "nonce" BYTEA,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "invitation_deliveries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "invitation_deliveries_role_check" CHECK ("role" IN ('PARENT', 'TEACHER', 'RECEPTION')),
    CONSTRAINT "invitation_deliveries_secret_pair" CHECK (
      ("ciphertext" IS NULL AND "nonce" IS NULL) OR ("ciphertext" IS NOT NULL AND "nonce" IS NOT NULL)
    )
);

CREATE UNIQUE INDEX "invitation_deliveries_invitation_id_key" ON "invitation_deliveries"("invitation_id");
CREATE UNIQUE INDEX "invitation_deliveries_message_id_key" ON "invitation_deliveries"("message_id");
CREATE INDEX "invitation_deliveries_status_next_attempt_at_idx" ON "invitation_deliveries"("status", "next_attempt_at");
CREATE INDEX "invitation_deliveries_center_id_idx" ON "invitation_deliveries"("center_id");

ALTER TABLE "invitation_deliveries"
  ADD CONSTRAINT "invitation_deliveries_invitation_id_fkey"
  FOREIGN KEY ("invitation_id") REFERENCES "center_invitations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "invitation_deliveries"
  ADD CONSTRAINT "invitation_deliveries_center_id_fkey"
  FOREIGN KEY ("center_id") REFERENCES "centers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "invitation_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "invitation_deliveries" FORCE ROW LEVEL SECURITY;

CREATE POLICY "invitation_deliveries_platform_only" ON "invitation_deliveries"
  USING (current_setting('app.bypass_rls', true) = 'on')
  WITH CHECK (current_setting('app.bypass_rls', true) = 'on');

GRANT SELECT, INSERT, UPDATE, DELETE ON "invitation_deliveries" TO wasli_app;
