-- CreateTable
CREATE TABLE "imported_stock_receipt_batches" (
    "id" TEXT NOT NULL,
    "manifest_hash" TEXT NOT NULL,
    "store_key" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "range_from" TIMESTAMP(3) NOT NULL,
    "range_to" TIMESTAMP(3) NOT NULL,
    "cutover_at" TIMESTAMP(3) NOT NULL,
    "source_files" JSONB NOT NULL,
    "proof" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'VERIFIED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "imported_stock_receipt_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imported_stock_receipts" (
    "id" TEXT NOT NULL,
    "event_key" TEXT NOT NULL,
    "batch_id" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL,
    "occurrence" INTEGER NOT NULL,
    "product_name" TEXT NOT NULL,
    "raw_category" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "cost" DECIMAL(12,2) NOT NULL,
    "payload_hash" TEXT NOT NULL,
    "source_refs" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "imported_stock_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imported_stock_receipt_links" (
    "id" TEXT NOT NULL,
    "receipt_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "reference_stock_in_date" TIMESTAMP(3) NOT NULL,
    "evidence" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "imported_stock_receipt_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "imported_stock_receipt_batches_manifest_hash_key" ON "imported_stock_receipt_batches"("manifest_hash");

-- CreateIndex
CREATE INDEX "imported_stock_receipt_batches_branch_id_store_key_range_fr_idx" ON "imported_stock_receipt_batches"("branch_id", "store_key", "range_from", "range_to");

-- CreateIndex
CREATE UNIQUE INDEX "imported_stock_receipts_event_key_key" ON "imported_stock_receipts"("event_key");

-- CreateIndex
CREATE INDEX "imported_stock_receipts_batch_id_received_at_kind_idx" ON "imported_stock_receipts"("batch_id", "received_at", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "imported_stock_receipt_links_receipt_id_key" ON "imported_stock_receipt_links"("receipt_id");

-- CreateIndex
CREATE UNIQUE INDEX "imported_stock_receipt_links_product_id_reference_stock_in__key" ON "imported_stock_receipt_links"("product_id", "reference_stock_in_date");

-- AddForeignKey
ALTER TABLE "imported_stock_receipts" ADD CONSTRAINT "imported_stock_receipts_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "imported_stock_receipt_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imported_stock_receipt_links" ADD CONSTRAINT "imported_stock_receipt_links_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "imported_stock_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "imported_stock_receipt_links" ADD CONSTRAINT "imported_stock_receipt_links_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE imported_stock_receipt_batches ADD CONSTRAINT imported_stock_receipt_batches_branch_fkey FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE imported_stock_receipt_batches ADD CONSTRAINT imported_stock_receipt_batch_range_check CHECK (range_from <= range_to AND range_to <= cutover_at AND status = 'VERIFIED');
ALTER TABLE imported_stock_receipts ADD CONSTRAINT imported_stock_receipt_kind_check CHECK (kind IN ('DEVICE','ACCESSORY','NON_STOCK','UNKNOWN') AND occurrence > 0);
