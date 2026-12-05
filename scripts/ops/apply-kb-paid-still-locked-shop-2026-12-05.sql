-- คลังคำตอบ "จ่ายแล้วยังล็อกอยู่" — แยกคำตอบฝั่งร้าน (ขึ้น) — kb-paid-still-locked-shop-2026-12-05
--   ที่มา: คำตัดสินเจ้าของ #44 (เจ้าหน้าที่ปลดล็อกให้ — ไม่รับปากว่า "ทันที") · เจ้าของสั่ง 2026-12-05 "เฉพาะตอบ shop ก่อน"
--   ทำ: faq:paid-still-locked (เดิม = ทุกช่องทาง) → ตั้งเป็น LINE_FINANCE ข้อความเดิมทุกตัวอักษร (บอทการเงินตอบเหมือนเดิม)
--       + แถวใหม่ faq:paid-still-locked-shop (LINE_SHOP — บอทร้านอ่านแถว LINE_SHOP/FACEBOOK/WEB ทุกช่องที่มันตอบ)
--         คัดลอกคำค้น/ลำดับ/ประเภทจากแถวเดิม · intent แยก paid_still_locked_shop (การปรับลำดับจากคะแนนลูกค้าค้นแถวด้วย intent)
--         แก้บรรทัดแรก "ปกติทีมปลดให้ทันทีที่เห็นยอดเข้าค่ะ" → "เจ้าหน้าที่จะปลดล็อกให้ค่ะ" ส่วนที่เหลือคงเดิม
-- md5 response_template: เดิม 84fd5340770d3d68b515ca191678c557 · แถวร้าน 7e74221ffb8703708e1b833c0a207ace
-- ด่าน: แถวเดิมต้องใช้งาน + ทุกช่องทาง + md5 ตรง · แถวร้านต้องยังไม่มี (หรือถูกลบโดยสคริปต์ถอย) · ผลหลังแก้ตรง md5 · ไม่ตรง = ทั้งชุด ROLLBACK
-- ไม่ต้อง deploy (บอทอ่านคลังคำตอบสดทุกครั้ง)
BEGIN;

DO $G$ DECLARE r record; s record; BEGIN
  SELECT id, channel, active, deleted_at, md5(response_template) AS h INTO r
    FROM chat_knowledge_base WHERE id = 'faq:paid-still-locked' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบแถว faq:paid-still-locked'; END IF;
  IF r.deleted_at IS NOT NULL OR NOT r.active THEN RAISE EXCEPTION 'faq:paid-still-locked ถูกปิด/ลบอยู่ — ห้ามฝืน'; END IF;
  IF r.channel IS NOT NULL THEN RAISE EXCEPTION 'faq:paid-still-locked ไม่ใช่ทุกช่องทางแล้ว (%) — มีคนแก้หลังรีวิว ห้ามฝืน', r.channel; END IF;
  IF r.h <> '84fd5340770d3d68b515ca191678c557' THEN RAISE EXCEPTION 'faq:paid-still-locked ข้อความไม่ใช่ฉบับที่คาด (md5 %) — ห้ามฝืน', r.h; END IF;
  SELECT id, deleted_at INTO s FROM chat_knowledge_base WHERE id = 'faq:paid-still-locked-shop' FOR UPDATE;
  IF FOUND AND s.deleted_at IS NULL THEN RAISE EXCEPTION 'มีแถว faq:paid-still-locked-shop ใช้งานอยู่แล้ว — ขึ้นไปแล้ว?'; END IF;
END $G$;

INSERT INTO chat_knowledge_base (id, channel, category, intent, trigger_keywords, example_questions, response_template, response_type, requires_auth, active, priority, created_at, updated_at)
SELECT 'faq:paid-still-locked-shop', 'LINE_SHOP'::"ChatChannel", category, 'paid_still_locked_shop', trigger_keywords, example_questions,
       replace(response_template, $O$จ่ายยอดค้างครบแล้ว ปกติทีมปลดให้ทันทีที่เห็นยอดเข้าค่ะ$O$, $N$จ่ายยอดค้างครบแล้ว เจ้าหน้าที่จะปลดล็อกให้ค่ะ$N$),
       response_type, requires_auth, true, priority, now(), now()
  FROM chat_knowledge_base WHERE id = 'faq:paid-still-locked'
ON CONFLICT (id) DO UPDATE SET channel = EXCLUDED.channel, category = EXCLUDED.category, intent = EXCLUDED.intent, trigger_keywords = EXCLUDED.trigger_keywords,
  example_questions = EXCLUDED.example_questions, response_template = EXCLUDED.response_template, response_type = EXCLUDED.response_type,
  requires_auth = EXCLUDED.requires_auth, priority = EXCLUDED.priority, active = true, deleted_at = NULL, updated_at = now();

UPDATE chat_knowledge_base SET channel = 'LINE_FINANCE'::"ChatChannel", updated_at = now() WHERE id = 'faq:paid-still-locked';

DO $V$ BEGIN
  IF (SELECT md5(response_template) FROM chat_knowledge_base
       WHERE id = 'faq:paid-still-locked-shop' AND channel = 'LINE_SHOP' AND active AND deleted_at IS NULL) IS DISTINCT FROM '7e74221ffb8703708e1b833c0a207ace'
  THEN RAISE EXCEPTION 'แถวร้านหลังแก้ไม่ตรงฉบับที่ทดสอบ — ROLLBACK'; END IF;
  IF (SELECT md5(response_template) FROM chat_knowledge_base
       WHERE id = 'faq:paid-still-locked' AND channel = 'LINE_FINANCE' AND active AND deleted_at IS NULL) IS DISTINCT FROM '84fd5340770d3d68b515ca191678c557'
  THEN RAISE EXCEPTION 'แถวการเงินหลังแก้ไม่ตรงข้อความเดิม — ROLLBACK'; END IF;
END $V$;

SELECT '✓ ' || id || ' · ' || coalesce(channel::text, 'ทุกช่องทาง') || ' · ' || intent || ' · ' || split_part(response_template, E'\n', 1)
  FROM chat_knowledge_base WHERE id IN ('faq:paid-still-locked', 'faq:paid-still-locked-shop') AND deleted_at IS NULL ORDER BY id;

COMMIT;
