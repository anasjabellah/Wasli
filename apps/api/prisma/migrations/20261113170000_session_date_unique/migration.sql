ALTER TABLE "class_sessions" ADD COLUMN "session_date" DATE;

CREATE UNIQUE INDEX "class_sessions_schedule_id_session_date_key" ON "class_sessions"("schedule_id", "session_date");
