ALTER TABLE "center_registration_intents"
  ADD COLUMN "delivery_status" "InvitationJobStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "attempt_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "last_error" TEXT,
  ADD COLUMN "message_id" TEXT,
  ADD COLUMN "ciphertext" BYTEA,
  ADD COLUMN "nonce" BYTEA;

CREATE UNIQUE INDEX "center_registration_intents_message_id_key"
  ON "center_registration_intents"("message_id");

CREATE INDEX "center_registration_intents_delivery_idx"
  ON "center_registration_intents"("delivery_status", "next_attempt_at");
