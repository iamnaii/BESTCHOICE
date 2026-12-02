CREATE TABLE "shop_report_jobs" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "event" TEXT NOT NULL CHECK ("event" IN ('shop.intake', 'shop.daily')),
  "event_key" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING', 'DONE', 'SKIPPED')),
  "detail" TEXT,
  "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "deleted_at" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "shop_report_jobs_event_event_key_branch_id_key" ON "shop_report_jobs"("event","event_key","branch_id");
CREATE INDEX "shop_report_jobs_status_next_attempt_at_idx" ON "shop_report_jobs"("status","next_attempt_at");
