/**
 * คำตอบสั้นที่เป็น "การรับปากเปล่า ๆ" ('ได้ค่ะ' 'ผ่านค่ะ' 'มีค่ะ' 'ส่งได้ค่ะ') — ไม่มีข้อมูลรองรับ
 * ถ้าไม่ได้เรียกเครื่องมือในเทิร์นนั้น = อาจรับปากเรื่องนโยบาย/อนุมัติ/สต๊อกเอง ⇒ ไม่ส่งอัตโนมัติ
 * (แทนกฎเดิม "สั้นกว่า 20 ตัวอักษร = 0.6" ที่เปลี่ยน 'ยินดีค่ะ 😊' เป็นข้อความรอแอดมิน — synth C02)
 */
const BARE_PROMISE_RE =
  /^(?:ได้|มี|ผ่าน|ส่งได้|ผ่อนได้|ทำได้|รับได้|อนุมัติ|ใช่)(?:เลย|แน่นอน|แน่ๆ|แน่|แล้ว)?(?:ค่ะ|คะ|ค่า|ครับ|นะคะ|จ้า|จ้ะ)?(?:พี่)?$/;
export function isBarePromise(reply: string): boolean {
  const t = reply.trim();
  if (!t || t.length >= 20) return false;
  // ตัดอีโมจิ/เครื่องหมาย/ช่องว่าง เหลือแต่ตัวอักษรไทย-อังกฤษ-ตัวเลข
  const core = t.replace(/[^฀-๿a-zA-Z0-9]/g, '');
  return BARE_PROMISE_RE.test(core);
}

export function parseRecommendationBudget(v: unknown): number | undefined {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  const raw = String(v).replace(/,/g, '').trim().toLowerCase();
  const m = /(\d+(?:\.\d+)?)\s*(หมื่น|พัน|k)?/.exec(raw);
  if (!m) return undefined;
  const mult = m[2] === 'หมื่น' ? 10_000 : m[2] === 'พัน' || m[2] === 'k' ? 1_000 : 1;
  const n = Number(m[1]) * mult;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * ร้านเลิกขายเครื่องนอก (เจ้าของ 2026-11-30) แต่ข้อความอัตโนมัติเดิมของเพจ (Meta) / โปรเดิมในประวัติ
 * ยังพูดถึง "ตารางผ่อนเครื่องนอก · ดาวน์ 0 บาท · ประกันร้าน 30 วัน" ⇒ ลูกค้าตอบต่อด้วยรุ่นโดยเข้าใจว่าได้เครื่องนอก.
 * persona ขั้น 3.5 สั่งให้ขึ้นต้นด้วยสคริปต์ "ตอนนี้ร้านไม่มีเครื่องนอกแล้วค่ะ" แต่โมเดลทำไม่ครบทุกครั้ง
 * (eval E02/NS2 พลาด ~1 ใน 3) — บรรทัดระบบนี้ deterministic ใส่หน้าข้อความล่าสุดคู่กับเวลาร้าน.
 *
 * จับเฉพาะข้อความฝั่งร้านที่พูดถึงเครื่องนอก**พร้อมคำของโปรเดิม** (ตาราง/ฟรีดาวน์/ดาวน์ 0/30 วัน/โปร) —
 * คำตอบเรื่องรับเทิร์นเครื่องนอกของลูกค้า ("เครื่องนอกนำมาเทิร์นได้ค่ะ") ร้านยังรับ ห้ามสั่งสคริปต์ปฏิเสธ.
 * บอกไปแล้วครั้งหนึ่ง (มี "ร้านไม่มีเครื่องนอกแล้ว" ในประวัติ) = ไม่สั่งซ้ำ.
 */
const RETIRED_IMPORTED_PROMO_RE = /เครื่องนอก[\s\S]*(?:ตาราง|ฟรีดาวน์|ดาวน์ 0|30 วัน|โปร)|(?:ตาราง|ฟรีดาวน์|ดาวน์ 0|30 วัน|โปร)[\s\S]*เครื่องนอก/;
const IMPORTED_RETIRED_TOLD = 'ร้านไม่มีเครื่องนอกแล้ว';

export function importedAutoReplyLine(
  prior: readonly { role: 'user' | 'assistant'; content: string }[] | undefined,
): string | null {
  const shop = (prior ?? []).filter((m) => m.role === 'assistant');
  if (shop.some((m) => m.content.includes(IMPORTED_RETIRED_TOLD))) return null;
  if (!shop.some((m) => RETIRED_IMPORTED_PROMO_RE.test(m.content))) return null;
  return (
    '[ข้อความฝั่งร้านก่อนหน้า (ข้อความอัตโนมัติเดิมของเพจ) พูดถึงโปรเครื่องนอก แต่ร้านเลิกขายเครื่องนอกแล้ว — ' +
    'คำตอบนี้ต้องขึ้นต้นด้วยสคริปต์ "ตอนนี้ร้านไม่มีเครื่องนอกแล้วค่ะ" ของขั้น 3.5 เป็นก้อนแรกเสมอ ' +
    'รวมถึงตอนที่หาเรทไม่เจอ ถามความจุ หรือแจ้งแอดมิน (บอกเรื่องนี้ก่อน แล้วค่อยต่อด้วยเรื่องอื่น) — ข้อความระบบ ลูกค้าไม่เห็น]'
  );
}

export function estimateReplyConfidence(reply: string, toolsUsed: string[]): number {
  if (toolsUsed.includes('handoff_to_human')) return 0.3;
  if (!reply.trim()) return 0;
  if (toolsUsed.length === 0 && isBarePromise(reply)) return 0.6;
  if (toolsUsed.length > 0) return 0.95;
  return 0.9;
}
