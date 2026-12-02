import * as Sentry from '@sentry/nestjs';
import type { PrismaService } from '../../prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';

export interface CustomerAuditInput {
  action: string;
  entity: string;
  entityId: string;
  customerId: string;
  /** CUSTOMER (ค่าเริ่มต้น) = ลูกค้ากดเอง · SYSTEM = guard ยกเลิก session เอง (เบอร์เปลี่ยน/ลูกค้าถูกลบ — review m3) */
  actor?: 'CUSTOMER' | 'SYSTEM';
  extra?: Record<string, unknown>;
}

/**
 * audit ของการกระทำฝั่งลูกค้าหน้าร้าน (ลูกค้าไม่มีบัญชีผู้ใช้ และ `AuditService.log` ทิ้งรายการที่ไม่มี userId) — เขียนในนามผู้ใช้ระบบ
 * (`isSystemUser` เก่าสุดก่อน) + `newValue.actor = 'CUSTOMER'` + `newValue.customerId` · ไม่มีเบอร์/token ใน audit ·
 * ไม่มีผู้ใช้ระบบ/ฐานล้ม = Sentry ไม่ throw (งานของลูกค้า commit แล้ว) · เรียกหลัง commit เสมอ (database.md หัวข้อ AuditLog)
 */
export async function logCustomerAudit(
  prisma: Pick<PrismaService, 'user'>,
  audit: Pick<AuditService, 'log'>,
  input: CustomerAuditInput,
): Promise<void> {
  try {
    const system = await prisma.user.findFirst({
      where: { isSystemUser: true, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!system) {
      Sentry.captureMessage('[shop-account] no system user for customer audit', {
        level: 'warning',
        tags: { subsystem: 'shop-account' },
        extra: { action: input.action },
      });
      return;
    }
    await audit.log({
      userId: system.id,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId,
      newValue: { ...input.extra, actor: input.actor ?? 'CUSTOMER', customerId: input.customerId },
    });
  } catch (err) {
    Sentry.captureException(err, {
      tags: { subsystem: 'shop-account', action: 'customer-audit' },
    });
  }
}
