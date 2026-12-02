CREATE TABLE "shop_sale_events" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "sale_id" TEXT NOT NULL REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('SALE', 'VOID')),
  "occurred_at" TIMESTAMP(3) NOT NULL,
  "branch_id" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "snapshot" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING', 'DONE', 'SKIPPED')),
  "detail" TEXT,
  "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "deleted_at" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "shop_sale_events_sale_id_kind_key" ON "shop_sale_events"("sale_id", "kind");
CREATE INDEX "shop_sale_events_status_next_attempt_at_idx" ON "shop_sale_events"("status", "next_attempt_at");
CREATE INDEX "shop_sale_events_kind_occurred_at_branch_id_idx" ON "shop_sale_events"("kind", "occurred_at", "branch_id");
