import { Test, TestingModule } from '@nestjs/testing';
import { SCHEDULE_CRON_OPTIONS } from '@nestjs/schedule/dist/schedule.constants';
import { Prisma } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';

jest.mock('@sentry/nestjs', () => ({ captureMessage: jest.fn(), captureException: jest.fn() }));

import { PrismaService } from '../../../prisma/prisma.service';
import { CrmFollowUpCron } from './crm-followup.cron';
import { CRM_FOLLOWUP_TAG } from './crm-followup.rules';

const DAY = 86_400_000;
/** 09:25 น. วันที่ 1 ธ.ค. 2026 เวลาไทย */
const NOW = new Date('2026-12-01T02:25:00.000Z');

const activeApprover = { id: 'mgr-1', isActive: true, deletedAt: null };

/** ลูกค้าที่มีผู้ดูแลห้องแชท */
const withRoom = {
  id: 'approval-1',
  customerId: 'cust-1',
  creditCheckId: 'check-1',
  createdAt: new Date(NOW.getTime() - 5 * DAY),
  customer: { name: 'สมชาย ใจดี' },
  approvedBy: activeApprover,
};
/** ลูกค้าที่ไม่มีผู้ดูแลห้องแชท */
const noRoom = {
  id: 'approval-9',
  customerId: 'cust-2',
  creditCheckId: 'check-9',
  createdAt: new Date(NOW.getTime() - 4 * DAY),
  customer: { name: 'สมหญิง รักดี' },
  approvedBy: activeApprover,
};

describe('CrmFollowUpCron', () => {
  let cron: CrmFollowUpCron;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;
  let config: Record<string, string>;

  beforeEach(async () => {
    jest.clearAllMocks();
    config = {};
    prisma = {
      systemConfig: {
        findFirst: jest
          .fn()
          .mockImplementation(async ({ where }: { where: { key: string } }) =>
            where.key in config ? { value: config[where.key] } : null,
          ),
      },
      creditApproval: { findMany: jest.fn().mockResolvedValue([withRoom, noRoom]) },
      // ใบ FULL ล่าสุดของลูกค้า — ผลอนุมัติทั้งสองอยู่บนใบล่าสุด (กรณีใบเก่าเทสที่ loader.db.spec)
      creditCheck: { findMany: jest.fn().mockResolvedValue([{ id: 'check-1' }, { id: 'check-9' }]) },
      chatRoom: {
        findMany: jest.fn().mockResolvedValue([{ customerId: 'cust-1', assignedToId: 'staff-7' }]),
      },
      user: { findFirst: jest.fn().mockResolvedValue({ id: 'sys-uid' }) },
      todo: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest
          .fn()
          .mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
            id: 'todo-x',
            ...data,
          })),
      },
    };
    const mod: TestingModule = await Test.createTestingModule({
      providers: [CrmFollowUpCron, { provide: PrismaService, useValue: prisma }],
    }).compile();
    cron = mod.get(CrmFollowUpCron);
    // ตั้งเวลาปลอมหลังประกอบโมดูลเสร็จ (แบบเดียวกับ device-return-pending.cron.spec.ts)
    jest.useFakeTimers().setSystemTime(NOW);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('ลงทะเบียนทุกวัน 09:25 เวลาไทย', () => {
    expect(Reflect.getMetadata(SCHEDULE_CRON_OPTIONS, cron.tick)).toMatchObject({
      cronTime: '25 9 * * *',
      timeZone: 'Asia/Bangkok',
    });
  });

  it('สร้างงานหนึ่งงานต่อการอนุมัติ พร้อมคีย์กันซ้ำ วันครบกำหนด แท็ก และผู้ดูแลห้องเป็นผู้รับ', async () => {
    const result = await cron.tick();

    expect(result).toEqual({ enabled: true, approved: 2, todosCreated: 2 });
    expect(prisma.todo.create).toHaveBeenCalledTimes(2);
    expect(prisma.todo.create.mock.calls[0][0].data).toEqual({
      requestKey: 'crm-followup:credit-approved:approval-1',
      title: 'เครดิตผ่านแล้วยังไม่ทำสัญญา — สมชาย ใจดี ผ่านมา 5 วัน',
      description: expect.stringContaining('/contracts/create?customerId=cust-1'),
      priority: 'MEDIUM',
      tags: [CRM_FOLLOWUP_TAG, 'crm-followup:credit-approved'],
      dueDate: NOW,
      assigneeId: 'staff-7',
      createdById: 'sys-uid',
    });
  });

  it('ไม่มีผู้ดูแลห้อง: ผู้ที่กดอนุมัติยอดผ่อนเป็นผู้รับ', async () => {
    await cron.tick();

    expect(prisma.todo.create.mock.calls[1][0].data).toMatchObject({
      requestKey: 'crm-followup:credit-approved:approval-9',
      assigneeId: 'mgr-1',
    });
  });

  it('ไม่มีผู้ดูแลห้อง และผู้อนุมัติปิดใช้งานแล้ว: ไม่ระบุผู้รับ', async () => {
    prisma.creditApproval.findMany.mockResolvedValue([
      { ...noRoom, approvedBy: { id: 'mgr-1', isActive: false, deletedAt: null } },
    ]);

    await cron.tick();

    expect(prisma.todo.create.mock.calls[0][0].data.assigneeId).toBeNull();
  });

  it('ใช้เกณฑ์ตั้งต้น 3 วัน และเพดานอายุ 14 วัน เมื่อไม่มีค่าตั้ง', async () => {
    await cron.tick();

    expect(prisma.creditApproval.findMany.mock.calls[0][0].where.createdAt).toEqual({
      gte: new Date(NOW.getTime() - 14 * DAY),
      lte: new Date(NOW.getTime() - 3 * DAY),
    });
  });

  it('ใช้ค่าจากการตั้งค่า และค่านอกช่วงถอยกลับไปค่าตั้งต้น', async () => {
    config.crm_credit_approved_followup_days = '5';
    config.crm_followup_max_age_days = '0';

    await cron.tick();

    expect(prisma.creditApproval.findMany.mock.calls[0][0].where.createdAt).toEqual({
      gte: new Date(NOW.getTime() - 14 * DAY),
      lte: new Date(NOW.getTime() - 5 * DAY),
    });
  });

  it('งานที่มีคีย์เดิมอยู่แล้วไม่ถูกสร้างซ้ำ แม้งานนั้นปิดไปแล้ว', async () => {
    prisma.todo.findUnique.mockImplementation(
      async ({ where }: { where: { requestKey: string } }) =>
        where.requestKey === 'crm-followup:credit-approved:approval-1' ? { id: 'old' } : null,
    );

    const result = await cron.tick();

    expect(result.todosCreated).toBe(1);
    expect(prisma.todo.create).toHaveBeenCalledTimes(1);
    expect(prisma.todo.create.mock.calls[0][0].data.requestKey).toBe(
      'crm-followup:credit-approved:approval-9',
    );
  });

  it('ปิดสวิตช์แล้วไม่อ่านและไม่สร้างอะไร', async () => {
    config.crm_followup_enabled = 'false';

    const result = await cron.tick();

    expect(result).toEqual({ enabled: false, approved: 0, todosCreated: 0 });
    expect(prisma.creditApproval.findMany).not.toHaveBeenCalled();
    expect(prisma.todo.create).not.toHaveBeenCalled();
  });

  it('ไม่มีผู้ใช้ SYSTEM: ไม่สร้างงาน และแจ้ง Sentry หนึ่งครั้ง', async () => {
    prisma.user.findFirst.mockResolvedValue(null);

    const result = await cron.tick();

    expect(result).toEqual({ enabled: true, approved: 2, todosCreated: 0 });
    expect(prisma.todo.create).not.toHaveBeenCalled();
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
  });

  it('งานหนึ่งสร้างไม่สำเร็จไม่หยุดงานถัดไป', async () => {
    prisma.todo.create.mockRejectedValueOnce(new Error('db down'));

    const result = await cron.tick();

    expect(result.todosCreated).toBe(1);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('ชนคีย์ซ้ำจากอีกเครื่องที่รันพร้อมกัน ถือว่ามีงานแล้ว ไม่แจ้ง Sentry', async () => {
    prisma.todo.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['request_key'] },
      }),
    );

    const result = await cron.tick();

    expect(result.todosCreated).toBe(1);
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('ชน unique ของคอลัมน์อื่น ไม่ใช่งานซ้ำ: แจ้ง Sentry', async () => {
    prisma.todo.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
        meta: { target: ['some_other_column'] },
      }),
    );

    const result = await cron.tick();

    expect(result.todosCreated).toBe(1);
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('อ่านฐานข้อมูลล้มทั้งรอบ: ไม่ throw และแจ้ง Sentry', async () => {
    prisma.creditApproval.findMany.mockRejectedValue(new Error('db down'));

    await expect(cron.tick()).resolves.toEqual({ enabled: true, approved: 0, todosCreated: 0 });
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);
  });

  it('ไม่มีผู้สมัคร: ไม่หาผู้ใช้ SYSTEM และไม่สร้างงาน', async () => {
    prisma.creditApproval.findMany.mockResolvedValue([]);

    const result = await cron.tick();

    expect(result).toEqual({ enabled: true, approved: 0, todosCreated: 0 });
    expect(prisma.user.findFirst).not.toHaveBeenCalled();
  });
});
