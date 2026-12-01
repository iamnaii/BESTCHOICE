-- CRM ก้อน 3 · PR ข-1 — session ของลูกค้าหน้าร้าน (ยืนยันด้วยรหัส SMS) · เพิ่มตารางใหม่อย่างเดียว ไม่แตะตารางเดิม
CREATE TYPE "ShopAccountSessionStatus" AS ENUM ('PENDING', 'ACTIVE');
CREATE TYPE "ShopAccountRevokeReason" AS ENUM ('LOGOUT', 'LOGOUT_ALL', 'STAFF', 'PHONE_CHANGED', 'CUSTOMER_DELETED');

CREATE TABLE "shop_account_sessions" (
    "id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "status" "ShopAccountSessionStatus" NOT NULL DEFAULT 'PENDING',
    "customer_id" TEXT,
    "phone_hash" TEXT,
    "remember" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "verified_at" TIMESTAMP(3),
    "last_seen_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "revoked_by_id" TEXT,
    "revoke_reason" "ShopAccountRevokeReason",
    "ip_hash" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "shop_account_sessions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "shop_account_sessions_token_hash_key" ON "shop_account_sessions"("token_hash");
CREATE INDEX "shop_account_sessions_customer_id_status_idx" ON "shop_account_sessions"("customer_id", "status");
CREATE INDEX "shop_account_sessions_status_expires_at_idx" ON "shop_account_sessions"("status", "expires_at");

ALTER TABLE "shop_account_sessions" ADD CONSTRAINT "shop_account_sessions_customer_id_fkey"
    FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shop_account_sessions" ADD CONSTRAINT "shop_account_sessions_revoked_by_id_fkey"
    FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
