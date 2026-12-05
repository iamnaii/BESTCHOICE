-- คลังคำตอบ "จ่ายแล้วยังล็อกอยู่" — ถอยกลับ — kb-paid-still-locked-shop-2026-12-05
--   คืน faq:paid-still-locked เป็นทุกช่องทาง (ข้อความไม่ถูกแตะตอนขึ้นอยู่แล้ว) + ปิด/ลบแบบ soft แถว faq:paid-still-locked-shop
-- ด่าน: แถวเดิมต้องเป็น LINE_FINANCE + md5 ข้อความเดิม — ไม่ตรง = ทั้งชุด ROLLBACK
BEGIN;

DO $G$ DECLARE r record; BEGIN
  SELECT id, channel, active, deleted_at, md5(response_template) AS h INTO r
    FROM chat_knowledge_base WHERE id = 'faq:paid-still-locked' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบแถว faq:paid-still-locked'; END IF;
  IF r.channel IS DISTINCT FROM 'LINE_FINANCE' THEN RAISE EXCEPTION 'faq:paid-still-locked ไม่ใช่ LINE_FINANCE (%) — ยังไม่ได้ขึ้น หรือมีคนแก้ ห้ามฝืน', r.channel; END IF;
  IF r.h <> '84fd5340770d3d68b515ca191678c557' THEN RAISE EXCEPTION 'faq:paid-still-locked ข้อความไม่ใช่ฉบับที่คาด (md5 %) — ห้ามฝืน', r.h; END IF;
END $G$;

UPDATE chat_knowledge_base SET channel = NULL, updated_at = now() WHERE id = 'faq:paid-still-locked';
UPDATE chat_knowledge_base SET active = false, deleted_at = now(), updated_at = now() WHERE id = 'faq:paid-still-locked-shop' AND deleted_at IS NULL;

SELECT CASE WHEN count(*) = 1 THEN '✓' ELSE '✗' END || ' faq:paid-still-locked กลับเป็นทุกช่องทาง'
  FROM chat_knowledge_base WHERE id = 'faq:paid-still-locked' AND channel IS NULL AND active AND deleted_at IS NULL;
SELECT CASE WHEN count(*) = 0 THEN '✓' ELSE '✗' END || ' faq:paid-still-locked-shop ถูกปิดแล้ว'
  FROM chat_knowledge_base WHERE id = 'faq:paid-still-locked-shop' AND deleted_at IS NULL;

COMMIT;
