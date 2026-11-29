import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from '../../../prisma/prisma.service';
import { readBoolFlag, readIntFlag } from '../../../utils/config.util';
import { loadApprovedCreditFollowUps, loadRoomAssignees } from './crm-followup.loader';
import {
  buildFollowUpTodo,
  CRM_CREDIT_APPROVED_DAYS_DEFAULT,
  CRM_CREDIT_APPROVED_DAYS_KEY,
  CRM_FOLLOWUP_ENABLED_KEY,
  CRM_FOLLOWUP_MAX_AGE_DAYS_DEFAULT,
  CRM_FOLLOWUP_MAX_AGE_DAYS_KEY,
  CRM_FOLLOWUP_MAX_AGE_LIMIT,
  CRM_FOLLOWUP_MAX_DAYS,
  CRM_FOLLOWUP_MIN_DAYS,
  followUpWindow,
} from './crm-followup.rules';

export interface CrmFollowUpResult {
  enabled: boolean;
  approved: number;
  todosCreated: number;
}

const SENTRY_TAGS = { subsystem: 'crm-followup', cron: 'crm-followup' };

/** ชน unique ของ `Todo.requestKey` เท่านั้น — P2002 ของคอลัมน์อื่นเป็นความผิดปกติที่ต้องแจ้ง */
function isRequestKeyConflict(err: unknown): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') return false;
  const target = err.meta?.target;
  const fields = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
  return fields.some((field) => field === 'requestKey' || field.includes('request_key'));
}

/**
 * งานติดตามลูกค้าที่เครดิตผ่านแล้วยังไม่ทำสัญญา
 * (สเปก 2026-11-28-customer-crm-design ก้อน 1 · คำตัดสินเจ้าของข้อ 8–9 และ 28 พ.ย. 2026)
 *
 * - การอนุมัติยอดผ่อนที่ยังไม่ถูกใช้กับสัญญาเกินเกณฑ์ (ตั้งต้น 3 วัน) และไม่เก่าเกินเพดาน (ตั้งต้น 14 วัน)
 *   → งาน MEDIUM หนึ่งงานต่อการอนุมัติ กันซ้ำด้วย `Todo.requestKey`
 *   (งานที่ปิดหรือถูกลบแล้วไม่ถูกสร้างใหม่ เพราะคีย์ยังอยู่)
 * - ผู้รับ: ผู้ดูแลห้องแชทล่าสุด → ผู้ที่กดอนุมัติยอดผ่อน → ไม่ระบุ
 * - ไม่ส่งข้อความหาลูกค้า พนักงานติดต่อเอง
 * - กลุ่ม "รอผลเครดิต" ไม่อยู่ที่นี่ — เป็นงานของคิวหน้า /credit-checks
 *
 * doctrine R-1 (แบบ device-return-pending.cron.ts): PrismaService ตัวหลัก · ไม่อยู่บนเส้นทางเงิน ·
 * ห้าม throw ออกจาก tick · หลายเครื่องรันพร้อมกันได้ (ชนคีย์ซ้ำ = มีงานแล้ว)
 */
@Injectable()
export class CrmFollowUpCron {
  private readonly logger = new Logger(CrmFollowUpCron.name);

  constructor(private readonly prisma: PrismaService) {}

  /** ทุกวัน 09:25 เวลาไทย — ต่อจาก 09:20 (ใบรับเครื่องคืนค้างยืนยัน) */
  @Cron('25 9 * * *', { timeZone: 'Asia/Bangkok' })
  async tick(): Promise<CrmFollowUpResult> {
    const result: CrmFollowUpResult = { enabled: true, approved: 0, todosCreated: 0 };
    try {
      const now = new Date();
      if (!(await readBoolFlag(this.prisma, CRM_FOLLOWUP_ENABLED_KEY, true))) {
        return { ...result, enabled: false };
      }
      const [thresholdDays, maxAgeDays] = await Promise.all([
        readIntFlag(
          this.prisma,
          CRM_CREDIT_APPROVED_DAYS_KEY,
          CRM_CREDIT_APPROVED_DAYS_DEFAULT,
          CRM_FOLLOWUP_MIN_DAYS,
          CRM_FOLLOWUP_MAX_DAYS,
        ),
        readIntFlag(
          this.prisma,
          CRM_FOLLOWUP_MAX_AGE_DAYS_KEY,
          CRM_FOLLOWUP_MAX_AGE_DAYS_DEFAULT,
          CRM_FOLLOWUP_MIN_DAYS,
          CRM_FOLLOWUP_MAX_AGE_LIMIT,
        ),
      ]);

      const candidates = await loadApprovedCreditFollowUps(
        this.prisma,
        followUpWindow(now, thresholdDays, maxAgeDays),
      );
      result.approved = candidates.length;
      if (!candidates.length) return result;

      const systemUser = await this.prisma.user.findFirst({
        where: { isSystemUser: true, deletedAt: null },
        select: { id: true },
      });
      if (!systemUser) {
        Sentry.captureMessage('crm-followup cron: SYSTEM user missing — Todos skipped', {
          level: 'warning',
          tags: SENTRY_TAGS,
          extra: { approved: candidates.length },
        });
        this.logger.error(
          `[crm-followup] ไม่พบผู้ใช้ SYSTEM — ข้ามการสร้างงาน (ผ่านแล้วยังไม่ทำสัญญา ${candidates.length})`,
        );
        return result;
      }

      const roomAssignees = await loadRoomAssignees(this.prisma, [
        ...new Set(candidates.map((candidate) => candidate.customerId)),
      ]);

      for (const candidate of candidates) {
        try {
          const todo = buildFollowUpTodo(candidate, now);
          const existing = await this.prisma.todo.findUnique({
            where: { requestKey: todo.requestKey },
            select: { id: true },
          });
          if (existing) continue;
          await this.prisma.todo.create({
            data: {
              ...todo,
              assigneeId: roomAssignees.get(candidate.customerId) ?? candidate.approverId,
              createdById: systemUser.id,
            },
          });
          result.todosCreated++;
        } catch (err) {
          // อีกเครื่องสร้างงานเดียวกันไปก่อนในเสี้ยววินาทีเดียวกัน = มีงานแล้ว (เฉพาะชน requestKey)
          if (isRequestKeyConflict(err)) continue;
          Sentry.captureException(err, {
            tags: SENTRY_TAGS,
            extra: { approvalId: candidate.approvalId },
          });
          this.logger.error(
            `[crm-followup] สร้างงานของการอนุมัติ ${candidate.approvalId} ล้มเหลว: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      this.logger.log(
        `[crm-followup] approved=${result.approved} todosCreated=${result.todosCreated}`,
      );
      return result;
    } catch (outerErr) {
      Sentry.captureException(outerErr, { tags: { ...SENTRY_TAGS, scope: 'tick' } });
      this.logger.error(
        `[crm-followup] tick ล้มเหลว: ${outerErr instanceof Error ? outerErr.message : String(outerErr)}`,
      );
      return { enabled: true, approved: 0, todosCreated: 0 };
    }
  }
}
