ALTER TABLE "notification_logs"
ADD COLUMN "read_at" TIMESTAMPTZ(6);

CREATE INDEX "notification_logs_user_unread_idx"
ON "notification_logs"("user_id", "status", "read_at");
