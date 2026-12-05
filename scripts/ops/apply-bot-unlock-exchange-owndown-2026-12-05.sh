#!/usr/bin/env bash
# บอทขาย (ขึ้น): ปลดล็อกโดยเจ้าหน้าที่ · เปลี่ยนเครื่องตำหนิ 7 วัน · ลูกค้าบอกยอดดาวน์เอง
#   แตะ: BASE 1 จุด · EXTRAS 3 จุด · KB faq:device-lock 1 จุด · KB ใหม่ faq:exchange-7day
#   ด่าน: BASE/EXTRAS ต้องตรง md5 ฉบับ 2026-12-01 (7a5b843d… / 1114dbdf…) + ข้อความเดิมทุกจุดเจอ 1 ครั้งพอดี + KB device-lock ต้องมี "จ่ายครบปลดให้ทันที" 1 ครั้ง — ไม่ตรง = ทั้งชุด ROLLBACK ฐานไม่ถูกแตะ
#   ทดสอบแล้วบนฐานหลอกในเครื่อง (2026-12-05): ขึ้น ✓ → ขึ้นซ้ำถูกปฏิเสธ → ถอยกลับตรง md5 เดิม → ขึ้นใหม่ได้ · KB ไม่ตรง = ล้มทั้งชุด
# รัน:  bash scripts/ops/apply-bot-unlock-exchange-owndown-2026-12-05.sh   (หลังรัน: bash scripts/ops/dump-persona-snapshot.sh)
# ถอย:  bash scripts/ops/rollback-bot-unlock-exchange-owndown-2026-12-05.sh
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

# >>> backup (ข้อความ prompt/FAQ ของร้าน — ไม่มีข้อมูลลูกค้า)
BK="${BACKUP_DIR:-$HOME/bestchoice-ops-backups}/bot-unlock-exchange-owndown-2026-12-05-apply-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BK" || die "สร้างโฟลเดอร์สำรองไม่ได้: $BK"
psql -d "$PGURL" -qAt -c "SELECT value FROM system_config WHERE key='shop_bot_persona_base' AND deleted_at IS NULL" > "$BK/base.txt" || die "สำรอง BASE ไม่ได้"
psql -d "$PGURL" -qAt -c "SELECT value FROM system_config WHERE key='shop_bot_persona_bot_extras' AND deleted_at IS NULL" > "$BK/extras.txt" || die "สำรอง EXTRAS ไม่ได้"
psql -d "$PGURL" -qAt -c "SELECT json_agg(json_build_object('id',id,'intent',intent,'active',active,'deleted_at',deleted_at,'response_template',response_template) ORDER BY id) FROM chat_knowledge_base WHERE id IN ('faq:device-lock','faq:exchange-7day')" > "$BK/kb-rows.json" || die "สำรอง KB ไม่ได้"
for f in base.txt extras.txt kb-rows.json; do [ "$(wc -c < "$BK/$f")" -gt 1 ] || die "ไฟล์สำรอง $f ว่าง — ไม่ทำต่อ"; done
ok "สำรองค่าก่อนรันไว้ที่ $BK"
# <<< backup

tr -d '\r' < scripts/ops/apply-bot-unlock-exchange-owndown-2026-12-05.sql | psql -d "$PGURL" -v ON_ERROR_STOP=1 -f - || die "apply ล้มเหลว (ทั้งชุดถูก ROLLBACK — ฐานไม่เปลี่ยน)"
ok "apply เสร็จ — เช็คผลตรวจด้านบนต้อง ✓ ทุกบรรทัด (มีผลใน 60 วินาที) · แล้วรัน bash scripts/ops/dump-persona-snapshot.sh"
