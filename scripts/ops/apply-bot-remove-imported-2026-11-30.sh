#!/usr/bin/env bash
# บอทขาย (ขึ้น): เลิกขายเครื่องนอก — บอทไม่เสนอ/ไม่พูดถึงเครื่องนอกและโปรฟรีดาวน์เครื่องนอก (เจ้าของสั่ง 2026-11-30 · ข้อความใหม่ 5 จุดตามร่างที่อนุมัติ)
#   แตะ: BASE 2 จุด · EXTRAS 42 จุด · KB promo:imported-free-down + faq:imported-device ปิด (active = false · ไม่ลบแถว) · KB warranty_claim (ประกันมือสอง 60 วัน)
#        · รูปตาราง shop_bot_rate_cards: ย้ายคีย์ imported_free_down → _retired_imported_free_down (บอทไม่รู้จักคีย์นี้ ⇒ ไม่ส่งรูปโปรเครื่องนอก)
#   คงไว้: ฟรีดาวน์เครื่องไทยมือสองบางเครื่อง · รับเทิร์นเครื่องนอกของลูกค้า (KB faq:imported-tradein) · ไม่ต้อง deploy เพื่อให้ prompt มีผล (cache 60 วินาที)
# ลำดับ: รัน apply-bot-delivery-100km-2026-11-30 ก่อน (ไฟล์นี้ต่อจากฉบับนั้น) · deploy โค้ดของ PR นี้ก่อนรันไฟล์นี้
# ไฟล์ SQL ถูกตัด  ก่อนส่งให้ psql — รันจาก checkout ที่เป็น CRLF (Windows) ได้
# รัน:  bash scripts/ops/apply-bot-remove-imported-2026-11-30.sh      (หลังรัน: bash scripts/ops/dump-persona-snapshot.sh)
# ด่าน: BASE/EXTRAS ต้องตรง md5 ฉบับหลังขึ้นส่งเครื่อง 100 กม. (d6f7c23e… / 810419a9…) + ข้อความเดิมทุกจุดเจอ 1 ครั้งพอดี + KB สองแถวต้องเปิดอยู่ + warranty_claim ต้องมีข้อความแยกเครื่องนอก 1 ครั้ง — ไม่ตรง = ทั้งชุด ROLLBACK ฐานไม่ถูกแตะ
# ผลตรวจขึ้น "✗" = ค่าใน DB ไม่ตรงฉบับที่รีวิว — ห้ามฝืน · ทดสอบแล้วบนฐานหลอกในเครื่อง: ขึ้น ✓ → ขึ้นซ้ำถูกปฏิเสธ → ถอยกลับตรง md5 เดิมทุกแถว (รูปตารางเรียงคีย์ JSON ใหม่ ความหมายเท่าเดิม)
# ถอย:  bash scripts/ops/rollback-bot-remove-imported-2026-11-30.sh
set -u
cd "$(dirname "$0")/../.."
PORT=${PORT:-15432}
PROXY_LOG=$(mktemp "${TMPDIR:-/tmp}/sqlproxy.XXXXXX")
PROXY_PID=""
ok()  { printf '[1;32m✓ %s[0m
' "$*"; }
die() { printf '[1;31m✗ %s[0m
' "$*"; cleanup; exit 1; }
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
# >>> backup (ข้อความ prompt/FAQ/ค่าตั้งรูปตารางของร้าน — ไม่มีข้อมูลลูกค้า)
BK="${BACKUP_DIR:-$HOME/bestchoice-ops-backups}/bot-remove-imported-2026-11-30-${BK_TAG}-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BK" || die "สร้างโฟลเดอร์สำรองไม่ได้: $BK"
psql "$PGURL" -qAt -c "SELECT value FROM system_config WHERE key='shop_bot_persona_base' AND deleted_at IS NULL" > "$BK/base.txt" || die "สำรอง BASE ไม่ได้"
psql "$PGURL" -qAt -c "SELECT value FROM system_config WHERE key='shop_bot_persona_bot_extras' AND deleted_at IS NULL" > "$BK/extras.txt" || die "สำรอง EXTRAS ไม่ได้"
psql "$PGURL" -qAt -c "SELECT json_agg(json_build_object('id',id,'intent',intent,'active',active,'response_template',response_template) ORDER BY id) FROM chat_knowledge_base WHERE (id IN ('promo:imported-free-down','faq:imported-device') OR intent = 'warranty_claim') AND deleted_at IS NULL" > "$BK/kb-rows.json" || die "สำรอง KB ไม่ได้"
psql "$PGURL" -qAt -c "SELECT value FROM system_config WHERE key='shop_bot_rate_cards' AND deleted_at IS NULL" > "$BK/rate-cards.json" || die "สำรองรูปตารางไม่ได้"
# psql -qAt เขียนบรรทัดว่าง 1 ไบต์เมื่อไม่พบแถว/json_agg เป็น NULL ⇒ ต้องมากกว่า 1 ไบต์ · KB ต้องครบ 3 แถว · รูปตารางว่างได้ (ไม่มีแถว = SQL ข้ามเอง)
for f in base.txt extras.txt kb-rows.json; do [ "$(wc -c < "$BK/$f")" -gt 1 ] || die "ไฟล์สำรอง $f ว่าง — ไม่ทำต่อ"; done
[ "$(grep -o '"id"' "$BK/kb-rows.json" | wc -l)" -eq 3 ] || die "สำรอง KB ได้ไม่ครบ 3 แถว — ไม่ทำต่อ"
ok "สำรองค่าก่อนรันไว้ที่ $BK"
# <<< backup

tr -d '' < scripts/ops/apply-bot-remove-imported-2026-11-30.sql | psql "$PGURL" -v ON_ERROR_STOP=1 -f - || die "apply ล้มเหลว (ทั้งชุดถูก ROLLBACK — ฐานไม่เปลี่ยน)"
ok "apply เสร็จ — เช็คผลตรวจด้านบนต้อง ✓ ทุกช่อง (มีผลใน 60 วินาที) · บรรทัด "KB ที่ยังมีคำว่าเครื่องนอก" คาดแค่ faq:imported-tradein"
