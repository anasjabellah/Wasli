-- Rooms belong to one center. Existing schedules keep a null room so historical rows stay valid.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE "rooms" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "center_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "capacity" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "rooms_capacity_positive" CHECK ("capacity" IS NULL OR "capacity" > 0)
);

CREATE UNIQUE INDEX "rooms_center_lower_name_key" ON "rooms" ("center_id", lower("name"));
CREATE INDEX "rooms_center_id_is_active_idx" ON "rooms" ("center_id", "is_active");

ALTER TABLE "rooms"
  ADD CONSTRAINT "rooms_center_id_fkey"
  FOREIGN KEY ("center_id") REFERENCES "centers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "class_schedules" ADD COLUMN "room_id" UUID;

ALTER TABLE "class_schedules"
  ADD CONSTRAINT "class_schedules_room_id_fkey"
  FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "class_schedules_room_id_idx" ON "class_schedules"("room_id");

-- Same center is implied by the room row. Touching endpoints do not overlap: [start, end).
-- A missing effective end stays open. Inclusive dates match the application overlap rule.
ALTER TABLE "class_schedules"
  ADD CONSTRAINT "class_schedules_room_no_overlap"
  EXCLUDE USING gist (
    "room_id" WITH =,
    "weekday" WITH =,
    daterange("effective_from", COALESCE("effective_until", 'infinity'::date), '[]') WITH &&,
    int4range(
      (split_part("start_time", ':', 1)::integer * 60 + split_part("start_time", ':', 2)::integer),
      (split_part("end_time", ':', 1)::integer * 60 + split_part("end_time", ':', 2)::integer),
      '[)'
    ) WITH &&
  ) WHERE ("deleted_at" IS NULL AND "room_id" IS NOT NULL);

ALTER TABLE "rooms" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rooms" FORCE ROW LEVEL SECURITY;

CREATE POLICY "rooms_tenant_isolation" ON "rooms"
  USING (app_tenant_visible(center_id))
  WITH CHECK (app_tenant_visible(center_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON "rooms" TO wasli_app;
