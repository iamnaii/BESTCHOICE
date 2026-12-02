import { Prisma } from '@prisma/client';

/**
 * select ของพนักงาน (`User`) ที่ส่งกลับไปแสดงชื่อ — คำตัดสินเจ้าของ 2 ธ.ค. 2569: ชื่อพนักงานทุกจุด =
 * "ชื่อ นามสกุล (ชื่อเล่น)" ⇒ ทุก relation ที่ชี้ไป User และเลือก `name` ต้องเลือก `nickname` คู่กันเสมอ
 * แล้วจัดรูปด้วย `staffDisplayName` จาก `@installment/shared` (ห้ามต่อวงเล็บเอง)
 *
 * ใช้กับ relation ที่ชี้ไป **User เท่านั้น** — Customer ก็มี `nickname` แต่ไม่อยู่ในขอบเขตนี้
 * เรียง/ค้นหายังใช้ `name` ดิบ · ชื่อในเอกสารสัญญา/ภาษี/เงินเดือนใช้ `name` ดิบ
 */
export const STAFF_REF_SELECT = {
  id: true,
  name: true,
  nickname: true,
} as const satisfies Prisma.UserSelect;

/** แบบไม่มี id — สำหรับจุดที่เลือกแค่ชื่อไปแสดง */
export const STAFF_NAME_SELECT = {
  name: true,
  nickname: true,
} as const satisfies Prisma.UserSelect;

/** รูปพนักงานที่ API ส่งกลับ — `name` ดิบ (เรียง/ค้นหา/ลายเซ็น) + `nickname` ให้หน้าเว็บจัดรูปด้วย `staffDisplayName` */
export interface StaffRef {
  id: string;
  name: string;
  nickname?: string | null;
}
