ALTER TABLE "goods_receivings" ADD COLUMN "received_branch_id" TEXT;
ALTER TABLE "goods_receivings" ADD CONSTRAINT "goods_receivings_received_branch_id_fkey"
  FOREIGN KEY ("received_branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "trade_ins" ADD COLUMN "accepted_category" "ProductCategory";
CREATE INDEX "goods_receivings_created_at_received_branch_id_idx" ON "goods_receivings" ("created_at", "received_branch_id");
CREATE INDEX "trade_ins_id_card_verified_at_branch_id_idx" ON "trade_ins" ("id_card_verified_at", "branch_id");
CREATE INDEX "stock_transfers_confirmed_at_to_branch_id_idx" ON "stock_transfers" ("confirmed_at", "to_branch_id");
