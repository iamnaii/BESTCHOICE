import type { Logger } from '@nestjs/common';
import Decimal from 'decimal.js';
import * as Sentry from '@sentry/nestjs';
import type { PrismaService } from '../../prisma/prisma.service';
import { loadTemplateTerms, type TemplateTerms } from '../../utils/pricing-template-terms.util';
import type { ProductTemplateFields } from '../../utils/product-finance-price.util';

/**
 * ราคากลางของเครื่องในคำขอหน้าร้าน — อ่านครั้งเดียว อ่านไม่ได้ต้องไม่ทำให้หน้าล้ม
 * null = อ่านไม่ได้ (log + Sentry แล้ว) · ผู้เรียกใช้ขั้นต่ำ % ของเรท 1 และไม่มีกล่องเรท 2
 */
export async function loadShopTemplateTerms(
  prisma: PrismaService,
  products: Array<ProductTemplateFields & { id: string }>,
  logger: Logger,
): Promise<Map<string, TemplateTerms | null> | null> {
  try {
    return await loadTemplateTerms(prisma, products);
  } catch (err) {
    logger.warn(
      `อ่านราคากลางของหน้าร้านไม่ได้ในคำขอนี้: ${err instanceof Error ? err.message : String(err)}`,
    );
    Sentry.captureException(err, { tags: { subsystem: 'shop-template-terms' } });
    return null;
  }
}

/** เพดานเงินดาวน์เรท 1 บนหน้าร้าน = 90% ของราคาผ่อน ปัดลงเป็นบาทเต็ม — ค่าเดียวกับ MAX_DOWN_PCT ของเว็บ */
export const SHOP_MAX_DOWN_RATIO = new Decimal('0.90');

/**
 * ดาวน์ขั้นต่ำรายรุ่นที่ใช้จริง — ดาวน์ของราคากลางไม่เกินเพดาน 90% และต้องสูงกว่าดาวน์จาก % ที่จะใช้
 * null = ไม่มีดาวน์รายรุ่น หรือไม่สูงกว่า (ใช้ดาวน์จาก % ตามเดิม) · การ์ดกับหน้ารายละเอียดใช้ตัวนี้ตัวเดียว
 */
export function modelDownFloor(
  price: Decimal,
  pctDown: Decimal,
  modelDown: number | null | undefined,
): Decimal | null {
  if (modelDown == null) return null;
  const capped = Decimal.min(modelDown, price.mul(SHOP_MAX_DOWN_RATIO).floor());
  return capped.gt(pctDown) ? capped : null;
}
