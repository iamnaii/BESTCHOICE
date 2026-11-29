import type { PrismaClient } from '@prisma/client';
import { DEFAULT_RECEIPT_WARRANTY_TERMS, RECEIPT_WARRANTY_TERMS_KEY } from '@installment/shared';

/**
 * ข้อความเงื่อนไขประกันร้าน — แก้ได้ที่ ตั้งค่า › สินค้า & การขาย › ใบเสร็จขายสด
 * ใช้ทั้งท้ายใบเสร็จขายสด (`SaleReceiptPdfService`) และหน้าต่างเงื่อนไขใน LINE (`LiffApiService` — CRM ก้อน 2)
 * แยกไฟล์จาก service ใบเสร็จเพื่อไม่ดึง puppeteer เข้าโมดูล LINE
 */
export async function loadReceiptTerms(prisma: Pick<PrismaClient, 'systemConfig'>): Promise<string> {
  const row = await prisma.systemConfig.findUnique({ where: { key: RECEIPT_WARRANTY_TERMS_KEY } });
  return row?.value?.trim() || DEFAULT_RECEIPT_WARRANTY_TERMS;
}
