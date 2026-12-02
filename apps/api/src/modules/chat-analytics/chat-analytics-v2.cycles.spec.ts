import { Prisma } from '@prisma/client';
import { ChatAnalyticsV2Service } from './chat-analytics-v2.service';
import type { ChatCycleDetailsDto } from './dto/chat-analytics-query.dto';

jest.mock('./chat-analytics-sql', () => ({
  ...jest.requireActual('./chat-analytics-sql'),
  cycleEvidence: jest.fn(async () => Prisma.sql`WITH live AS (SELECT 1)`),
}));

// ชื่อสมมุติเท่านั้น
const actor = { id: 'u-owner', role: 'OWNER', branchId: null };
const input = {
  company: 'SHOP',
  from: '2026-12-01T00:00:00+07:00',
  to: '2026-12-02T00:00:00+07:00',
  metric: 'ALL',
  page: 1,
  limit: 20,
} as unknown as ChatCycleDetailsDto;

function setup(rows: Record<string, unknown>[]) {
  const queryRaw = jest
    .fn()
    .mockResolvedValueOnce(rows)
    .mockResolvedValueOnce([{ total: rows.length }]);
  const tx = { $queryRaw: queryRaw };
  const prisma = { $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)) };
  const service = new ChatAnalyticsV2Service(prisma as never, {} as never);
  jest.spyOn(service, 'context').mockResolvedValue({ actor, q: input, room: { AND: [] } } as never);
  jest.spyOn(service, 'metadata').mockResolvedValue({} as never);
  return { service, queryRaw };
}

const row = (over: Record<string, unknown>) => ({
  id: 'c1',
  roomId: 'r1',
  title: 'ห้องแชท',
  startedAt: new Date('2026-12-01T03:00:00Z'),
  firstHumanSentAt: new Date('2026-12-01T03:05:00Z'),
  firstBotSentAt: null,
  staffId: 'u1',
  assignedAtOpenId: 'u2',
  humanMinutes: 5,
  botMinutes: null,
  ...over,
});

describe('ChatAnalyticsV2Service.cycles — ชื่อผู้ตอบ/ผู้ดูแลตอนเปิดรอบ', () => {
  it('อ่านชื่อเล่นจาก users แล้วส่ง "ชื่อ นามสกุล (ชื่อเล่น)" · ไม่ส่งช่องชื่อเล่นดิบออกไป', async () => {
    const { service, queryRaw } = setup([
      row({
        staffName: 'ทดลอง ใจดี',
        staffNickname: 'ต้น',
        assignedAtOpenName: 'สมมุติ ตั้งใจ',
        assignedAtOpenNickname: 'ฝน',
      }),
    ]);

    const res = await service.cycles(actor, input, new Date('2026-12-02T00:00:00Z'));

    const sqlText = (queryRaw.mock.calls[0][0] as TemplateStringsArray).join('');
    expect(sqlText).toContain('nickname');
    expect(res.data[0].staffName).toBe('ทดลอง ใจดี (ต้น)');
    expect(res.data[0].assignedAtOpenName).toBe('สมมุติ ตั้งใจ (ฝน)');
    expect(res.data[0]).not.toHaveProperty('staffNickname');
    expect(res.data[0]).not.toHaveProperty('assignedAtOpenNickname');
    expect(res.data[0].startedAt).toBe('2026-12-01T03:00:00.000Z');
  });

  it('ไม่มีชื่อเล่น → ชื่ออย่างเดียว · ไม่มีพนักงาน → null', async () => {
    const { service } = setup([
      row({
        staffId: null,
        staffName: null,
        staffNickname: null,
        assignedAtOpenName: 'สมมุติ ตั้งใจ',
        assignedAtOpenNickname: null,
      }),
    ]);

    const res = await service.cycles(actor, input, new Date('2026-12-02T00:00:00Z'));

    expect(res.data[0].staffName).toBeNull();
    expect(res.data[0].assignedAtOpenName).toBe('สมมุติ ตั้งใจ');
  });
});
