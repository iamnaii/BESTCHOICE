-- บอทขาย (ถอย): bot-unlock-exchange-owndown-2026-12-05 — คืน BASE/EXTRAS/KB เป็นฉบับก่อนขึ้นทุกตัวอักษร
BEGIN;

-- >>> BASE
DO $G$ DECLARE v text; o text; n text; BEGIN
  SELECT value INTO v FROM system_config WHERE key='shop_bot_persona_base' AND deleted_at IS NULL FOR UPDATE;
  IF v IS NULL THEN RAISE EXCEPTION 'BASE: ไม่พบแถว'; END IF;
  IF md5(v) <> '3c5bc1eb919f2ced6aea6bc76d7ff305' THEN RAISE EXCEPTION 'BASE: ไม่ใช่ฉบับที่คาด (md5 % len %) — มีคนแก้หลังรีวิว ห้ามฝืน', md5(v), length(v); END IF;
  -- B1 คำต้องห้าม: ปลดทันที (ตาข่ายเมื่อ KB ยังไม่แก้)
  o := $Q26$"ไม่มีค่าใช้จ่าย" (ใช้ "วันรับเครื่องไม่ต้องจ่าย จ่ายงวดแรกเดือนถัดไป") · "ปลดทันที" / "ปลดให้ทันที" / "ปลดอัตโนมัติ" เรื่องเครื่องล็อก — แม้ผลค้นคลังคำตอบจะเขียนแบบนั้นก็ห้าม (ใช้ "ชำระยอดค้างแล้วเจ้าหน้าที่จะปลดล็อกให้") · $Q26$;
  n := $Q27$"ไม่มีค่าใช้จ่าย" (ใช้ "วันรับเครื่องไม่ต้องจ่าย จ่ายงวดแรกเดือนถัดไป") · $Q27$;
  IF (length(v) - length(replace(v, o, ''))) / length(o) <> 1 THEN RAISE EXCEPTION 'BASE B1: ข้อความเดิมเจอ % ครั้ง (ต้อง 1)', (length(v) - length(replace(v, o, ''))) / length(o); END IF;
  v := replace(v, o, n);
  IF md5(v) <> '7a5b843ddda643c24c9ba7271560690e' THEN RAISE EXCEPTION 'BASE: ผลหลังแก้ไม่ตรงฉบับที่ทดสอบ (md5 %)', md5(v); END IF;
  UPDATE system_config SET value = v, updated_at = now() WHERE key='shop_bot_persona_base' AND deleted_at IS NULL;
END $G$;
SELECT CASE WHEN md5(value) = '7a5b843ddda643c24c9ba7271560690e' THEN '✓' ELSE '✗' END || ' BASE len ' || length(value) || ' md5 ' || md5(value) FROM system_config WHERE key='shop_bot_persona_base' AND deleted_at IS NULL;
-- <<< BASE

-- >>> EXTRAS
DO $G$ DECLARE v text; o text; n text; BEGIN
  SELECT value INTO v FROM system_config WHERE key='shop_bot_persona_bot_extras' AND deleted_at IS NULL FOR UPDATE;
  IF v IS NULL THEN RAISE EXCEPTION 'EXTRAS: ไม่พบแถว'; END IF;
  IF md5(v) <> 'a5865caca38ae57b40c912fb62510f68' THEN RAISE EXCEPTION 'EXTRAS: ไม่ใช่ฉบับที่คาด (md5 % len %) — มีคนแก้หลังรีวิว ห้ามฝืน', md5(v), length(v); END IF;
  -- E3 คลังคำตอบ: คืนเครื่องเพราะผ่อนไม่ไหว ≠ เปลี่ยนเครื่อง 7 วัน
  o := $Q28$- **ลูกค้าถามคืนเครื่องเพราะผ่อนไม่ไหว / จ่ายไม่ไหว / ไม่อยากผ่อนต่อ** (ไม่ได้พูดถึงเครื่องเสียหรือตำหนิ) = คนละเรื่องกับเปลี่ยนเครื่อง 7 วัน — ห้ามตอบด้วยแถว exchange_7day แม้ผลค้นจะคืนมา · ตอบ 2 บรรทัดคำต่อคำ "เรื่องนี้เดี๋ยวแอดมินเช็คให้นะคะ" / "ทีมงานจะทักกลับในแชทนี้ค่ะ" + handoff_to_human(reason: "info_request")
- เจอ {{ตัวแปร}} (เช่น {{ค่างวด}})$Q28$;
  n := $Q29$- เจอ {{ตัวแปร}} (เช่น {{ค่างวด}})$Q29$;
  IF (length(v) - length(replace(v, o, ''))) / length(o) <> 1 THEN RAISE EXCEPTION 'EXTRAS E3: ข้อความเดิมเจอ % ครั้ง (ต้อง 1)', (length(v) - length(replace(v, o, ''))) / length(o); END IF;
  v := replace(v, o, n);
  -- E2 ขั้น 4B: ลูกค้าบอกยอดดาวน์เอง
  o := $Q30$- แต่ละเรทมีค่างวดของตัวเอง — **ค่างวดต้องคู่กับดาวน์ของเรทเดียวกันเสมอ ห้ามสลับ**
- **ลูกค้าบอกยอดดาวน์มาเอง และยอดนั้นมากกว่าดาวน์ที่ต่ำที่สุดในผล tool** (เช่น "ดาวน์ 10,000 ส่งเดือนเท่าไร") → บอกเรทตามตารางตามปกติ แล้วต่อท้ายก้อนเรท 2 บรรทัดคำต่อคำ:
  "วางดาวน์ <ยอดที่ลูกค้าบอก> บาท ค่างวดจะลดลงจากในตารางค่ะ"
  "ยอดจริงเดี๋ยวทีมงานคิดให้นะคะ"
  + notify_staff(reason: "ลูกค้าขอวางดาวน์ <ยอด> บาท <รุ่น ความจุ มือ 1/มือสอง>") เทิร์นเดียวกัน · ห้ามคำนวณค่างวดใหม่เอง ห้ามบอกว่ายอดนั้นอยู่ระหว่างเรทไหน
$Q30$;
  n := $Q31$- แต่ละเรทมีค่างวดของตัวเอง — **ค่างวดต้องคู่กับดาวน์ของเรทเดียวกันเสมอ ห้ามสลับ**
$Q31$;
  IF (length(v) - length(replace(v, o, ''))) / length(o) <> 1 THEN RAISE EXCEPTION 'EXTRAS E2: ข้อความเดิมเจอ % ครั้ง (ต้อง 1)', (length(v) - length(replace(v, o, ''))) / length(o); END IF;
  v := replace(v, o, n);
  -- E1 MDM: ปลดล็อกโดยเจ้าหน้าที่ (คำตัดสินเจ้าของ #44)
  o := $Q32$ระบบเตือนก่อนล็อก 1-3 วัน + ชำระยอดค้างแล้วเจ้าหน้าที่จะปลดล็อกให้ (ห้ามพูด "ปลดทันที" / "ปลดอัตโนมัติ")$Q32$;
  n := $Q33$ระบบเตือนก่อนล็อก 1-3 วัน + จ่ายในวันเดียว ปลดทันที$Q33$;
  IF (length(v) - length(replace(v, o, ''))) / length(o) <> 1 THEN RAISE EXCEPTION 'EXTRAS E1: ข้อความเดิมเจอ % ครั้ง (ต้อง 1)', (length(v) - length(replace(v, o, ''))) / length(o); END IF;
  v := replace(v, o, n);
  IF md5(v) <> '1114dbdf2c774955b97e2dec3b5ba93e' THEN RAISE EXCEPTION 'EXTRAS: ผลหลังแก้ไม่ตรงฉบับที่ทดสอบ (md5 %)', md5(v); END IF;
  UPDATE system_config SET value = v, updated_at = now() WHERE key='shop_bot_persona_bot_extras' AND deleted_at IS NULL;
END $G$;
SELECT CASE WHEN md5(value) = '1114dbdf2c774955b97e2dec3b5ba93e' THEN '✓' ELSE '✗' END || ' EXTRAS len ' || length(value) || ' md5 ' || md5(value) FROM system_config WHERE key='shop_bot_persona_bot_extras' AND deleted_at IS NULL;
-- <<< EXTRAS

-- >>> KB faq:device-lock (ถอยคืนข้อความเดิม)
DO $G$ DECLARE v text; c int; BEGIN
  SELECT count(*) INTO c FROM chat_knowledge_base WHERE id = 'faq:device-lock' AND deleted_at IS NULL;
  IF c <> 1 THEN RAISE EXCEPTION 'KB faq:device-lock: คาด 1 แถว พบ %', c; END IF;
  SELECT response_template INTO v FROM chat_knowledge_base WHERE id = 'faq:device-lock' AND deleted_at IS NULL FOR UPDATE;
  c := (length(v) - length(replace(v, $Q34$ชำระยอดค้างแล้วเจ้าหน้าที่จะปลดล็อกให้$Q34$, ''))) / length($Q35$ชำระยอดค้างแล้วเจ้าหน้าที่จะปลดล็อกให้$Q35$);
  IF c <> 1 THEN RAISE EXCEPTION 'KB faq:device-lock: ข้อความเดิมเจอ % ครั้ง (ต้อง 1) — ข้อความในคลังไม่ตรงที่คาด แก้ที่หน้าคลังคำตอบแทน', c; END IF;
  UPDATE chat_knowledge_base SET response_template = replace(v, $Q36$ชำระยอดค้างแล้วเจ้าหน้าที่จะปลดล็อกให้$Q36$, $Q37$จ่ายครบปลดให้ทันที$Q37$), updated_at = now() WHERE id = 'faq:device-lock' AND deleted_at IS NULL;
END $G$;
SELECT CASE WHEN position($Q38$จ่ายครบปลดให้ทันที$Q38$ in response_template) > 0 AND position($Q39$ชำระยอดค้างแล้วเจ้าหน้าที่จะปลดล็อกให้$Q39$ in response_template) = 0 THEN '✓' ELSE '✗' END || ' KB faq:device-lock ' || replace(response_template, E'\n', ' / ') FROM chat_knowledge_base WHERE id = 'faq:device-lock' AND deleted_at IS NULL;
-- <<< KB faq:device-lock

-- >>> KB faq:exchange-7day (ปิด + ลบแบบ soft — ไม่ลบแถวจริง)
UPDATE chat_knowledge_base SET active = false, deleted_at = now(), updated_at = now() WHERE id = 'faq:exchange-7day' AND deleted_at IS NULL;
SELECT CASE WHEN count(*) = 0 THEN '✓' ELSE '✗' END || ' KB faq:exchange-7day ถูกปิดแล้ว' FROM chat_knowledge_base WHERE id = 'faq:exchange-7day' AND deleted_at IS NULL;
-- <<< KB faq:exchange-7day

COMMIT;
