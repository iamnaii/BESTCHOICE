ALTER TABLE "notification_logs"
  ADD COLUMN "shop_branch_id" TEXT,
  ADD COLUMN "shop_recipient_user_id" TEXT,
  ADD COLUMN "shop_first_attempt_at" TIMESTAMP(3);
