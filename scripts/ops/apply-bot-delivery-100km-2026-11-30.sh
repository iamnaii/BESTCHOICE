#!/usr/bin/env bash
# บอทขาย (ขึ้น): ส่งเครื่องฟรีไม่เกิน 100 กม. (EMS / Grab / LINE MAN ทั้งเงินสดและผ่อน) + ถามที่อยู่ลูกค้าที่ให้ส่ง — เจ้าของอนุมัติร่าง 2026-11-30 "ตามร่างทั้งหมด"
#   แตะ: BASE 3 จุด · EXTRAS 17 จุด · KB faq:no-delivery-pickup-only (คำตอบจัดส่ง) · KB promo:imported-free-down 1 บรรทัด (ข้อความเท่านั้น)
#   ไม่แตะ: ราคาโปร · รูปตาราง · ค่าตั้งอื่น · ไม่ต้อง deploy เพื่อให้ prompt มีผล (PersonaService cache 60 วินาที)
# ลำดับ: deploy โค้ด (คำอธิบายช่อง address + ข้อความปิดท้าย capture_lead แบบส่งเครื่อง) ก่อน แล้วค่อยรันไฟล์นี้
#        ต่อจาก apply-bot-persona-30d-2026-11-07 (ฉบับที่อยู่บน prod)
# รัน:  bash scripts/ops/apply-bot-delivery-100km-2026-11-30.sh      (หลังรัน: dump-persona-snapshot.sh)
# ด่าน: BASE/EXTRAS/KB faq:no-delivery-pickup-only ต้องตรง md5 ฉบับ 2026-11-07 (045177bc… / 7c5320df… / de761c6b…) + แถวโปร promo:imported-free-down ต้องมีบรรทัดเดิม 1 ครั้งพอดี — ไม่ตรง = ทั้งชุด ROLLBACK ฐานไม่ถูกแตะ
# ผลตรวจขึ้น "✗" = ค่าใน DB ไม่ตรงฉบับที่รีวิว — ห้ามฝืน · ทดสอบแล้วบนฐานหลอกในเครื่อง: ขึ้น ✓ → ขึ้นซ้ำถูกปฏิเสธ → ถอยกลับตรง md5 เดิมทุกแถว · แถวโปรไม่ตรง = ทั้งชุดไม่ถูกแตะ
# ถอย:  bash scripts/ops/rollback-bot-delivery-100km-2026-11-30.sh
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

BK_TAG=apply
# >>> backup (ข้อความ prompt/FAQ ของร้าน — ไม่มีข้อมูลลูกค้า)
BK="${BACKUP_DIR:-$HOME/bestchoice-ops-backups}/bot-delivery-100km-2026-11-30-${BK_TAG}-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BK" || die "สร้างโฟลเดอร์สำรองไม่ได้: $BK"
psql "$PGURL" -qAt -c "SELECT value FROM system_config WHERE key='shop_bot_persona_base' AND deleted_at IS NULL" > "$BK/base.txt" || die "สำรอง BASE ไม่ได้"
psql "$PGURL" -qAt -c "SELECT value FROM system_config WHERE key='shop_bot_persona_bot_extras' AND deleted_at IS NULL" > "$BK/extras.txt" || die "สำรอง EXTRAS ไม่ได้"
psql "$PGURL" -qAt -c "SELECT json_agg(json_build_object('id',id,'response_template',response_template) ORDER BY id) FROM chat_knowledge_base WHERE id IN ('faq:no-delivery-pickup-only','promo:imported-free-down') AND deleted_at IS NULL" > "$BK/kb-rows.json" || die "สำรอง KB ไม่ได้"
# psql -qAt เขียนบรรทัดว่าง 1 ไบต์เมื่อไม่พบแถว/json_agg เป็น NULL ⇒ ต้องมากกว่า 1 ไบต์ · KB ต้องครบ 2 แถว
for f in base.txt extras.txt kb-rows.json; do [ "$(wc -c < "$BK/$f")" -gt 1 ] || die "ไฟล์สำรอง $f ว่าง — ไม่ทำต่อ"; done
[ "$(grep -o '"id"' "$BK/kb-rows.json" | wc -l)" -eq 2 ] || die "สำรอง KB ได้ไม่ครบ 2 แถว — ไม่ทำต่อ"
ok "สำรองค่าก่อนรันไว้ที่ $BK"
# <<< backup

psql "$PGURL" -v ON_ERROR_STOP=1 -f scripts/ops/apply-bot-delivery-100km-2026-11-30.sql || die "apply ล้มเหลว (ทั้งชุดถูก ROLLBACK — ฐานไม่เปลี่ยน)"
ok "apply เสร็จ — เช็คผลตรวจด้านบนต้อง ✓ ทุกช่อง (มีผลใน 60 วินาที)"
