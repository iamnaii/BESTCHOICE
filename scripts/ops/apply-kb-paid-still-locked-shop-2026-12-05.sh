#!/usr/bin/env bash
# คลังคำตอบ "จ่ายแล้วยังล็อกอยู่" — แยกคำตอบฝั่งร้าน (ขึ้น) · เจ้าของสั่ง 2026-12-05 "เฉพาะตอบ shop ก่อน"
#   faq:paid-still-locked → LINE_FINANCE ข้อความเดิม · แถวใหม่ faq:paid-still-locked-shop (LINE_SHOP) "เจ้าหน้าที่จะปลดล็อกให้ค่ะ"
#   ด่าน: md5 ข้อความเดิม 84fd5340… + แถวเดิมยังเป็นทุกช่องทาง — ไม่ตรง = ทั้งชุด ROLLBACK ฐานไม่ถูกแตะ
# รัน:  bash scripts/ops/apply-kb-paid-still-locked-shop-2026-12-05.sh
# ถอย:  bash scripts/ops/rollback-kb-paid-still-locked-shop-2026-12-05.sh
# ไฟล์ SQL ถูกตัด \r ก่อนส่งให้ psql — รันจาก checkout ที่เป็น CRLF (Windows) ได้
set -u
cd "$(dirname "$0")/../.."
PORT=${PORT:-15432}
PROXY_LOG=$(mktemp "${TMPDIR:-/tmp}/sqlproxy.XXXXXX")
PROXY_PID=""
ok()  { printf '\033[1;32m✓ %s\033[0m\n' "$*"; }
die() { printf '\033[1;31m✗ %s\033[0m\n' "$*"; cleanup; exit 1; }
cleanup() { [ -n "$PROXY_PID" ] && kill "$PROXY_PID" 2>/dev/null; PROXY_PID=""; }
trap cleanup EXIT

command -v cloud-sql-proxy >/dev/null || die "ไม่พบ cloud-sql-proxy"
command -v psql            >/dev/null || die "ไม่พบ psql"

DBURL=$(gcloud secrets versions access latest --secret=DATABASE_URL 2>/dev/null) || die "อ่าน secret ไม่ได้"
PGURL=$(DBURL="$DBURL" PORT="$PORT" python3 -c "
import os, re
m = re.match(r'postgresql://([^:]+):([^@]+)@[^/]*/([^?]+)', os.environ['DBURL'])
print('postgresql://%s:%s@127.0.0.1:%s/%s' % (m.group(1), m.group(2), os.environ['PORT'], m.group(3)))") || die "อ่าน DATABASE_URL ไม่ได้"

cloud-sql-proxy --port $PORT bestchoice-prod:asia-southeast1:bestchoice-db >"$PROXY_LOG" 2>&1 &
PROXY_PID=$!
for i in $(seq 1 15); do grep -q "ready for new connections" "$PROXY_LOG" 2>/dev/null && break; sleep 1; done
grep -q "ready for new connections" "$PROXY_LOG" || die "proxy ไม่ขึ้น"

BK="${BACKUP_DIR:-$HOME/bestchoice-ops-backups}/kb-paid-still-locked-shop-2026-12-05-apply-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BK" || die "สร้างโฟลเดอร์สำรองไม่ได้: $BK"
psql -d "$PGURL" -qAt -c "SELECT json_agg(json_build_object('id',id,'intent',intent,'active',active,'deleted_at',deleted_at,'channel',channel,'response_template',response_template) ORDER BY id) FROM chat_knowledge_base WHERE id IN ('faq:paid-still-locked','faq:paid-still-locked-shop')" > "$BK/kb-rows.json" || die "สำรอง KB ไม่ได้"
for f in kb-rows.json; do [ "$(wc -c < "$BK/$f")" -gt 1 ] || die "ไฟล์สำรอง $f ว่าง — ไม่ทำต่อ"; done
ok "สำรองค่าก่อนรันไว้ที่ $BK"

tr -d '\r' < scripts/ops/apply-kb-paid-still-locked-shop-2026-12-05.sql | psql -d "$PGURL" -v ON_ERROR_STOP=1 -f - || die "apply ล้มเหลว (ทั้งชุดถูก ROLLBACK — ฐานไม่เปลี่ยน)"
ok "apply เสร็จ — เช็คผลตรวจด้านบนต้อง ✓ ทุกบรรทัด (บอทอ่านคลังคำตอบสดทุกครั้ง มีผลทันที)"
