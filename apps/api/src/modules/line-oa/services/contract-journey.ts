import type { Prisma } from '@prisma/client';
import type { LiffContractJourney } from '@installment/shared';

/**
 * แถบ "สถานะของคุณ" ในหน้าสัญญาใน LINE (CRM ก้อน 2) — วันที่ของแต่ละจุดเท่านั้น
 * จากใบอนุมัติเลือกได้แค่วันที่ — **ห้ามเพิ่ม**ยอด/รายได้/หมายเหตุ (คำตัดสินเจ้าของข้อ 2: ลูกค้าเห็นแค่สถานะ)
 */
export const JOURNEY_APPROVAL_SELECT = {
  where: { deletedAt: null },
  orderBy: { createdAt: 'desc' },
  take: 1,
  select: { createdAt: true, creditCheck: { select: { createdAt: true } } },
} satisfies Prisma.Contract$creditApprovalsArgs;

export interface JourneyContractInput {
  status: string;
  createdAt: Date;
  deviceReceivedAt: Date | null;
  payments: { status: string; dueDate: Date; paidDate: Date | null }[];
  creditApprovals?: { createdAt: Date; creditCheck: { createdAt: Date } | null }[];
}

const latest = (dates: Date[]): Date | null =>
  dates.length ? new Date(Math.max(...dates.map((d) => d.getTime()))) : null;

export function buildContractJourney(c: JourneyContractInput): LiffContractJourney {
  const approval = c.creditApprovals?.[0];
  const credit =
    approval && approval.creditCheck
      ? {
          checkedAt: approval.creditCheck.createdAt.toISOString(),
          approvedAt: approval.createdAt.toISOString(),
        }
      : null;
  const finishKind =
    c.status === 'COMPLETED' || c.status === 'EARLY_PAYOFF' ? c.status : null;
  const finishedAt = finishKind
    ? latest(c.payments.filter((p) => p.status === 'PAID' && p.paidDate).map((p) => p.paidDate!))
    : null;

  return {
    credit,
    startedAt: (c.deviceReceivedAt ?? c.createdAt).toISOString(),
    finishedAt: finishedAt?.toISOString() ?? null,
    finishKind,
    remainingInstallments: c.payments.filter((p) => p.status !== 'PAID').length,
    scheduledEndDate: latest(c.payments.map((p) => p.dueDate))?.toISOString() ?? null,
  };
}
