-- บอทขาย (ขึ้น): ปลดล็อกโดยเจ้าหน้าที่ · เปลี่ยนเครื่องตำหนิ 7 วัน · ลูกค้าบอกยอดดาวน์เอง — bot-unlock-exchange-owndown-2026-12-05
--   ที่มา: คำตัดสินเจ้าของ #44 (ข้อความแจ้งล็อก "เจ้าหน้าที่จะปลดล็อคให้") + 2026-11-27 (เปลี่ยนได้เฉพาะเครื่องตำหนิใน 7 วัน ไม่รับเปลี่ยนใจ)
--   ถ้อยคำลูกค้า = หน้าเว็บที่เจ้าของอนุมัติแล้ว (/installment-terms · /returns) · ทดสอบด้วยบทสนทนาจำลอง 6 ฉาก ก่อนแก้ 5 รอบ / หลังแก้ 3+3 รอบ
-- แตะ: BASE 1 จุด · EXTRAS 3 จุด · KB faq:device-lock 1 จุด · KB ใหม่ faq:exchange-7day (channel NULL = ทุกช่องทาง)
-- md5: BASE 7a5b843ddda643c24c9ba7271560690e → 3c5bc1eb919f2ced6aea6bc76d7ff305 · EXTRAS 1114dbdf2c774955b97e2dec3b5ba93e → a5865caca38ae57b40c912fb62510f68
-- ด่าน: md5 ฉบับก่อนแก้ต้องตรง + ข้อความเดิมทุกจุดเจอ 1 ครั้งพอดี + ผลหลังแก้ตรง md5 ฉบับที่ทดสอบ · ไม่ตรง = ทั้งชุด ROLLBACK
-- ไม่ต้อง deploy (PersonaService cache 60 วินาที)
BEGIN;

-- >>> BASE
DO $G$ DECLARE v text; o text; n text; BEGIN
  SELECT value INTO v FROM system_config WHERE key='shop_bot_persona_base' AND deleted_at IS NULL FOR UPDATE;
  IF v IS NULL THEN RAISE EXCEPTION 'BASE: ไม่พบแถว'; END IF;
  IF md5(v) <> '7a5b843ddda643c24c9ba7271560690e' THEN RAISE EXCEPTION 'BASE: ไม่ใช่ฉบับที่คาด (md5 % len %) — มีคนแก้หลังรีวิว ห้ามฝืน', md5(v), length(v); END IF;
  -- B1 คำต้องห้าม: ปลดทันที (ตาข่ายเมื่อ KB ยังไม่แก้)
  o := $Q11$"ไม่มีค่าใช้จ่าย" (ใช้ "วันรับเครื่องไม่ต้องจ่าย จ่ายงวดแรกเดือนถัดไป") · $Q11$;
  n := $Q12$"ไม่มีค่าใช้จ่าย" (ใช้ "วันรับเครื่องไม่ต้องจ่าย จ่ายงวดแรกเดือนถัดไป") · "ปลดทันที" / "ปลดให้ทันที" / "ปลดอัตโนมัติ" เรื่องเครื่องล็อก — แม้ผลค้นคลังคำตอบจะเขียนแบบนั้นก็ห้าม (ใช้ "ชำระยอดค้างแล้วเจ้าหน้าที่จะปลดล็อกให้") · $Q12$;
  IF (length(v) - length(replace(v, o, ''))) / length(o) <> 1 THEN RAISE EXCEPTION 'BASE B1: ข้อความเดิมเจอ % ครั้ง (ต้อง 1)', (length(v) - length(replace(v, o, ''))) / length(o); END IF;
  v := replace(v, o, n);
  IF md5(v) <> '3c5bc1eb919f2ced6aea6bc76d7ff305' THEN RAISE EXCEPTION 'BASE: ผลหลังแก้ไม่ตรงฉบับที่ทดสอบ (md5 %)', md5(v); END IF;
  UPDATE system_config SET value = v, updated_at = now() WHERE key='shop_bot_persona_base' AND deleted_at IS NULL;
END $G$;
SELECT CASE WHEN md5(value) = '3c5bc1eb919f2ced6aea6bc76d7ff305' THEN '✓' ELSE '✗' END || ' BASE len ' || length(value) || ' md5 ' || md5(value) FROM system_config WHERE key='shop_bot_persona_base' AND deleted_at IS NULL;
-- <<< BASE

-- >>> EXTRAS
DO $G$ DECLARE v text; o text; n text; BEGIN
  SELECT value INTO v FROM system_config WHERE key='shop_bot_persona_bot_extras' AND deleted_at IS NULL FOR UPDATE;
  IF v IS NULL THEN RAISE EXCEPTION 'EXTRAS: ไม่พบแถว'; END IF;
  IF md5(v) <> '1114dbdf2c774955b97e2dec3b5ba93e' THEN RAISE EXCEPTION 'EXTRAS: ไม่ใช่ฉบับที่คาด (md5 % len %) — มีคนแก้หลังรีวิว ห้ามฝืน', md5(v), length(v); END IF;
  -- E1 MDM: ปลดล็อกโดยเจ้าหน้าที่ (คำตัดสินเจ้าของ #44)
  o := $Q13$ระบบเตือนก่อนล็อก 1-3 วัน + จ่ายในวันเดียว ปลดทันที$Q13$;
  n := $Q14$ระบบเตือนก่อนล็อก 1-3 วัน + ชำระยอดค้างแล้วเจ้าหน้าที่จะปลดล็อกให้ (ห้ามพูด "ปลดทันที" / "ปลดอัตโนมัติ")$Q14$;
  IF (length(v) - length(replace(v, o, ''))) / length(o) <> 1 THEN RAISE EXCEPTION 'EXTRAS E1: ข้อความเดิมเจอ % ครั้ง (ต้อง 1)', (length(v) - length(replace(v, o, ''))) / length(o); END IF;
  v := replace(v, o, n);
  -- E2 ขั้น 4B: ลูกค้าบอกยอดดาวน์เอง
  o := $Q15$- แต่ละเรทมีค่างวดของตัวเอง — **ค่างวดต้องคู่กับดาวน์ของเรทเดียวกันเสมอ ห้ามสลับ**
$Q15$;
  n := $Q16$- แต่ละเรทมีค่างวดของตัวเอง — **ค่างวดต้องคู่กับดาวน์ของเรทเดียวกันเสมอ ห้ามสลับ**
- **ลูกค้าบอกยอดดาวน์มาเอง และยอดนั้นมากกว่าดาวน์ที่ต่ำที่สุดในผล tool** (เช่น "ดาวน์ 10,000 ส่งเดือนเท่าไร") → บอกเรทตามตารางตามปกติ แล้วต่อท้ายก้อนเรท 2 บรรทัดคำต่อคำ:
  "วางดาวน์ <ยอดที่ลูกค้าบอก> บาท ค่างวดจะลดลงจากในตารางค่ะ"
  "ยอดจริงเดี๋ยวทีมงานคิดให้นะคะ"
  + notify_staff(reason: "ลูกค้าขอวางดาวน์ <ยอด> บาท <รุ่น ความจุ มือ 1/มือสอง>") เทิร์นเดียวกัน · ห้ามคำนวณค่างวดใหม่เอง ห้ามบอกว่ายอดนั้นอยู่ระหว่างเรทไหน
$Q16$;
  IF (length(v) - length(replace(v, o, ''))) / length(o) <> 1 THEN RAISE EXCEPTION 'EXTRAS E2: ข้อความเดิมเจอ % ครั้ง (ต้อง 1)', (length(v) - length(replace(v, o, ''))) / length(o); END IF;
  v := replace(v, o, n);
  -- E3 คลังคำตอบ: คืนเครื่องเพราะผ่อนไม่ไหว ≠ เปลี่ยนเครื่อง 7 วัน
  o := $Q17$- เจอ {{ตัวแปร}} (เช่น {{ค่างวด}})$Q17$;
  n := $Q18$- **ลูกค้าถามคืนเครื่องเพราะผ่อนไม่ไหว / จ่ายไม่ไหว / ไม่อยากผ่อนต่อ** (ไม่ได้พูดถึงเครื่องเสียหรือตำหนิ) = คนละเรื่องกับเปลี่ยนเครื่อง 7 วัน — ห้ามตอบด้วยแถว exchange_7day แม้ผลค้นจะคืนมา · ตอบ 2 บรรทัดคำต่อคำ "เรื่องนี้เดี๋ยวแอดมินเช็คให้นะคะ" / "ทีมงานจะทักกลับในแชทนี้ค่ะ" + handoff_to_human(reason: "info_request")
- เจอ {{ตัวแปร}} (เช่น {{ค่างวด}})$Q18$;
  IF (length(v) - length(replace(v, o, ''))) / length(o) <> 1 THEN RAISE EXCEPTION 'EXTRAS E3: ข้อความเดิมเจอ % ครั้ง (ต้อง 1)', (length(v) - length(replace(v, o, ''))) / length(o); END IF;
  v := replace(v, o, n);
  IF md5(v) <> 'a5865caca38ae57b40c912fb62510f68' THEN RAISE EXCEPTION 'EXTRAS: ผลหลังแก้ไม่ตรงฉบับที่ทดสอบ (md5 %)', md5(v); END IF;
  UPDATE system_config SET value = v, updated_at = now() WHERE key='shop_bot_persona_bot_extras' AND deleted_at IS NULL;
END $G$;
SELECT CASE WHEN md5(value) = 'a5865caca38ae57b40c912fb62510f68' THEN '✓' ELSE '✗' END || ' EXTRAS len ' || length(value) || ' md5 ' || md5(value) FROM system_config WHERE key='shop_bot_persona_bot_extras' AND deleted_at IS NULL;
-- <<< EXTRAS

-- >>> KB faq:device-lock (ปลดล็อกโดยเจ้าหน้าที่)
DO $G$ DECLARE v text; c int; BEGIN
  SELECT count(*) INTO c FROM chat_knowledge_base WHERE id = 'faq:device-lock' AND deleted_at IS NULL;
  IF c <> 1 THEN RAISE EXCEPTION 'KB faq:device-lock: คาด 1 แถว พบ %', c; END IF;
  SELECT response_template INTO v FROM chat_knowledge_base WHERE id = 'faq:device-lock' AND deleted_at IS NULL FOR UPDATE;
  c := (length(v) - length(replace(v, $Q19$จ่ายครบปลดให้ทันที$Q19$, ''))) / length($Q20$จ่ายครบปลดให้ทันที$Q20$);
  IF c <> 1 THEN RAISE EXCEPTION 'KB faq:device-lock: ข้อความเดิมเจอ % ครั้ง (ต้อง 1) — ข้อความในคลังไม่ตรงที่คาด แก้ที่หน้าคลังคำตอบแทน', c; END IF;
  UPDATE chat_knowledge_base SET response_template = replace(v, $Q21$จ่ายครบปลดให้ทันที$Q21$, $Q22$ชำระยอดค้างแล้วเจ้าหน้าที่จะปลดล็อกให้$Q22$), updated_at = now() WHERE id = 'faq:device-lock' AND deleted_at IS NULL;
END $G$;
SELECT CASE WHEN position($Q23$ชำระยอดค้างแล้วเจ้าหน้าที่จะปลดล็อกให้$Q23$ in response_template) > 0 AND position($Q24$จ่ายครบปลดให้ทันที$Q24$ in response_template) = 0 THEN '✓' ELSE '✗' END || ' KB faq:device-lock ' || replace(response_template, E'\n', ' / ') FROM chat_knowledge_base WHERE id = 'faq:device-lock' AND deleted_at IS NULL;
-- <<< KB faq:device-lock

-- >>> KB faq:exchange-7day (แถวใหม่)
DO $G$ BEGIN
  IF EXISTS (SELECT 1 FROM chat_knowledge_base WHERE id = 'faq:exchange-7day' AND deleted_at IS NULL) THEN RAISE EXCEPTION 'KB faq:exchange-7day: มีแถวที่ใช้งานอยู่แล้ว — ห้ามทับ'; END IF;
END $G$;
INSERT INTO chat_knowledge_base (id, channel, category, intent, trigger_keywords, example_questions, response_template, response_type, requires_auth, active, priority, created_at, updated_at)
VALUES ('faq:exchange-7day', NULL, 'POLICY', 'exchange_7day', ARRAY[$Q1$เปลี่ยนใจ$Q1$,$Q2$ไม่ชอบ$Q2$,$Q3$เปลี่ยนเครื่อง$Q3$,$Q4$ตำหนิ$Q4$,$Q5$เครื่องเสีย$Q5$,$Q6$เครื่องมีปัญหา$Q6$,$Q7$รับคืน$Q7$,$Q8$คืนได้ไหม$Q8$,$Q9$คืนเงิน$Q9$,$Q10$7 วัน$Q10$]::text[], ARRAY[]::text[], $Q25$เครื่องมีตำหนิหรือใช้งานผิดปกติภายใน 7 วันหลังรับเครื่อง เปลี่ยนเครื่องรุ่นเดียวกันให้ค่ะ
นำเครื่องพร้อมอุปกรณ์ครบชุดมาที่ร้าน ทีมงานตรวจให้ก่อนนะคะ
เปลี่ยนได้เฉพาะเครื่องที่มีตำหนิ ไม่รับเปลี่ยนหรือคืนกรณีเปลี่ยนใจค่ะ
---
หลัง 7 วัน มือสองมีประกันร้าน 60 วัน เครื่องมีปัญหาจากอุปกรณ์ภายในซ่อมหรือเปลี่ยนให้ฟรี · มือ 1 ใช้ประกันศูนย์ 1 ปีค่ะ$Q25$, 'info', false, true, 100, now(), now())
ON CONFLICT (id) DO UPDATE SET channel = EXCLUDED.channel, category = EXCLUDED.category, intent = EXCLUDED.intent, trigger_keywords = EXCLUDED.trigger_keywords,
  example_questions = EXCLUDED.example_questions, response_template = EXCLUDED.response_template, response_type = EXCLUDED.response_type,
  requires_auth = EXCLUDED.requires_auth, priority = EXCLUDED.priority, active = true, deleted_at = NULL, updated_at = now();
SELECT CASE WHEN count(*) = 1 THEN '✓' ELSE '✗' END || ' KB faq:exchange-7day ใช้งาน' FROM chat_knowledge_base WHERE id = 'faq:exchange-7day' AND deleted_at IS NULL AND active;
-- <<< KB faq:exchange-7day

COMMIT;
